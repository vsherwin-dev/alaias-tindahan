# Alaia's Tindahan

Point of sale and inventory for Alaia's Tindahan. Sales, stock, and profit are calculated in Postgres. The browser sends product ids, quantities, and cash received.

## Setup

1. Copy `.env.example` to `.env.local` and set the Supabase URL and publishable key.
2. In the Supabase SQL editor, run `supabase/migrations/20261214120000_init.sql`, then `supabase/migrations/20261214193000_product_images.sql`, then `supabase/migrations/20261215020000_branches.sql`.
3. In Authentication, create your owner user, then run:

```sql
update public.profiles
set role = 'superadmin'
where id = '<that-user-uuid>';
```

4. `npm install`
5. `npm run dev`

Staff accounts created from the app are always `staff`. Turn off public sign-ups in Supabase Auth after you deploy `supabase/functions/create-staff`, so people cannot register themselves.

Currency is Philippine peso. Report dates use Asia/Manila.
