-- PANTRYGO - Shared Households & Temporary Invite Codes

-- Allow household co-members to read minimal public profile info (display_name)
create policy "profiles_select_co_member"
  on public.profiles for select
  using (
    exists (
      select 1
      from public.household_members my_membership
      join public.household_members peer_membership
        on my_membership.household_id = peer_membership.household_id
      where my_membership.user_id = auth.uid()
        and peer_membership.user_id = public.profiles.id
    )
  );

-- Temporary invite codes table (readable/manageable directly ONLY by household owners)
create table if not exists public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  code text not null unique check (char_length(code) between 6 and 16),
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_household_invites_household_id
  on public.household_invites(household_id);

create index if not exists idx_household_invites_code
  on public.household_invites(code);

alter table public.household_invites enable row level security;

create policy "household_invites_select_owner"
  on public.household_invites for select
  using (public.is_household_owner(household_id));

create policy "household_invites_insert_owner"
  on public.household_invites for insert
  with check (
    public.is_household_owner(household_id)
    and created_by = auth.uid()
  );

create policy "household_invites_update_owner"
  on public.household_invites for update
  using (public.is_household_owner(household_id))
  with check (public.is_household_owner(household_id));

create policy "household_invites_delete_owner"
  on public.household_invites for delete
  using (public.is_household_owner(household_id));

-- Secure RPC to redeem a temporary invite code without exposing household_invites rows
create or replace function public.redeem_household_invite(raw_invite_code text)
returns public.households
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_normalized_code text;
  v_invite public.household_invites;
  v_household public.households;
begin
  if v_user_id is null then
    raise exception 'UNAUTHORIZED';
  end if;

  v_normalized_code := upper(regexp_replace(coalesce(raw_invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if char_length(v_normalized_code) < 6 or char_length(v_normalized_code) > 16 then
    raise exception 'INVALID_OR_EXPIRED_INVITE';
  end if;

  select *
  into v_invite
  from public.household_invites hi
  where hi.code = v_normalized_code
    and hi.revoked_at is null
    and hi.expires_at > now()
  limit 1;

  if v_invite.id is null then
    raise exception 'INVALID_OR_EXPIRED_INVITE';
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (v_invite.household_id, v_user_id, 'member')
  on conflict (household_id, user_id) do nothing;

  select *
  into v_household
  from public.households h
  where h.id = v_invite.household_id;

  return v_household;
end;
$$;
