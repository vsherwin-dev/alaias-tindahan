-- Alaia's Tindahan
-- Run once in the Supabase SQL editor (or via supabase db push).
-- Checkout, stock changes, and financial totals are enforced here.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role text not null default 'staff' check (role in ('superadmin', 'staff')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'Alaia''s Tindahan',
  timezone text not null default 'Asia/Manila',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id, store_name) values (1, 'Alaia''s Tindahan');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text unique,
  category text not null default 'General',
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  cost_price numeric(12, 2) not null check (cost_price >= 0),
  retail_price numeric(12, 2) not null check (retail_price >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  image_url text,
  is_low_stock boolean generated always as (stock_quantity <= low_stock_threshold) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence public.sale_number_seq;

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  transaction_number text not null unique,
  staff_id uuid not null references public.profiles (id),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  amount_received numeric(12, 2) not null check (amount_received >= 0),
  change_amount numeric(12, 2) not null check (change_amount >= 0),
  status text not null default 'completed' check (status in ('completed', 'voided')),
  item_count integer not null check (item_count > 0),
  client_request_id uuid not null unique,
  created_at timestamptz not null default now()
);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  cost_price numeric(12, 2) not null check (cost_price >= 0),
  retail_price numeric(12, 2) not null check (retail_price >= 0),
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  total_cost numeric(12, 2) not null check (total_cost >= 0)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  movement_type text not null check (movement_type in ('initial', 'stock_in', 'sale', 'adjustment')),
  quantity_change integer not null,
  previous_quantity integer not null check (previous_quantity >= 0),
  new_quantity integer not null check (new_quantity >= 0),
  reference_id uuid,
  performed_by uuid references public.profiles (id),
  notes text,
  created_at timestamptz not null default now()
);

create index products_category_idx on public.products (category);
create index products_name_idx on public.products (name);
create index products_low_stock_idx on public.products (is_low_stock) where is_low_stock;
create index sales_created_at_idx on public.sales (created_at desc);
create index sales_staff_created_idx on public.sales (staff_id, created_at desc);
create index sale_items_sale_idx on public.sale_items (sale_id);
create index sale_items_product_idx on public.sale_items (product_id);
create index inventory_product_created_idx on public.inventory_movements (product_id, created_at desc);
create index inventory_created_idx on public.inventory_movements (created_at desc);

-- ---------------------------------------------------------------------------
-- Auth helpers. security definer so policies can read profiles without looping.
-- ---------------------------------------------------------------------------

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active = true
  );
$$;

create or replace function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'superadmin'
      and is_active = true
  );
$$;

-- New accounts are always staff. Promote the first owner from the SQL editor.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    'staff'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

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

  new.full_name := trim(new.full_name);
  if new.full_name = '' then
    raise exception 'Name is required';
  end if;

  return new;
end;
$$;

create trigger profiles_protect
  before update on public.profiles
  for each row
  execute function public.protect_profile();

create or replace function public.normalize_product()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.name := trim(new.name);
  if new.name = '' then
    raise exception 'Product name is required';
  end if;

  new.category := coalesce(nullif(trim(new.category), ''), 'General');
  new.sku := nullif(trim(coalesce(new.sku, '')), '');

  if tg_op = 'UPDATE' then
    if new.stock_quantity is distinct from old.stock_quantity
       and current_setting('app.allow_stock_change', true) is distinct from 'on' then
      raise exception 'Stock can only change through inventory functions';
    end if;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

create trigger products_normalize
  before insert or update on public.products
  for each row
  execute function public.normalize_product();

create or replace function public.log_opening_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.inventory_movements (
    product_id,
    movement_type,
    quantity_change,
    previous_quantity,
    new_quantity,
    performed_by,
    notes
  ) values (
    new.id,
    'initial',
    new.stock_quantity,
    0,
    new.stock_quantity,
    auth.uid(),
    'Opening stock'
  );
  return new;
end;
$$;

create trigger products_opening_stock
  after insert on public.products
  for each row
  execute function public.log_opening_stock();

-- ---------------------------------------------------------------------------
-- Checkout. Prices and stock come from products, never from the client.
-- ---------------------------------------------------------------------------

create or replace function public.checkout_result(p_sale_id uuid, p_duplicate boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_sale public.sales%rowtype;
begin
  select * into v_sale from public.sales where id = p_sale_id;
  if not found then
    raise exception 'Sale not found';
  end if;

  return jsonb_build_object(
    'sale_id', v_sale.id,
    'transaction_number', v_sale.transaction_number,
    'total_amount', v_sale.total_amount,
    'amount_received', v_sale.amount_received,
    'change_amount', v_sale.change_amount,
    'duplicate', p_duplicate,
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'product_name', product_name,
          'quantity', quantity,
          'retail_price', retail_price,
          'subtotal', subtotal
        )
        order by product_name
      )
      from public.sale_items
      where sale_id = v_sale.id
    ), '[]'::jsonb)
  );
end;
$$;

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

create or replace function public.adjust_inventory(
  p_product_id uuid,
  p_quantity_change integer,
  p_movement_type text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_next integer;
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if not public.is_superadmin() then
    raise exception 'Only the superadmin can adjust inventory';
  end if;

  if p_movement_type not in ('stock_in', 'adjustment') then
    raise exception 'Invalid movement type';
  end if;

  if p_quantity_change is null or p_quantity_change = 0 then
    raise exception 'Quantity change cannot be zero';
  end if;

  if p_movement_type = 'stock_in' and p_quantity_change < 0 then
    raise exception 'Stock-in must add pieces';
  end if;

  if p_movement_type = 'adjustment' and v_notes is null then
    raise exception 'Write a note for this adjustment';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found';
  end if;

  v_next := v_product.stock_quantity + p_quantity_change;
  if v_next < 0 then
    raise exception 'Stock cannot go below zero';
  end if;

  perform set_config('app.allow_stock_change', 'on', true);

  update public.products
  set stock_quantity = v_next
  where id = p_product_id;

  insert into public.inventory_movements (
    product_id,
    movement_type,
    quantity_change,
    previous_quantity,
    new_quantity,
    performed_by,
    notes
  ) values (
    p_product_id,
    p_movement_type,
    p_quantity_change,
    v_product.stock_quantity,
    v_next,
    auth.uid(),
    v_notes
  );

  return jsonb_build_object(
    'product_id', p_product_id,
    'previous_quantity', v_product.stock_quantity,
    'new_quantity', v_next
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports. Completed sales only. Costs come from sale_items snapshots.
-- ---------------------------------------------------------------------------

create or replace function public.report_summary(p_from timestamptz, p_to timestamptz)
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
    and created_at >= p_from
    and created_at < p_to;

  select coalesce(sum(si.total_cost), 0)
  into v_cost
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  where s.status = 'completed'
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

create or replace function public.report_daily(p_from timestamptz, p_to timestamptz)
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

  return query
  with sale_days as (
    select
      (s.created_at at time zone 'Asia/Manila')::date as sale_date,
      sum(s.total_amount) as total_sales,
      count(*) as transaction_count
    from public.sales s
    where s.status = 'completed'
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

create or replace function public.report_cogs_by_product(p_from timestamptz, p_to timestamptz)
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

  return query
  select
    si.product_name,
    si.cost_price,
    sum(si.quantity)::bigint,
    sum(si.total_cost)
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  where s.status = 'completed'
    and s.created_at >= p_from
    and s.created_at < p_to
  group by si.product_name, si.cost_price
  order by si.product_name, si.cost_price;
end;
$$;

create or replace function public.product_categories()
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

  return query
  select distinct p.category
  from public.products p
  order by p.category;
end;
$$;

create or replace function public.current_store_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_active_user() then (
      select store_name from public.store_settings where id = 1
    )
    else null
  end;
$$;

-- Staff catalog: retail price and stock only. Cost stays on products.
create view public.pos_products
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
  p.image_url
from public.products p
where p.is_active = true
  and public.is_active_user();

-- Staff receipt lines. Cost columns are omitted on purpose.
create view public.my_sale_items
with (security_invoker = false) as
select
  si.id,
  si.sale_id,
  si.product_id,
  si.product_name,
  si.quantity,
  si.retail_price,
  si.subtotal,
  s.transaction_number,
  s.created_at
from public.sale_items si
join public.sales s on s.id = si.sale_id
where s.staff_id = auth.uid()
  and public.is_active_user();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.store_settings enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.inventory_movements enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_superadmin());

create policy profiles_update on public.profiles
  for update to authenticated
  using (public.is_superadmin())
  with check (public.is_superadmin());

create policy settings_select on public.store_settings
  for select to authenticated
  using (public.is_superadmin());

create policy settings_update on public.store_settings
  for update to authenticated
  using (public.is_superadmin())
  with check (public.is_superadmin());

create policy products_admin on public.products
  for all to authenticated
  using (public.is_superadmin())
  with check (public.is_superadmin());

create policy sales_select on public.sales
  for select to authenticated
  using (
    public.is_superadmin()
    or (staff_id = auth.uid() and public.is_active_user())
  );

create policy sale_items_admin on public.sale_items
  for select to authenticated
  using (public.is_superadmin());

create policy inventory_admin on public.inventory_movements
  for select to authenticated
  using (public.is_superadmin());

-- ---------------------------------------------------------------------------
-- Grants. Trigger helpers are not callable as RPCs.
-- ---------------------------------------------------------------------------

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.protect_profile() from public, anon, authenticated;
revoke all on function public.normalize_product() from public, anon, authenticated;
revoke all on function public.log_opening_stock() from public, anon, authenticated;
revoke all on function public.checkout_result(uuid, boolean) from public, anon, authenticated;

revoke all on function public.is_active_user() from public, anon;
revoke all on function public.is_superadmin() from public, anon;
revoke all on function public.process_checkout(jsonb, numeric, uuid) from public, anon;
revoke all on function public.adjust_inventory(uuid, integer, text, text) from public, anon;
revoke all on function public.report_summary(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_daily(timestamptz, timestamptz) from public, anon;
revoke all on function public.report_cogs_by_product(timestamptz, timestamptz) from public, anon;
revoke all on function public.product_categories() from public, anon;
revoke all on function public.current_store_name() from public, anon;

grant execute on function public.is_active_user() to authenticated;
grant execute on function public.is_superadmin() to authenticated;
grant execute on function public.process_checkout(jsonb, numeric, uuid) to authenticated;
grant execute on function public.adjust_inventory(uuid, integer, text, text) to authenticated;
grant execute on function public.report_summary(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_daily(timestamptz, timestamptz) to authenticated;
grant execute on function public.report_cogs_by_product(timestamptz, timestamptz) to authenticated;
grant execute on function public.product_categories() to authenticated;
grant execute on function public.current_store_name() to authenticated;

revoke all on public.pos_products from public, anon;
revoke all on public.my_sale_items from public, anon;
grant select on public.pos_products to authenticated;
grant select on public.my_sale_items to authenticated;

revoke all on sequence public.sale_number_seq from public, anon, authenticated;

-- Tables created in the SQL editor do not inherit the API grants automatically.
grant usage on schema public to anon, authenticated;
grant select, update on table public.profiles to authenticated;
grant select, update on table public.store_settings to authenticated;
grant select, insert, update, delete on table public.products to authenticated;
grant select on table public.sales to authenticated;
grant select on table public.sale_items to authenticated;
grant select on table public.inventory_movements to authenticated;

notify pgrst, 'reload schema';
