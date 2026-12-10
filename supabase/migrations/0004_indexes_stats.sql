-- Indexes for all filtered/joined columns + privacy-preserving dashboard_stats() RPC
-- Migration: 0004_indexes_stats.sql

-- ============================================================================
-- 1. Performance Indexes
-- ============================================================================
create index if not exists items_status_idx on public.items (status);
create index if not exists items_type_idx on public.items (type);
create index if not exists items_user_id_idx on public.items (user_id);
create index if not exists items_category_idx on public.items (category);
create index if not exists items_created_at_desc_idx on public.items (created_at desc);

create index if not exists matches_lost_id_idx on public.matches (lost_id);
create index if not exists matches_found_id_idx on public.matches (found_id);
create index if not exists matches_status_idx on public.matches (status);

create index if not exists agent_logs_case_id_created_at_idx
  on public.agent_logs (case_id, created_at);

create index if not exists notifications_user_id_read_created_at_desc_idx
  on public.notifications (user_id, read, created_at desc);

create index if not exists verifications_match_id_idx on public.verifications (match_id);
create index if not exists handovers_match_id_idx on public.handovers (match_id);

-- ============================================================================
-- 2. Privacy-Preserving Aggregate Dashboard RPC
-- ============================================================================
create or replace function public.dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_total_reports int;
  v_lost_count int;
  v_found_count int;
  v_returned_count int;
  v_recovery_rate numeric;
  v_avg_hours_to_return numeric;
  v_by_category jsonb;
  v_status_funnel jsonb;
  v_match_score_bands jsonb;
  v_verification_pass_rate numeric;
  v_hotspots jsonb;
begin
  select
    count(*)::int,
    count(*) filter (where type = 'lost')::int,
    count(*) filter (where type = 'found')::int,
    count(*) filter (where status = 'returned')::int
  into
    v_total_reports,
    v_lost_count,
    v_found_count,
    v_returned_count
  from public.items;

  v_recovery_rate := case
    when v_total_reports > 0
      then round((v_returned_count::numeric / v_total_reports::numeric) * 100, 1)
    else 0
  end;

  select
    round(avg(extract(epoch from (h.used_at - i.created_at)) / 3600.0)::numeric, 1)
  into v_avg_hours_to_return
  from public.handovers as h
  join public.matches as m on m.id = h.match_id
  join public.items as i on i.id = m.lost_id
  where h.status = 'completed'
    and h.used_at is not null;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('category', cat, 'count', cnt)
      order by cnt desc, cat asc
    ),
    '[]'::jsonb
  )
  into v_by_category
  from (
    select coalesce(nullif(trim(category), ''), 'uncategorized') as cat, count(*)::int as cnt
    from public.items
    group by 1
  ) as c;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('status', s.status, 'count', coalesce(cnt.cnt, 0))
      order by s.ord
    ),
    '[]'::jsonb
  )
  into v_status_funnel
  from (
    values
      (1, 'reported'),
      (2, 'matched'),
      (3, 'verifying'),
      (4, 'verified'),
      (5, 'handover'),
      (6, 'returned'),
      (7, 'escalated'),
      (8, 'rejected'),
      (9, 'expired')
  ) as s(ord, status)
  left join (
    select status, count(*)::int as cnt
    from public.items
    group by status
  ) as cnt on cnt.status = s.status;

  select jsonb_build_object(
    'band_50_79', count(*) filter (where score >= 50 and score <= 79)::int,
    'band_80_100', count(*) filter (where score >= 80 and score <= 100)::int
  )
  into v_match_score_bands
  from public.matches;

  select
    case
      when count(*) > 0
        then round((count(*) filter (where result = 'passed')::numeric / count(*)::numeric) * 100, 1)
      else null
    end
  into v_verification_pass_rate
  from public.verifications;

  -- ~100 m grid cells (0.001 degree latitude ~ 111 m), minimum 2 reports per cell
  select coalesce(
    jsonb_agg(
      jsonb_build_object('lat', grid_lat, 'lng', grid_lng, 'count', cnt)
      order by cnt desc
    ),
    '[]'::jsonb
  )
  into v_hotspots
  from (
    select
      round(lat::numeric, 3)::double precision as grid_lat,
      round(lng::numeric, 3)::double precision as grid_lng,
      count(*)::int as cnt
    from public.items
    where lat is not null
      and lng is not null
    group by 1, 2
    having count(*) >= 2
  ) as cells;

  return jsonb_build_object(
    'total_reports', v_total_reports,
    'lost_count', v_lost_count,
    'found_count', v_found_count,
    'returned_count', v_returned_count,
    'recovery_rate', v_recovery_rate,
    'avg_hours_to_return', v_avg_hours_to_return,
    'by_category', v_by_category,
    'status_funnel', v_status_funnel,
    'match_score_bands', v_match_score_bands,
    'verification_pass_rate', v_verification_pass_rate,
    'hotspots', v_hotspots
  );
end;
$$;

revoke all on function public.dashboard_stats() from public, anon;
grant execute on function public.dashboard_stats() to authenticated;
