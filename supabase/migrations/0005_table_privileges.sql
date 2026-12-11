-- PANTRYGO - Least-Privilege Table Grants for Authenticated Clients and Edge Function Service Role
-- Row-level access remains strictly enforced by RLS policies on all 11 public tables.

grant usage on schema public to authenticated, service_role;

revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;

grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.households to authenticated;
grant select, delete on table public.household_members to authenticated;
grant select on table public.products to authenticated;
grant select, insert, update, delete on table public.inventory_items to authenticated;
grant select, insert, update, delete on table public.shopping_lists to authenticated;
grant select, insert, update, delete on table public.shopping_items to authenticated;
grant select, insert, update, delete on table public.receipts to authenticated;
grant select, insert, update, delete on table public.receipt_items to authenticated;
grant select, insert, update, delete on table public.household_essentials to authenticated;
grant select, insert, update, delete on table public.household_invites to authenticated;

grant usage, select on all sequences in schema public to authenticated;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
