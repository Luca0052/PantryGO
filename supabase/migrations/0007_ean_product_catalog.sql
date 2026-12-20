-- PANTRYGO - Receipt Item Barcodes & Household Learned EAN Product Catalog

alter table public.receipt_items
  add column if not exists barcode text
  check (barcode is null or barcode ~ '^[0-9]{8,14}$');

create table if not exists public.household_product_catalog (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  barcode text not null check (barcode ~ '^[0-9]{8,14}$'),
  name text not null check (char_length(trim(name)) between 1 and 120),
  normalized_name text not null check (char_length(trim(normalized_name)) between 1 and 120),
  location text not null default 'pantry' check (location in ('fridge', 'freezer', 'pantry', 'other')),
  unit text check (unit is null or unit in ('unidad', 'kg', 'g', 'L', 'ml', 'paquete')),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, barcode)
);

create trigger household_product_catalog_set_updated_at
  before update on public.household_product_catalog
  for each row execute function public.set_updated_at();

create index if not exists idx_household_product_catalog_updated_by
  on public.household_product_catalog(updated_by);

alter table public.household_product_catalog enable row level security;

create policy "household_product_catalog_select_member"
  on public.household_product_catalog for select
  to authenticated
  using (public.is_household_member(household_id));

create policy "household_product_catalog_insert_member"
  on public.household_product_catalog for insert
  to authenticated
  with check (
    public.is_household_member(household_id)
    and (updated_by is null or updated_by = (select auth.uid()))
  );

create policy "household_product_catalog_update_member"
  on public.household_product_catalog for update
  to authenticated
  using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and (updated_by is null or updated_by = (select auth.uid()))
  );

create policy "household_product_catalog_delete_member"
  on public.household_product_catalog for delete
  to authenticated
  using (public.is_household_member(household_id));

grant select, insert, update, delete on table public.household_product_catalog to authenticated;
grant all privileges on table public.household_product_catalog to service_role;
