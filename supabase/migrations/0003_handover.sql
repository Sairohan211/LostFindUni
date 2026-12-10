-- Handover hardening: expiry, one handover per match, status constraints, index
-- Migration: 0003_handover.sql

alter table public.handovers
  add column if not exists token_expires_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'handovers_match_id_key'
      and conrelid = 'public.handovers'::regclass
  ) then
    alter table public.handovers
      add constraint handovers_match_id_key unique (match_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'handovers_status_check'
      and conrelid = 'public.handovers'::regclass
  ) then
    alter table public.handovers
      add constraint handovers_status_check
      check (status in ('pending', 'completed', 'expired', 'cancelled'));
  end if;
end
$$;

create index if not exists handovers_match_id_idx
  on public.handovers (match_id);

-- Ensure RLS stays enabled; SELECT policy for lost/found owners was added in 0001_init.sql
-- and no client write policies exist. Protect token_hash from direct client reads too.
alter table public.handovers enable row level security;

revoke select (token_hash) on public.handovers from anon, authenticated;
