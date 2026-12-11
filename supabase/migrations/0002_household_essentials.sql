-- PANTRYGO - Household Essentials ("Basicos" with smart auto-restock)

create table if not exists public.household_essentials (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  normalized_name text not null check (char_length(trim(normalized_name)) between 1 and 120),
  preferred_unit text check (preferred_unit is null or preferred_unit in ('unidad', 'kg', 'g', 'L', 'ml', 'paquete')),
  created_at timestamptz not null default now(),
  unique (household_id, normalized_name)
);

create index if not exists idx_household_essentials_household_id
  on public.household_essentials(household_id);

alter table public.household_essentials enable row level security;

create policy "household_essentials_select_member"
  on public.household_essentials for select
  using (public.is_household_member(household_id));

create policy "household_essentials_insert_member"
  on public.household_essentials for insert
  with check (public.is_household_member(household_id));

create policy "household_essentials_update_member"
  on public.household_essentials for update
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "household_essentials_delete_member"
  on public.household_essentials for delete
  using (public.is_household_member(household_id));
