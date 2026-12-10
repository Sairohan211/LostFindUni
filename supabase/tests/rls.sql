-- ============================================================================
-- Lost & Found AI — Row Level Security (RLS) Verification Script
-- ============================================================================
-- How to run:
-- 1. Open your Supabase Dashboard -> SQL Editor -> New query.
-- 2. Paste this entire file and click "Run".
-- 3. Everything runs inside `BEGIN; ... ROLLBACK;` so no permanent rows are left behind.
--    If all assertions pass, you will see `NOTICE: ALL RLS SECURITY TESTS PASSED`.
-- ============================================================================

begin;

do $$
declare
  v_user_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_user_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_item_a uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  v_notif_a uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  v_count int;
  v_privilege_blocked boolean := false;
begin
  -- 1. Seed two test users in auth.users (trigger auto-creates public.profiles)
  insert into auth.users (id, email, raw_user_meta_data)
  values
    (v_user_a, 'rls-test-a@example.edu', '{"full_name":"RLS User A"}'::jsonb),
    (v_user_b, 'rls-test-b@example.edu', '{"full_name":"RLS User B"}'::jsonb)
  on conflict (id) do nothing;

  -- 2. Seed User A's item, item_secrets, notification, and private-images storage object
  insert into public.items (id, type, user_id, description, status)
  values (v_item_a, 'found', v_user_a, 'Black wallet found near library', 'reported');

  insert into public.item_secrets (item_id, hidden_details, private_image_path, owner_private_notes)
  values (
    v_item_a,
    '[{"detail":"Blue metro card inside","question":"What transit card is inside?","box":null}]'::jsonb,
    v_user_a::text || '/secret-wallet.jpg',
    '{"text":"Has initials A.K."}'::jsonb
  );

  insert into public.notifications (id, user_id, message, read)
  values (v_notif_a, v_user_a, 'Private notification for User A', false);

  insert into storage.objects (bucket_id, name, owner)
  values ('private-images', v_user_a::text || '/secret-wallet.jpg', v_user_a);

  -- 3. Switch session context to User B (authenticated role + JWT claims)
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text,
    true
  );

  -- Assertion 1: User B CANNOT read User A's item_secrets
  select count(*) into v_count
  from public.item_secrets
  where item_id = v_item_a;
  if v_count <> 0 then
    raise exception 'RLS FAILURE: User B read % rows from User A item_secrets', v_count;
  end if;

  -- Assertion 2: User B CANNOT read User A's private-images storage objects
  select count(*) into v_count
  from storage.objects
  where bucket_id = 'private-images'
    and name = v_user_a::text || '/secret-wallet.jpg';
  if v_count <> 0 then
    raise exception 'RLS FAILURE: User B read % objects from User A private-images', v_count;
  end if;

  -- Assertion 3: User B CANNOT read User A's notifications
  select count(*) into v_count
  from public.notifications
  where id = v_notif_a;
  if v_count <> 0 then
    raise exception 'RLS FAILURE: User B read % notifications belonging to User A', v_count;
  end if;

  -- Assertion 4: User B CANNOT escalate their own role or trust_score
  begin
    update public.profiles
    set role = 'admin', trust_score = 999
    where id = v_user_b;
  exception
    when others then
      v_privilege_blocked := true;
  end;

  if not v_privilege_blocked then
    raise exception 'RLS FAILURE: User B was allowed to modify their own role or trust_score';
  end if;

  -- Reset role before rollback
  perform set_config('role', 'postgres', true);
  raise notice 'ALL RLS SECURITY TESTS PASSED';
end
$$;

rollback;
