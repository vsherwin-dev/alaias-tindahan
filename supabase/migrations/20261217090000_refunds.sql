-- Same-day refunds. A refund covers the whole sale, returns its stock, and takes it
-- out of the reports, which only count status = 'completed'.

alter table public.sales drop constraint if exists sales_status_check;
alter table public.sales
  add constraint sales_status_check check (status in ('completed', 'voided', 'refunded'));

-- refunded_by has no foreign key on purpose. A second link from sales to profiles would
-- make the app's existing profiles(full_name) lookups on sales ambiguous and fail.
alter table public.sales add column if not exists refunded_at timestamptz;
alter table public.sales add column if not exists refunded_by uuid;

alter table public.inventory_movements drop constraint if exists inventory_movements_movement_type_check;
alter table public.inventory_movements
  add constraint inventory_movements_movement_type_check
  check (movement_type in ('initial', 'stock_in', 'sale', 'adjustment', 'refund'));

-- Staff can refund their own sales. The superadmin can refund any sale.
-- Both only on the Asia/Manila day the sale was made.
create or replace function public.refund_sale(p_sale_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_previous integer;
  r record;
begin
  if v_uid is null or not public.is_active_user() then
    raise exception 'You need an active account to refund a sale';
  end if;

  -- The lock makes a second refund of the same sale wait, then fail the status check.
  select * into v_sale
  from public.sales
  where id = p_sale_id
  for update;

  if not found or (v_sale.staff_id <> v_uid and not public.is_superadmin()) then
    raise exception 'Sale not found';
  end if;

  if v_sale.status = 'refunded' then
    raise exception 'This sale was already refunded';
  end if;

  if v_sale.status <> 'completed' then
    raise exception 'Only a completed sale can be refunded';
  end if;

  if (v_sale.created_at at time zone 'Asia/Manila')::date
     <> (clock_timestamp() at time zone 'Asia/Manila')::date then
    raise exception 'A sale can only be refunded on the day it was made';
  end if;

  perform set_config('app.allow_stock_change', 'on', true);

  -- Same lock order as checkout, so the two cannot deadlock.
  for r in
    select product_id, sum(quantity)::integer as quantity
    from public.sale_items
    where sale_id = v_sale.id
    group by product_id
    order by product_id
  loop
    select stock_quantity into v_previous
    from public.products
    where id = r.product_id
    for update;

    update public.products
    set stock_quantity = v_previous + r.quantity
    where id = r.product_id;

    insert into public.inventory_movements (
      product_id,
      movement_type,
      quantity_change,
      previous_quantity,
      new_quantity,
      reference_id,
      performed_by,
      notes
    ) values (
      r.product_id,
      'refund',
      r.quantity,
      v_previous,
      v_previous + r.quantity,
      v_sale.id,
      v_uid,
      v_sale.transaction_number
    );
  end loop;

  update public.sales
  set status = 'refunded',
      refunded_at = now(),
      refunded_by = v_uid
  where id = v_sale.id;

  return jsonb_build_object(
    'sale_id', v_sale.id,
    'transaction_number', v_sale.transaction_number,
    'total_amount', v_sale.total_amount
  );
end;
$$;

revoke all on function public.refund_sale(uuid) from public, anon;
grant execute on function public.refund_sale(uuid) to authenticated;

notify pgrst, 'reload schema';
