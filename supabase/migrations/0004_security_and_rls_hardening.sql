-- PANTRYGO - Security, RLS InitPlan, and Foreign Key Index Hardening

-- 1. Lock search_path on set_updated_at trigger function
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 2. Optimize auth.uid() initPlan inside security-definer membership helpers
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
      and hm.user_id = (select auth.uid())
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
      and hm.user_id = (select auth.uid())
      and hm.role = 'owner'
  );
$$;

-- 3. Restrict SECURITY DEFINER RPCs to authenticated users only (least privilege)
revoke execute on function public.create_household_with_owner(text, text) from public, anon;
grant execute on function public.create_household_with_owner(text, text) to authenticated;

revoke execute on function public.redeem_household_invite(text) from public, anon;
grant execute on function public.redeem_household_invite(text) to authenticated;

revoke execute on function public.is_household_member(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;

revoke execute on function public.is_household_owner(uuid) from public, anon;
grant execute on function public.is_household_owner(uuid) to authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 4. Replace deprecated auth.role() policy and wrap auth.uid() in (select auth.uid())
drop policy if exists "products_select_authenticated" on public.products;
create policy "products_select_authenticated"
  on public.products for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_select_co_member" on public.profiles;
create policy "profiles_select_self_or_co_member"
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.household_members my_membership
      join public.household_members peer_membership
        on my_membership.household_id = peer_membership.household_id
      where my_membership.user_id = (select auth.uid())
        and peer_membership.user_id = public.profiles.id
    )
  );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "households_insert_authenticated" on public.households;
create policy "households_insert_authenticated"
  on public.households for insert
  to authenticated
  with check ((select auth.uid()) = created_by);

drop policy if exists "household_members_delete_owner_or_self" on public.household_members;
create policy "household_members_delete_owner_or_self"
  on public.household_members for delete
  to authenticated
  using (user_id = (select auth.uid()) or public.is_household_owner(household_id));

drop policy if exists "receipts_insert_member" on public.receipts;
create policy "receipts_insert_member"
  on public.receipts for insert
  to authenticated
  with check (
    public.is_household_member(household_id)
    and uploaded_by = (select auth.uid())
  );

drop policy if exists "household_invites_insert_owner" on public.household_invites;
create policy "household_invites_insert_owner"
  on public.household_invites for insert
  to authenticated
  with check (
    public.is_household_owner(household_id)
    and created_by = (select auth.uid())
  );

-- 5. Add covering indexes on remaining foreign keys
create index if not exists idx_households_created_by
  on public.households(created_by);

create index if not exists idx_inventory_items_product_id
  on public.inventory_items(product_id);

create index if not exists idx_inventory_items_created_by
  on public.inventory_items(created_by);

create index if not exists idx_shopping_items_created_by
  on public.shopping_items(created_by);

create index if not exists idx_receipts_uploaded_by
  on public.receipts(uploaded_by);

create index if not exists idx_household_invites_created_by
  on public.household_invites(created_by);
