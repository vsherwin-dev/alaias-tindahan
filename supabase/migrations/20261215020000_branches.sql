-- Cabanatuan and Jaen keep separate products, stock, and sales.

create table if not exists public.branches (
  id uuid primary key,
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.branches (id, name)
values
  ('33333333-3333-4333-8333-333333333333', 'Cabanatuan'),
  ('44444444-4444-4444-8444-444444444444', 'Jaen')
on conflict (id) do nothing;

alter table public.products add column if not exists branch_id uuid references public.branches (id);
alter table public.sales add column if not exists branch_id uuid references public.branches (id);
alter table public.profiles add column if not exists branch_id uuid references public.branches (id);

update public.products
set branch_id = '33333333-3333-4333-8333-333333333333'
where branch_id is null;

update public.sales
set branch_id = '33333333-3333-4333-8333-333333333333'
where branch_id is null;

update public.profiles
set branch_id = '33333333-3333-4333-8333-333333333333'
where role = 'staff'
  and branch_id is null;

insert into public.products (
  name,
  sku,
  category,
  stock_quantity,
  cost_price,
  retail_price,
  low_stock_threshold,
  is_active,
  image_url,
  branch_id
)
select
  p.name,
  p.sku,
  p.category,
  0,
  p.cost_price,
  p.retail_price,
  p.low_stock_threshold,
  p.is_active,
  p.image_url,
  '44444444-4444-4444-8444-444444444444'
from public.products p
where p.branch_id = '33333333-3333-4333-8333-333333333333'
  and not exists (
    select 1
    from public.products j
    where j.branch_id = '44444444-4444-4444-8444-444444444444'
      and j.name = p.name
  );

alter table public.products alter column branch_id set not null;
alter table public.sales alter column branch_id set not null;

alter table public.products drop constraint if exists products_sku_key;
create unique index if not exists products_branch_sku_idx
  on public.products (branch_id, sku)
  where sku is not null;

alter table public.profiles drop constraint if exists profiles_staff_need_branch;
alter table public.profiles
  add constraint profiles_staff_need_branch
  check (role = 'superadmin' or branch_id is not null);

create index if not exists products_branch_idx on public.products (branch_id);
create index if not exists sales_branch_created_idx on public.sales (branch_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Profile rules
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch uuid := nullif(new.raw_user_meta_data->>'branch_id', '')::uuid;
begin
  if v_branch is null or not exists (
    select 1 from public.branches where id = v_branch and is_active
  ) then
    raise exception 'Pick a branch for this staff account';
  end if;

  insert into public.profiles (id, full_name, role, branch_id)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    'staff',
    v_branch
  );
  return new;
end;
$$;

create or replace function public.protect_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and current_setting('app.allow_role_change', true) is distinct from 'on'
     and auth.uid() is not null then
    raise exception 'Role changes are not allowed';
  end if;

  if auth.uid() = old.id and new.is_active is distinct from old.is_active then
    raise exception 'You cannot change your own active status';
  end if;

  if new.branch_id is distinct from old.branch_id
     and auth.uid() is not null
     and not public.is_superadmin() then
    raise exception 'Branch changes are not allowed';
  end if;

  if new.role = 'staff' and new.branch_id is null then
    raise exception 'Staff need a branch';
  end if;

  new.full_name := trim(new.full_name);
  if new.full_name = '' then
    raise exception 'Name is required';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Checkout records the branch on the sale. One cart, one branch.
-- ---------------------------------------------------------------------------

create or replace function public.process_checkout(
  p_items jsonb,
  p_amount_received numeric,
  p_client_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.sales%rowtype;
  v_sale_id uuid;
  v_txn text;
  v_total numeric(12, 2) := 0;
  v_item_count integer := 0;
  v_change numeric(12, 2);
  v_received numeric(12, 2);
  v_resolved jsonb := '[]'::jsonb;
  v_branch uuid;
  v_staff_branch uuid;
  r record;
  v_product public.products%rowtype;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'You need an active account to check out';
  end if;

  if p_client_request_id is null then
    raise exception 'Missing request id';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item
    where coalesce(item->>'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(item->>'quantity', '') !~ '^[0-9]+$'
       or (item->>'quantity')::integer < 1
       or (item->>'quantity')::integer > 10000
  ) then
    raise exception 'Each item needs a product and a quantity from 1 to 10000';
  end if;

  select * into v_existing
  from public.sales
  where client_request_id = p_client_request_id;

  if found then
    if v_existing.staff_id <> v_uid and not public.is_superadmin() then
      raise exception 'This checkout was already submitted';
    end if;
    return public.checkout_result(v_existing.id, true);
  end if;

  v_received := round(coalesce(p_amount_received, -1), 2);
  if v_received < 0 then
    raise exception 'Amount received is required';
  end if;

  for r in
    select
      (item->>'product_id')::uuid as product_id,
      sum((item->>'quantity')::integer) as quantity
    from jsonb_array_elements(p_items) item
    group by 1
    order by 1
  loop
    if r.quantity > 10000 then
      raise exception 'Quantity is too large';
    end if;

    select * into v_product
    from public.products
    where id = r.product_id
    for update;

    if not found or not v_product.is_active then
      raise exception 'A product in the cart is no longer available';
    end if;

    if v_branch is null then
      v_branch := v_product.branch_id;
    elsif v_branch is distinct from v_product.branch_id then
      raise exception 'Checkout can only include products from one branch';
    end if;

    if v_product.stock_quantity < r.quantity then
      raise exception 'Not enough stock for %', v_product.name;
    end if;

    v_total := v_total + round(v_product.retail_price * r.quantity, 2);
    v_item_count := v_item_count + r.quantity;
    v_resolved := v_resolved || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'name', v_product.name,
      'quantity', r.quantity,
      'cost_price', v_product.cost_price,
      'retail_price', v_product.retail_price,
      'previous_quantity', v_product.stock_quantity
    ));
  end loop;

  select branch_id into v_staff_branch
  from public.profiles
  where id = v_uid;

  if not public.is_superadmin() and v_staff_branch is distinct from v_branch then
    raise exception 'These products are not in your branch';
  end if;

  if v_received < v_total then
    raise exception 'Amount received is less than the total';
  end if;

  v_change := round(v_received - v_total, 2);
  v_sale_id := gen_random_uuid();
  v_txn := 'TRX-' || lpad(nextval('public.sale_number_seq')::text, 6, '0');

  insert into public.sales (
    id,
    transaction_number,
    staff_id,
    branch_id,
    total_amount,
    amount_received,
    change_amount,
    status,
    item_count,
    client_request_id
  ) values (
    v_sale_id,
    v_txn,
    v_uid,
    v_branch,
    v_total,
    v_received,
    v_change,
    'completed',
    v_item_count,
    p_client_request_id
  );

  insert into public.sale_items (
    sale_id,
    product_id,
    product_name,
    quantity,
    cost_price,
    retail_price,
    subtotal,
    total_cost
  )
  select
    v_sale_id,
    (line->>'product_id')::uuid,
    line->>'name',
    (line->>'quantity')::integer,
    (line->>'cost_price')::numeric,
    (line->>'retail_price')::numeric,
    round((line->>'retail_price')::numeric * (line->>'quantity')::integer, 2),
    round((line->>'cost_price')::numeric * (line->>'quantity')::integer, 2)
  from jsonb_array_elements(v_resolved) line;

  perform set_config('app.allow_stock_change', 'on', true);

  update public.products as p
  set stock_quantity = p.stock_quantity - (line->>'quantity')::integer
  from jsonb_array_elements(v_resolved) line
  where p.id = (line->>'product_id')::uuid;

  insert into public.inventory_movements (
    product_id,
    movement_type,
    quantity_change,
    previous_quantity,
    new_quantity,
    reference_id,
    performed_by,
    notes
  )
  select
    (line->>'product_id')::uuid,
    'sale',
    - (line->>'quantity')::integer,
    (line->>'previous_quantity')::integer,
    (line->>'previous_quantity')::integer - (line->>'quantity')::integer,
    v_sale_id,
    v_uid,
    v_txn
  from jsonb_array_elements(v_resolved) line;

  return public.checkout_result(v_sale_id, false);
exception
  when unique_violation then
    select * into v_existing
    from public.sales
    where client_request_id = p_client_request_id;

    if found then
      return public.checkout_result(v_existing.id, true);
    end if;
    raise;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports take a branch. Totals are never mixed.
-- ---------------------------------------------------------------------------

drop function if exists public.report_summary(timestamptz, timestamptz);
drop function if exists public.report_daily(timestamptz, timestamptz);
drop function if exists public.report_cogs_by_product(timestamptz, timestamptz);
drop function if exists public.product_categories();

create or replace function public.report_summary(p_from timestamptz, p_to timestamptz, p_branch_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sales numeric(12, 2);
  v_count bigint;
  v_items bigint;
  v_cost numeric(12, 2);
  v_profit numeric(12, 2);
begin
  if not public.is_superadmin() then
    raise exception 'Only the superadmin can view reports';
  end if;

  if p_branch_id is null then
    raise exception 'Choose a branch';
  end if;

  if p_from is null or p_to is null or p_from >= p_to then
    raise exception 'Choose a valid date range';
  end if;

  select
    coalesce(sum(total_amount), 0),
    count(*),
    coalesce(sum(item_count), 0)
  into v_sales, v_count, v_items
  from public.sales
  where status = 'completed'
    and branch_id = p_branch_id
    and created_at >= p_from
    and created_at < p_to;

  select coalesce(sum(si.total_cost), 0)
  into v_cost
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  where s.status = 'completed'
    and s.branch_id = p_branch_id
    and s.created_at >= p_from
    and s.created_at < p_to;

  v_profit := v_sales - v_cost;

  return jsonb_build_object(
    'total_sales', v_sales,
    'transaction_count', v_count,
    'items_sold', v_items,
    'total_cost', v_cost,
    'gross_profit', v_profit,
    'average_sale', case when v_count = 0 then 0 else round(v_sales / v_count, 2) end,
    'profit_margin', case when v_sales = 0 then null else round(v_profit / v_sales * 100, 2) end
  );
end;
$$;

create or replace function public.report_daily(p_from timestamptz, p_to timestamptz, p_branch_id uuid)
returns table (
  sale_date date,
  total_sales numeric,
  total_cost numeric,
  gross_profit numeric,
  transaction_count bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_superadmin() then
    raise exception 'Only the superadmin can view reports';
  end if;

  if p_branch_id is null then
    raise exception 'Choose a branch';
  end if;

  return query
  with sale_days as (
    select
      (s.created_at at time zone 'Asia/Manila')::date as sale_date,
      sum(s.total_amount) as total_sales,
      count(*) as transaction_count
    from public.sales s
    where s.status = 'completed'
      and s.branch_id = p_branch_id
      and s.created_at >= p_from
      and s.created_at < p_to
    group by 1
  ),
  cost_days as (
    select
      (s.created_at at time zone 'Asia/Manila')::date as sale_date,
      sum(si.total_cost) as total_cost
    from public.sale_items si
    join public.sales s on s.id = si.sale_id
    where s.status = 'completed'
      and s.branch_id = p_branch_id
      and s.created_at >= p_from
      and s.created_at < p_to
    group by 1
  )
  select
    d.sale_date,
    d.total_sales,
    coalesce(c.total_cost, 0),
    d.total_sales - coalesce(c.total_cost, 0),
    d.transaction_count
  from sale_days d
  left join cost_days c using (sale_date)
  order by d.sale_date;
end;
$$;

create or replace function public.report_cogs_by_product(p_from timestamptz, p_to timestamptz, p_branch_id uuid)
returns table (
  product_name text,
  cost_price numeric,
  quantity_sold bigint,
  total_cost numeric
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_superadmin() then
    raise exception 'Only the superadmin can view reports';
  end if;

  if p_branch_id is null then
    raise exception 'Choose a branch';
  end if;

  return query
  select
    si.product_name,
    si.cost_price,
    sum(si.quantity)::bigint,
    sum(si.total_cost)
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  where s.status = 'completed'
    and s.branch_id = p_branch_id
    and s.created_at >= p_from
    and s.created_at < p_to
  group by si.product_name, si.cost_price
  order by si.product_name, si.cost_price;
end;
$$;

create or replace function public.product_categories(p_branch_id uuid)
returns table (category text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_superadmin() then
    raise exception 'Only the superadmin can view the catalog';
  end if;

  if p_branch_id is null then
    raise exception 'Choose a branch';
  end if;

  return query
  select distinct p.category
  from public.products p
  where p.branch_id = p_branch_id
  order by p.category;
end;
$$;

create or replace view public.pos_products
with (security_invoker = false) as
select
  p.id,
  p.name,
  p.sku,
  p.category,
  p.stock_quantity,
  p.retail_price,
  p.low_stock_threshold,
  p.is_active,
  p.image_url,
  p.branch_id
from public.products p
join public.profiles me on me.id = auth.uid()
where p.is_active = true
  and me.is_active = true
  and (me.role = 'superadmin' or p.branch_id = me.branch_id);

alter table public.branches enable row level security;

drop policy if exists branches_read on public.branches;
create policy branches_read on public.branches
  for select to authenticated
  using (public.is_active_user());

grant select on table public.branches to authenticated;

grant execute on function public.report_summary(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.report_daily(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.report_cogs_by_product(timestamptz, timestamptz, uuid) to authenticated;
grant execute on function public.product_categories(uuid) to authenticated;

notify pgrst, 'reload schema';
