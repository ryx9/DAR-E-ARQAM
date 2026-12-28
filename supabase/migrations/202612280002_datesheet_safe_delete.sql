-- Safe deletion helpers for datesheet schedules and unmarked orphaned tests.

create or replace function public.cleanup_unmarked_tests(p_test_ids bigint[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted bigint[] := '{}';
  v_preserved bigint[] := '{}';
  v_id bigint;
  v_has_marks boolean;
  v_has_batch_link boolean;
begin
  if auth.uid() is null and current_user not in ('postgres', 'service_role') then
    raise exception 'Authentication required';
  end if;

  if p_test_ids is null or array_length(p_test_ids, 1) is null then
    return jsonb_build_object(
      'deleted_tests', 0,
      'preserved_tests', 0,
      'deleted_test_ids', '[]'::jsonb,
      'preserved_test_ids', '[]'::jsonb
    );
  end if;

  for v_id in
    select distinct t.id
    from public.tests t
    where t.id = any(p_test_ids)
    order by t.id
  loop
    select exists (
      select 1 from public.marks m where m.test_id = v_id
    ) into v_has_marks;

    select exists (
      select 1 from public.datesheet_batch_tests bt where bt.test_id = v_id
    ) into v_has_batch_link;

    if v_has_batch_link then
      continue;
    end if;

    if v_has_marks then
      v_preserved := array_append(v_preserved, v_id);
    else
      delete from public.tests where id = v_id;
      v_deleted := array_append(v_deleted, v_id);
    end if;
  end loop;

  return jsonb_build_object(
    'deleted_tests', coalesce(array_length(v_deleted, 1), 0),
    'preserved_tests', coalesce(array_length(v_preserved, 1), 0),
    'deleted_test_ids', to_jsonb(v_deleted),
    'preserved_test_ids', to_jsonb(v_preserved)
  );
end;
$$;

revoke all on function public.cleanup_unmarked_tests(bigint[]) from public, anon;
grant execute on function public.cleanup_unmarked_tests(bigint[]) to authenticated;

create or replace function public.delete_unmarked_datesheet_schedule(
  p_batch_id bigint,
  p_schedule_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_test_ids bigint[];
  v_cleanup jsonb;
  v_min_date date;
  v_max_date date;
begin
  if auth.uid() is null and current_user not in ('postgres', 'service_role') then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
    from public.datesheet_batch_schedules s
    where s.id = p_schedule_id and s.batch_id = p_batch_id
  ) then
    raise exception 'Schedule not found in this examination period';
  end if;

  select coalesce(array_agg(bt.test_id), '{}'::bigint[])
  into v_test_ids
  from public.datesheet_batch_tests bt
  where bt.batch_id = p_batch_id and bt.schedule_id = p_schedule_id;

  delete from public.datesheet_batch_tests
  where batch_id = p_batch_id and schedule_id = p_schedule_id;

  delete from public.datesheet_batch_classes
  where batch_id = p_batch_id and schedule_id = p_schedule_id;

  delete from public.datesheet_batch_schedules
  where id = p_schedule_id and batch_id = p_batch_id;

  v_cleanup := public.cleanup_unmarked_tests(v_test_ids);

  select min(t.date), max(t.date)
  into v_min_date, v_max_date
  from public.datesheet_batch_tests bt
  join public.tests t on t.id = bt.test_id
  where bt.batch_id = p_batch_id;

  if v_min_date is not null and v_max_date is not null then
    update public.datesheet_batches
    set exam_start_date = v_min_date,
        exam_end_date = v_max_date
    where id = p_batch_id;
  end if;

  return v_cleanup || jsonb_build_object(
    'batch_id', p_batch_id,
    'schedule_id', p_schedule_id
  );
end;
$$;

revoke all on function public.delete_unmarked_datesheet_schedule(bigint, bigint) from public, anon;
grant execute on function public.delete_unmarked_datesheet_schedule(bigint, bigint) to authenticated;
