-- Product photos. Public read so the POS can show them. Only a superadmin can upload.

alter table public.products
  add column if not exists image_url text;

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
  p.image_url
from public.products p
where p.is_active = true
  and public.is_active_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_images_read on storage.objects;
drop policy if exists product_images_insert on storage.objects;
drop policy if exists product_images_update on storage.objects;
drop policy if exists product_images_delete on storage.objects;

create policy product_images_read on storage.objects
  for select to public
  using (bucket_id = 'product-images');

create policy product_images_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_superadmin());

create policy product_images_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_superadmin())
  with check (bucket_id = 'product-images' and public.is_superadmin());

create policy product_images_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.is_superadmin());
