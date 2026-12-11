-- PANTRYGO MVP v1.0 - Initial Database Schema, Constraints, Indexes, and RLS Policies

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Helper triggers
-- =============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 2. Profiles (minimal public metadata linked to auth.users)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(trim(display_name)) <= 80),
  locale text not null default 'es-AR',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', null))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 3. Households & Memberships (N:M ready)
-- =============================================================================
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  currency text not null default 'ARS',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists households_set_updated_at on public.households;
create trigger households_set_updated_at
  before update on public.households
  for each row execute function public.set_updated_at();

create table if not exists public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  unique (household_id, user_id)
);

create index if not exists idx_household_members_user_id
  on public.household_members(user_id);

-- Security-definer helper to avoid RLS recursion
create or replace function public.is_household_member(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members hm
    where hm.household_id = target_household_id
      and hm.user_id = auth.uid()
  );
$$;

create or replace function public.is_household_owner(target_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_members hm
    where hm.household_id = target_household_id
      and hm.user_id = auth.uid()
      and hm.role = 'owner'
  );
$$;

-- Atomic RPC to create household + owner membership + default shopping list
create or replace function public.create_household_with_owner(
  household_name text,
  default_list_name text default 'Lista principal'
)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_trimmed_name text := trim(household_name);
  v_household public.households;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if v_trimmed_name is null or char_length(v_trimmed_name) < 1 or char_length(v_trimmed_name) > 80 then
    raise exception 'Invalid household name';
  end if;

  insert into public.households (name, created_by)
  values (v_trimmed_name, v_user_id)
  returning * into v_household;

  insert into public.household_members (household_id, user_id, role)
  values (v_household.id, v_user_id, 'owner');

  insert into public.shopping_lists (household_id, name)
  values (v_household.id, coalesce(nullif(trim(default_list_name), ''), 'Lista principal'));

  return v_household;
end;
$$;

-- =============================================================================
-- 4. Optional Product Catalog
-- =============================================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text not null,
  category text,
  barcode text,
  created_at timestamptz not null default now()
);

create index if not exists idx_products_normalized_name
  on public.products(normalized_name);

-- =============================================================================
-- 5. Inventory Items
-- =============================================================================
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 120),
  quantity numeric(12,3) check (quantity is null or quantity >= 0),
  unit text check (unit is null or unit in ('unidad', 'kg', 'g', 'L', 'ml', 'paquete')),
  location text not null default 'pantry' check (location in ('fridge', 'freezer', 'pantry', 'other')),
  purchased_at date,
  expiration_date date,
  notes text check (notes is null or char_length(notes) <= 500),
  status text not null default 'active' check (status in ('active', 'consumed', 'removed')),
  idempotency_key text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists inventory_items_set_updated_at on public.inventory_items;
create trigger inventory_items_set_updated_at
  before update on public.inventory_items
  for each row execute function public.set_updated_at();

create index if not exists idx_inventory_items_household_status
  on public.inventory_items(household_id, status);

create index if not exists idx_inventory_items_household_location
  on public.inventory_items(household_id, location);

create unique index if not exists idx_inventory_items_idempotency
  on public.inventory_items(household_id, idempotency_key)
  where idempotency_key is not null;

-- =============================================================================
-- 6. Shopping Lists & Items
-- =============================================================================
create table if not exists public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists shopping_lists_set_updated_at on public.shopping_lists;
create trigger shopping_lists_set_updated_at
  before update on public.shopping_lists
  for each row execute function public.set_updated_at();

create index if not exists idx_shopping_lists_household_id
  on public.shopping_lists(household_id);

create table if not exists public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  shopping_list_id uuid not null references public.shopping_lists(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  quantity numeric(12,3) check (quantity is null or quantity >= 0),
  unit text check (unit is null or unit in ('unidad', 'kg', 'g', 'L', 'ml', 'paquete')),
  is_completed boolean not null default false,
  added_to_inventory boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists shopping_items_set_updated_at on public.shopping_items;
create trigger shopping_items_set_updated_at
  before update on public.shopping_items
  for each row execute function public.set_updated_at();

create index if not exists idx_shopping_items_list_completed
  on public.shopping_items(shopping_list_id, is_completed);

-- =============================================================================
-- 7. Receipts & Receipt Items
-- =============================================================================
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  status text not null default 'uploaded'
    check (status in ('uploaded', 'processing', 'needs_review', 'confirmed', 'failed', 'discarded')),
  merchant text,
  purchase_date date,
  raw_text text,
  error_message text,
  idempotency_key text,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists receipts_set_updated_at on public.receipts;
create trigger receipts_set_updated_at
  before update on public.receipts
  for each row execute function public.set_updated_at();

create index if not exists idx_receipts_household_created_at
  on public.receipts(household_id, created_at desc);

create unique index if not exists idx_receipts_idempotency
  on public.receipts(household_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  raw_line text not null,
  detected_name text,
  quantity numeric(12,3) check (quantity is null or quantity >= 0),
  unit text check (unit is null or unit in ('unidad', 'kg', 'g', 'L', 'ml', 'paquete')),
  price numeric(12,2) check (price is null or price >= 0),
  confidence numeric(4,3) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  needs_review boolean not null default true,
  is_selected boolean not null default true,
  confirmed_name text,
  confirmed_quantity numeric(12,3) check (confirmed_quantity is null or confirmed_quantity >= 0),
  confirmed_unit text check (confirmed_unit is null or confirmed_unit in ('unidad', 'kg', 'g', 'L', 'ml', 'paquete')),
  confirmed_location text not null default 'pantry' check (confirmed_location in ('fridge', 'freezer', 'pantry', 'other')),
  created_at timestamptz not null default now()
);

create index if not exists idx_receipt_items_receipt_id
  on public.receipt_items(receipt_id);

-- =============================================================================
-- 8. Row Level Security (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.products enable row level security;
alter table public.inventory_items enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_items enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;

-- Profiles: users only read/update their own profile
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Households: members can select; owners can update/delete
create policy "households_select_member"
  on public.households for select
  using (public.is_household_member(id));

create policy "households_insert_authenticated"
  on public.households for insert
  with check (auth.uid() = created_by);

create policy "households_update_owner"
  on public.households for update
  using (public.is_household_owner(id))
  with check (public.is_household_owner(id));

create policy "households_delete_owner"
  on public.households for delete
  using (public.is_household_owner(id));

-- Household members: members can inspect memberships of their household; owners manage members
create policy "household_members_select_member"
  on public.household_members for select
  using (public.is_household_member(household_id));

create policy "household_members_delete_owner_or_self"
  on public.household_members for delete
  using (user_id = auth.uid() or public.is_household_owner(household_id));

-- Products: read-only for authenticated users
create policy "products_select_authenticated"
  on public.products for select
  using (auth.role() = 'authenticated');

-- Inventory items: strictly scoped to household members
create policy "inventory_items_select_member"
  on public.inventory_items for select
  using (public.is_household_member(household_id));

create policy "inventory_items_insert_member"
  on public.inventory_items for insert
  with check (public.is_household_member(household_id));

create policy "inventory_items_update_member"
  on public.inventory_items for update
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "inventory_items_delete_member"
  on public.inventory_items for delete
  using (public.is_household_member(household_id));

-- Shopping lists: strictly scoped to household members
create policy "shopping_lists_select_member"
  on public.shopping_lists for select
  using (public.is_household_member(household_id));

create policy "shopping_lists_insert_member"
  on public.shopping_lists for insert
  with check (public.is_household_member(household_id));

create policy "shopping_lists_update_member"
  on public.shopping_lists for update
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "shopping_lists_delete_member"
  on public.shopping_lists for delete
  using (public.is_household_member(household_id));

-- Shopping items: scoped via parent shopping_list household
create policy "shopping_items_select_member"
  on public.shopping_items for select
  using (
    exists (
      select 1 from public.shopping_lists sl
      where sl.id = shopping_list_id
        and public.is_household_member(sl.household_id)
    )
  );

create policy "shopping_items_insert_member"
  on public.shopping_items for insert
  with check (
    exists (
      select 1 from public.shopping_lists sl
      where sl.id = shopping_list_id
        and public.is_household_member(sl.household_id)
    )
  );

create policy "shopping_items_update_member"
  on public.shopping_items for update
  using (
    exists (
      select 1 from public.shopping_lists sl
      where sl.id = shopping_list_id
        and public.is_household_member(sl.household_id)
    )
  )
  with check (
    exists (
      select 1 from public.shopping_lists sl
      where sl.id = shopping_list_id
        and public.is_household_member(sl.household_id)
    )
  );

create policy "shopping_items_delete_member"
  on public.shopping_items for delete
  using (
    exists (
      select 1 from public.shopping_lists sl
      where sl.id = shopping_list_id
        and public.is_household_member(sl.household_id)
    )
  );

-- Receipts: strictly scoped to household members
create policy "receipts_select_member"
  on public.receipts for select
  using (public.is_household_member(household_id));

create policy "receipts_insert_member"
  on public.receipts for insert
  with check (
    public.is_household_member(household_id)
    and uploaded_by = auth.uid()
  );

create policy "receipts_update_member"
  on public.receipts for update
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy "receipts_delete_member"
  on public.receipts for delete
  using (public.is_household_member(household_id));

-- Receipt items: scoped via parent receipt household
create policy "receipt_items_select_member"
  on public.receipt_items for select
  using (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id
        and public.is_household_member(r.household_id)
    )
  );

create policy "receipt_items_insert_member"
  on public.receipt_items for insert
  with check (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id
        and public.is_household_member(r.household_id)
    )
  );

create policy "receipt_items_update_member"
  on public.receipt_items for update
  using (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id
        and public.is_household_member(r.household_id)
    )
  )
  with check (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id
        and public.is_household_member(r.household_id)
    )
  );

create policy "receipt_items_delete_member"
  on public.receipt_items for delete
  using (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id
        and public.is_household_member(r.household_id)
    )
  );

-- =============================================================================
-- 9. Private Storage Bucket for Receipt Images
-- Path convention: <household_id>/<receipt_id>.<ext>
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipt-images',
  'receipt-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "receipt_images_select_member"
  on storage.objects for select
  using (
    bucket_id = 'receipt-images'
    and public.is_household_member(((storage.foldername(name))[1])::uuid)
  );

create policy "receipt_images_insert_member"
  on storage.objects for insert
  with check (
    bucket_id = 'receipt-images'
    and public.is_household_member(((storage.foldername(name))[1])::uuid)
  );

create policy "receipt_images_delete_member"
  on storage.objects for delete
  using (
    bucket_id = 'receipt-images'
    and public.is_household_member(((storage.foldername(name))[1])::uuid)
  );
