-- Lost & Found AI — Initial Database Schema, RLS, Storage, and Realtime
-- Migration: 0001_init.sql

-- ============================================================================
-- 1. Extensions
-- ============================================================================
create extension if not exists vector;

-- ============================================================================
-- 2. Tables
-- ============================================================================

-- User profiles linked 1:1 to auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  trust_score int not null default 100,
  created_at timestamptz not null default now()
);

-- Public-safe lost and found item reports.
-- IMPORTANT: This table must contain ONLY public-safe data.
-- `attributes` and `description` must never include hidden verification details.
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('lost', 'found')),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category text,
  description text,
  attributes jsonb not null default '{}'::jsonb,
  is_sensitive boolean not null default false,
  public_image_path text,
  lat double precision,
  lng double precision,
  location_note text,
  event_time timestamptz,
  time_window_end timestamptz,
  status text not null default 'reported' check (
    status in (
      'reported',
      'matched',
      'verifying',
      'verified',
      'handover',
      'returned',
      'rejected',
      'expired',
      'escalated'
    )
  ),
  escalation_reason text,
  embedding vector(768),
  created_at timestamptz not null default now()
);

-- Private secrets for an item: hidden verification details, original image path,
-- and owner-only notes. Never exposed to other users.
create table if not exists public.item_secrets (
  item_id uuid primary key references public.items (id) on delete cascade,
  hidden_details jsonb,
  private_image_path text,
  owner_private_notes jsonb
);

-- Pre-seeded safe campus pickup locations for handovers
create table if not exists public.pickup_points (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  lat double precision not null,
  lng double precision not null,
  description text
);

-- Candidate and active matches between a lost item and a found item
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  lost_id uuid not null references public.items (id) on delete cascade,
  found_id uuid not null references public.items (id) on delete cascade,
  score int not null check (score >= 0 and score <= 100),
  reasons jsonb not null default '{}'::jsonb,
  status text not null default 'suggested',
  created_at timestamptz not null default now(),
  unique (lost_id, found_id)
);

-- Hidden-detail ownership verification sessions for a match
create table if not exists public.verifications (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  claimant_id uuid not null references public.profiles (id) on delete cascade,
  questions jsonb,
  answers jsonb,
  score int,
  result text,
  attempts int not null default 0,
  created_at timestamptz not null default now()
);

-- Safe pickup handover schedule and one-time QR token hash
create table if not exists public.handovers (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  pickup_point_id uuid references public.pickup_points (id) on delete set null,
  token_hash text,
  scheduled_time timestamptz,
  status text not null default 'pending',
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Audit trail of every agent action and case state transition
create table if not exists public.agent_logs (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.items (id) on delete cascade,
  agent text not null,
  action text not null,
  output jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- In-app notifications delivered via Supabase Realtime
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null,
  match_id uuid references public.matches (id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Seed 5 sample campus pickup points (edit coordinates later for your venue)
insert into public.pickup_points (name, lat, lng, description)
values
  ('Security Desk', 17.4450, 78.3490, '24/7 Campus Security Desk near the central plaza.'),
  ('Library Counter', 17.4458, 78.3496, 'Main Library circulation and lost-and-found desk.'),
  ('Main Gate', 17.4442, 78.3484, 'Primary campus entrance guard post.'),
  ('Student Center', 17.4454, 78.3504, 'Student Center ground floor reception lobby.'),
  ('Admin Office', 17.4462, 78.3489, 'Administration building front help desk.')
on conflict (name) do nothing;

-- ============================================================================
-- 3. Indexes
-- ============================================================================

-- HNSW index on items.embedding for fast cosine similarity shortlisting
create index if not exists items_embedding_hnsw_idx
  on public.items using hnsw (embedding vector_cosine_ops);

create index if not exists items_type_status_idx
  on public.items (type, status);

create index if not exists items_user_id_idx
  on public.items (user_id);

create index if not exists matches_lost_id_idx
  on public.matches (lost_id);

create index if not exists matches_found_id_idx
  on public.matches (found_id);

create index if not exists agent_logs_case_id_created_at_idx
  on public.agent_logs (case_id, created_at);

create index if not exists notifications_user_id_read_created_at_idx
  on public.notifications (user_id, read, created_at desc);

-- ============================================================================
-- 4. Functions & Triggers
-- ============================================================================

-- Helper to check admin role without triggering recursive RLS on profiles
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Automatically create a profiles row whenever a new auth.users row is created
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent authenticated client users from modifying their own role or trust_score
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    if new.role is distinct from old.role or new.trust_score is distinct from old.trust_score then
      raise exception 'Users cannot modify role or trust_score';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- Vector similarity candidate shortlist against the opposite item type
create or replace function public.match_candidates(
  query_embedding vector(768),
  query_type text,
  query_user_id uuid,
  match_count int default 20
)
returns table (
  id uuid,
  similarity double precision
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    i.id,
    (1 - (i.embedding <=> query_embedding))::double precision as similarity
  from public.items as i
  where i.embedding is not null
    and i.type = case
      when query_type = 'lost' then 'found'
      when query_type = 'found' then 'lost'
      else null
    end
    and i.status in ('reported', 'matched')
    and (query_user_id is null or i.user_id <> query_user_id)
  order by i.embedding <=> query_embedding asc
  limit greatest(coalesce(match_count, 20), 1);
$$;

-- ============================================================================
-- 5. Row Level Security (RLS)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.item_secrets enable row level security;
alter table public.matches enable row level security;
alter table public.verifications enable row level security;
alter table public.handovers enable row level security;
alter table public.pickup_points enable row level security;
alter table public.agent_logs enable row level security;
alter table public.notifications enable row level security;

-- profiles: users read/update own row (role & trust_score guarded by trigger); admins read all
create policy "Users can view own profile and admins view all"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- items: owners insert/update/read own; signed-in users read open items; admins read all
create policy "Items selectable by owner, signed-in users for open items, or admin"
  on public.items for select
  to authenticated
  using (
    auth.uid() = user_id
    or status in ('reported', 'matched')
    or public.is_admin()
  );

create policy "Users can insert own items"
  on public.items for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Users can update own items"
  on public.items for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- item_secrets: readable and writable ONLY by the owning item's user
create policy "Item owners can select own item secrets"
  on public.item_secrets for select
  to authenticated
  using (
    exists (
      select 1 from public.items i
      where i.id = item_secrets.item_id
        and i.user_id = auth.uid()
    )
  );

create policy "Item owners can insert own item secrets"
  on public.item_secrets for insert
  to authenticated
  with check (
    exists (
      select 1 from public.items i
      where i.id = item_secrets.item_id
        and i.user_id = auth.uid()
    )
  );

create policy "Item owners can update own item secrets"
  on public.item_secrets for update
  to authenticated
  using (
    exists (
      select 1 from public.items i
      where i.id = item_secrets.item_id
        and i.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.items i
      where i.id = item_secrets.item_id
        and i.user_id = auth.uid()
    )
  );

create policy "Item owners can delete own item secrets"
  on public.item_secrets for delete
  to authenticated
  using (
    exists (
      select 1 from public.items i
      where i.id = item_secrets.item_id
        and i.user_id = auth.uid()
    )
  );

-- matches: readable by the owner of either the lost or found item (writes by server only)
create policy "Involved item owners can view matches"
  on public.matches for select
  to authenticated
  using (
    exists (
      select 1 from public.items i
      where i.id in (matches.lost_id, matches.found_id)
        and i.user_id = auth.uid()
    )
  );

-- verifications: readable by involved item owners or claimant; claimant may insert own answers
create policy "Involved item owners or claimant can view verifications"
  on public.verifications for select
  to authenticated
  using (
    claimant_id = auth.uid()
    or exists (
      select 1
      from public.matches m
      join public.items i on i.id in (m.lost_id, m.found_id)
      where m.id = verifications.match_id
        and i.user_id = auth.uid()
    )
  );

create policy "Claimants can insert their own verification answers"
  on public.verifications for insert
  to authenticated
  with check (
    claimant_id = auth.uid()
    and exists (
      select 1
      from public.matches m
      join public.items i on i.id in (m.lost_id, m.found_id)
      where m.id = verifications.match_id
        and i.user_id = auth.uid()
    )
  );

-- handovers: readable by the owner of either the lost or found item (writes by server only)
create policy "Involved item owners can view handovers"
  on public.handovers for select
  to authenticated
  using (
    exists (
      select 1
      from public.matches m
      join public.items i on i.id in (m.lost_id, m.found_id)
      where m.id = handovers.match_id
        and i.user_id = auth.uid()
    )
  );

-- pickup_points: readable by all signed-in users
create policy "Signed-in users can view pickup points"
  on public.pickup_points for select
  to authenticated
  using (auth.uid() is not null);

-- agent_logs: readable by the related item owner and admins (writes by server only)
create policy "Item owners and admins can view agent logs"
  on public.agent_logs for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.items i
      where i.id = agent_logs.case_id
        and i.user_id = auth.uid()
    )
  );

-- notifications: users can read and mark read only their own rows
create policy "Users can view own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can update own notifications"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 6. Storage Buckets & Policies
-- ============================================================================

insert into storage.buckets (id, name, public)
values
  ('private-images', 'private-images', false),
  ('public-safe-images', 'public-safe-images', false)
on conflict (id) do update set public = excluded.public;

-- Signed-in users may upload only into a folder named with their own auth.uid()
create policy "Users can upload to own folder in private-images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'private-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can upload to own folder in public-safe-images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'public-safe-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Nobody may read private-images directly except the folder owner (server uses service-role)
create policy "Owners can read own folder in private-images"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'private-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Note: No client SELECT policy is created on `public-safe-images`.
-- Public-safe images are served exclusively via short-lived signed URLs created by the server.

-- ============================================================================
-- 7. Realtime Publication
-- ============================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'agent_logs'
  ) then
    alter publication supabase_realtime add table public.agent_logs;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'matches'
  ) then
    alter publication supabase_realtime add table public.matches;
  end if;
end
$$;
