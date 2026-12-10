-- Explicit schema, table, column, sequence, and function privileges for Supabase roles.
-- Fixes `permission denied for table items` (and other tables) when default schema grants are absent.
-- Migration: 0005_grants.sql

grant usage on schema public to anon, authenticated, service_role;

-- Server-only admin client (service_role) gets full access across public schema objects
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Revoke direct anonymous access to public tables
revoke all on all tables in schema public from anon;

-- Grant authenticated users table permissions governed by Row Level Security
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, insert, update, delete on public.item_secrets to authenticated;
grant select on public.pickup_points to authenticated;
grant select on public.matches to authenticated;
grant select, insert on public.verifications to authenticated;
grant select on public.agent_logs to authenticated;
grant select, update on public.notifications to authenticated;

-- Handovers: allow authenticated users to read non-secret columns only (never token_hash)
revoke all on public.handovers from anon, authenticated;
grant select (
  id,
  match_id,
  pickup_point_id,
  scheduled_time,
  status,
  used_at,
  created_at,
  token_expires_at
) on public.handovers to authenticated;

grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.is_admin()
  to authenticated, service_role;
grant execute on function public.match_candidates(vector(768), text, uuid, int)
  to authenticated, service_role;
grant execute on function public.dashboard_stats()
  to authenticated, service_role;
