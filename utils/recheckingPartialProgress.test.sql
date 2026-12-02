-- Run only inside a transaction that is rolled back after this script.
-- Verifies partial rechecking progress, undo/delete, cumulative review totals,
-- daily work logs, and permission checks without committing test data.
do $$
declare
  admin_id uuid;
  checker_id uuid;
  rechecker_id uuid;
  class_id bigint;
  v_duty_id uuid;
  duty_rev integer;
  log1_id uuid;
  log2_id uuid;
  res jsonb;
  rev_row public.rechecking_reviews;
begin
  select id into admin_id from public.profiles where lower(role) in ('admin','superadmin') and is_active is not false order by id limit 1;
  select id into checker_id from public.profiles where lower(role) = 'teacher' and is_active is not false order by id limit 1;
  select id into rechecker_id from public.profiles where lower(role) = 'teacher' and is_active is not false and id <> checker_id order by id limit 1;
  select id into class_id from public.classes order by id limit 1;
  if admin_id is null or checker_id is null or rechecker_id is null or class_id is null then
    raise exception 'Test requires an active admin, two teachers and a class';
  end if;

  -- Admin creates a routine duty assigned to rechecker_id
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  res := public.save_rechecking_duty(jsonb_build_object(
    'duty_type', 'routine',
    'class_id', class_id,
    'subject', 'Partial Progress Test Subject',
    'title', 'Partial Progress Test',
    'checker_id', checker_id,
    'rechecker_id', rechecker_id,
    'materials', jsonb_build_array('notebook', 'workbook'),
    'rechecking_deadline', '2027-01-15'
  ));
  v_duty_id := (res->>'id')::uuid;
  duty_rev := (res->>'revision')::integer;

  -- Checker must NOT be allowed to log progress
  perform set_config('request.jwt.claim.sub', checker_id::text, true);
  begin
    perform public.log_rechecking_progress(v_duty_id, jsonb_build_object('satisfactory_count', 5));
    raise exception 'Checker unexpectedly logged rechecker progress';
  exception when others then
    if sqlerrm <> 'Only the assigned rechecker or an authorised manager can log progress' then raise; end if;
  end;

  -- Rechecker logs Day 1 partial progress
  perform set_config('request.jwt.claim.sub', rechecker_id::text, true);
  res := public.log_rechecking_progress(v_duty_id, jsonb_build_object(
    'worked_on', '2026-12-01',
    'very_poor_count', 1,
    'poor_count', 2,
    'slightly_poor_count', 0,
    'satisfactory_count', 7,
    'incomplete_or_absent_count', 0,
    'syllabus_week', 10,
    'total_items', 25,
    'notes', 'Day 1: checked first 10 notebooks'
  ));
  log1_id := (res->>'log_id')::uuid;
  if res->>'status' <> 'in_progress' then raise exception 'Expected in_progress after partial log'; end if;
  if (res->>'items_checked')::int <> 10 then raise exception 'Expected 10 items_checked on Day 1'; end if;
  if not exists(select 1 from public.rechecking_duties where id = v_duty_id and status = 'in_progress' and total_items = 25) then
    raise exception 'Duty did not update to in_progress with total_items=25';
  end if;

  -- Rechecker logs a mistaken Day 2 entry and deletes it
  res := public.log_rechecking_progress(v_duty_id, jsonb_build_object(
    'worked_on', '2026-12-02',
    'satisfactory_count', 99,
    'notes', 'Typo entry'
  ));
  log2_id := (res->>'log_id')::uuid;
  res := public.delete_rechecking_progress_log(log2_id);
  if res->>'status' <> 'in_progress' then raise exception 'Expected status to stay in_progress when 1 partial log remains'; end if;

  -- Deleting the last partial log reverts status back to awaiting_recheck
  res := public.delete_rechecking_progress_log(log1_id);
  if res->>'status' <> 'awaiting_recheck' then raise exception 'Expected awaiting_recheck after deleting all partial logs'; end if;

  -- Re-log Day 1 and Day 2 partial progress
  perform public.log_rechecking_progress(v_duty_id, jsonb_build_object(
    'worked_on', '2026-12-01',
    'very_poor_count', 1,
    'poor_count', 2,
    'satisfactory_count', 7,
    'syllabus_week', 11,
    'notes', 'Day 1 batch'
  ));
  perform public.log_rechecking_progress(v_duty_id, jsonb_build_object(
    'worked_on', '2026-12-02',
    'slightly_poor_count', 3,
    'satisfactory_count', 7,
    'incomplete_or_absent_count', 1,
    'notes', 'Day 2 batch'
  ));

  -- Day 3: Finalize with 4 more satisfactory items (inheriting syllabus_week 11)
  res := public.submit_rechecking_review(v_duty_id, jsonb_build_object(
    'reviewed_on', '2026-12-03',
    'satisfactory_count', 4,
    'notes_to_teacher', 'All 25 copies checked. Please improve marking consistency.',
    'outcome', 'completed'
  ));
  if res->>'status' <> 'completed' then raise exception 'Expected completed status after final review'; end if;

  select * into rev_row from public.rechecking_reviews where duty_id = v_duty_id and review_round = 1;
  if not found then raise exception 'Review row was not created'; end if;
  if rev_row.very_poor_count <> 1 or rev_row.poor_count <> 2 or rev_row.slightly_poor_count <> 3
      or rev_row.satisfactory_count <> 18 or rev_row.incomplete_or_absent_count <> 1 then
    raise exception 'Cumulative review counts mismatch: %,%,%,%,%',
      rev_row.very_poor_count, rev_row.poor_count, rev_row.slightly_poor_count, rev_row.satisfactory_count, rev_row.incomplete_or_absent_count;
  end if;
  if rev_row.syllabus_week <> 11 then raise exception 'Expected inherited syllabus_week=11, got %', rev_row.syllabus_week; end if;

  -- Daily log should have 3 entries across 3 distinct days totaling 25 items
  if (select count(*) from public.rechecking_progress_logs where duty_id = v_duty_id) <> 3 then
    raise exception 'Expected 3 daily progress log entries';
  end if;
  if (select sum(items_checked) from public.rechecking_progress_logs where duty_id = v_duty_id) <> 25 then
    raise exception 'Expected daily logs to sum to 25 items';
  end if;
end $$;
