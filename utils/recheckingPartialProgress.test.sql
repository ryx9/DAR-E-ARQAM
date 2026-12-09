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

  -- Scenario 2: Routine duty with partial progress saved WITHOUT syllabus_week
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  res := public.save_rechecking_duty(jsonb_build_object(
    'duty_type', 'routine',
    'class_id', class_id,
    'subject', 'Routine Null-Week Test',
    'title', 'Routine Null-Week Sample',
    'checker_id', checker_id,
    'rechecker_id', rechecker_id,
    'materials', jsonb_build_array('notebook'),
    'rechecking_deadline', '2027-01-20'
  ));
  v_duty_id := (res->>'id')::uuid;

  perform set_config('request.jwt.claim.sub', rechecker_id::text, true);
  res := public.log_rechecking_progress(v_duty_id, jsonb_build_object(
    'worked_on', '2026-12-04',
    'satisfactory_count', 12,
    'poor_count', 3,
    'notes', 'Checked 15 copies, week not entered yet'
  ));
  if res->>'status' <> 'in_progress' then raise exception 'Expected in_progress for null-week routine duty'; end if;

  -- Attempting to mark complete without syllabus_week must fail with clear message
  begin
    perform public.submit_rechecking_review(v_duty_id, jsonb_build_object(
      'reviewed_on', '2026-12-04',
      'outcome', 'completed'
    ));
    raise exception 'Expected routine completion without syllabus_week to fail';
  exception when others then
    if sqlerrm <> 'Enter the syllabus week covered by this routine recheck' then raise; end if;
  end;

  -- Supplying syllabus_week with 0 new items completes cleanly and preserves partial counts
  res := public.submit_rechecking_review(v_duty_id, jsonb_build_object(
    'reviewed_on', '2026-12-04',
    'syllabus_week', 14,
    'outcome', 'completed'
  ));
  if res->>'status' <> 'completed' then raise exception 'Expected completed status once syllabus_week provided'; end if;
  select * into rev_row from public.rechecking_reviews where duty_id = v_duty_id and review_round = 1;
  if rev_row.satisfactory_count <> 12 or rev_row.poor_count <> 3 or rev_row.syllabus_week <> 14 then
    raise exception 'Unexpected review counts/week for null-week routine completion';
  end if;

  -- Scenario 3: Exam duty partial progress -> complete with 0 new items (no syllabus_week)
  declare
    v_test record;
  begin
    select t.id, t.class_id, t.subject into v_test
    from public.tests t
    where not exists (
      select 1 from public.rechecking_duties d
      where d.test_id = t.id and d.status <> 'cancelled'
    )
    order by t.id desc
    limit 1;

    if v_test.id is not null then
      perform set_config('request.jwt.claim.sub', admin_id::text, true);
      res := public.save_rechecking_duty(jsonb_build_object(
        'duty_type', 'exam',
        'test_id', v_test.id,
        'class_id', v_test.class_id,
        'subject', v_test.subject,
        'title', 'Exam Partial Complete Test',
        'checker_id', checker_id,
        'rechecker_id', rechecker_id,
        'checking_deadline', '2027-01-18',
        'rechecking_deadline', '2027-01-22'
      ));
      v_duty_id := (res->>'id')::uuid;

      perform set_config('request.jwt.claim.sub', checker_id::text, true);
      res := public.complete_rechecking_check(
        v_duty_id,
        20,
        '2026-12-04'::date,
        '2026-12-04T09:00:00Z'::timestamptz,
        'Handed over for exam test'
      );
      if res->>'status' <> 'awaiting_recheck' then raise exception 'Expected awaiting_recheck after exam handover'; end if;

      perform set_config('request.jwt.claim.sub', rechecker_id::text, true);
      res := public.log_rechecking_progress(v_duty_id, jsonb_build_object(
        'worked_on', '2026-12-04',
        'satisfactory_count', 18,
        'slightly_poor_count', 2,
        'notes', 'Checked all 20 exam papers'
      ));
      if res->>'status' <> 'in_progress' then raise exception 'Expected in_progress after exam partial log'; end if;

      res := public.submit_rechecking_review(v_duty_id, jsonb_build_object(
        'reviewed_on', '2026-12-04',
        'outcome', 'completed'
      ));
      if res->>'status' <> 'completed' then raise exception 'Expected exam duty to complete after partial progress'; end if;
      select * into rev_row from public.rechecking_reviews where duty_id = v_duty_id and review_round = 1;
      if rev_row.satisfactory_count <> 18 or rev_row.slightly_poor_count <> 2 or rev_row.syllabus_week is not null then
        raise exception 'Unexpected review row for exam completion after partial progress';
      end if;
    end if;
  end;

  -- Scenario 4: Per-student form entries (partial save -> undo -> update -> complete)
  declare
    v_form_class_id bigint;
    v_student_1 text;
    v_student_2 text;
    v_name_1 text;
    v_name_2 text;
    v_student_rows integer;
  begin
    select s.class_id into v_form_class_id
    from public.students s
    where lower(coalesce(s.status, 'active')) = 'active'
    group by s.class_id
    having count(*) >= 2
    order by s.class_id
    limit 1;

    v_form_class_id := coalesce(v_form_class_id, class_id);

    select s.studentid, s.name into v_student_1, v_name_1
    from public.students s
    where s.class_id = v_form_class_id and lower(coalesce(s.status, 'active')) = 'active'
    order by s.name, s.studentid
    limit 1;

    select s.studentid, s.name into v_student_2, v_name_2
    from public.students s
    where s.class_id = v_form_class_id and lower(coalesce(s.status, 'active')) = 'active'
      and s.studentid <> v_student_1
    order by s.name, s.studentid
    limit 1;

    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    res := public.save_rechecking_duty(jsonb_build_object(
      'duty_type', 'routine',
      'class_id', v_form_class_id,
      'subject', 'Student Form Test Subject',
      'title', 'Student Form Sample',
      'checker_id', checker_id,
      'rechecker_id', rechecker_id,
      'materials', jsonb_build_array('workbook'),
      'rechecking_deadline', '2027-01-25'
    ));
    v_duty_id := (res->>'id')::uuid;

    -- Day 1: Save 1 student + 1 manual student
    perform set_config('request.jwt.claim.sub', rechecker_id::text, true);
    res := public.log_rechecking_progress(v_duty_id, jsonb_build_object(
      'worked_on', '2026-12-08',
      'syllabus_week', 15,
      'notes', 'Checked first two workbooks',
      'student_entries', jsonb_build_array(
        jsonb_build_object(
          'student_id', v_student_1,
          'student_key', coalesce('s:' || v_student_1, 'm:student1'),
          'student_name', coalesce(v_name_1, 'Student 1'),
          'roll_order', 1,
          'is_checked', true,
          'unchecked_count', 1,
          'no_correction_count', 2,
          'poor_checking_count', 0,
          'wrong_answer_count', 0,
          'remarks', 'Pages 4-5 unchecked'
        ),
        jsonb_build_object(
          'student_id', v_student_2,
          'student_key', coalesce('s:' || v_student_2, 'm:student2'),
          'student_name', coalesce(v_name_2, 'Student 2'),
          'roll_order', 2,
          'is_checked', true,
          'unchecked_count', 0,
          'no_correction_count', 0,
          'poor_checking_count', 0,
          'wrong_answer_count', 0,
          'remarks', ''
        )
      )
    ));
    log1_id := (res->>'log_id')::uuid;
    if (res->>'students_checked')::int <> 2 then
      raise exception 'Expected 2 students_checked on Day 1, got %', res->>'students_checked';
    end if;

    -- Undo Day 1 removes synced student entries and resets duty back to awaiting_recheck
    res := public.delete_rechecking_progress_log(log1_id);
    if res->>'status' <> 'awaiting_recheck' then
      raise exception 'Expected awaiting_recheck after undoing student-form progress log';
    end if;
    select count(*) into v_student_rows from public.rechecking_student_entries where duty_id = v_duty_id;
    if v_student_rows <> 0 then
      raise exception 'Expected 0 remaining student entries after undo, found %', v_student_rows;
    end if;

    -- Re-save Day 1 partial, then finalize with updated student + new manual student
    perform public.log_rechecking_progress(v_duty_id, jsonb_build_object(
      'worked_on', '2026-12-08',
      'syllabus_week', 15,
      'student_entries', jsonb_build_array(
        jsonb_build_object(
          'student_id', v_student_1,
          'student_key', coalesce('s:' || v_student_1, 'm:student1'),
          'student_name', coalesce(v_name_1, 'Student 1'),
          'roll_order', 1,
          'is_checked', true,
          'unchecked_count', 1,
          'no_correction_count', 2,
          'poor_checking_count', 0,
          'wrong_answer_count', 0,
          'remarks', 'Pages 4-5 unchecked'
        )
      )
    ));

    res := public.submit_rechecking_review(v_duty_id, jsonb_build_object(
      'reviewed_on', '2026-12-09',
      'syllabus_week', 15,
      'notes_to_teacher', 'Follow up on unchecked pages and wrong Q3.',
      'outcome', 'completed',
      'student_entries', jsonb_build_array(
        jsonb_build_object(
          'student_id', v_student_1,
          'student_key', coalesce('s:' || v_student_1, 'm:student1'),
          'student_name', coalesce(v_name_1, 'Student 1'),
          'roll_order', 1,
          'is_checked', true,
          'unchecked_count', 1,
          'no_correction_count', 2,
          'poor_checking_count', 1,
          'wrong_answer_count', 0,
          'remarks', 'Pages 4-5 unchecked'
        ),
        jsonb_build_object(
          'student_id', null,
          'student_key', 'm:manual_ali',
          'student_name', 'Ali Manual',
          'roll_order', 2,
          'is_checked', true,
          'unchecked_count', 0,
          'no_correction_count', 0,
          'poor_checking_count', 0,
          'wrong_answer_count', 1,
          'remarks', 'Wrong answer on Q3'
        ),
        jsonb_build_object(
          'student_id', v_student_2,
          'student_key', coalesce('s:' || v_student_2, 'm:student2'),
          'student_name', coalesce(v_name_2, 'Student 2'),
          'roll_order', 3,
          'is_checked', true,
          'unchecked_count', 0,
          'no_correction_count', 0,
          'poor_checking_count', 0,
          'wrong_answer_count', 0,
          'remarks', ''
        )
      )
    ));
    if res->>'status' <> 'completed' then
      raise exception 'Expected completed status for student-form review';
    end if;

    select * into rev_row from public.rechecking_reviews where duty_id = v_duty_id and review_round = 1;
    if rev_row.students_checked_count <> 3
        or rev_row.unchecked_count <> 1
        or rev_row.no_correction_count <> 2
        or rev_row.poor_checking_count <> 1
        or rev_row.wrong_answer_count <> 1
        or rev_row.satisfactory_count <> 1 then
      raise exception 'Student form review totals mismatch: checked=%, u=%, nc=%, p=%, wa=%, clean=%',
        rev_row.students_checked_count, rev_row.unchecked_count, rev_row.no_correction_count,
        rev_row.poor_checking_count, rev_row.wrong_answer_count, rev_row.satisfactory_count;
    end if;

    -- Scenario 5: Marking students as not_present individually, converting one to checked, and finalizing
    perform set_config('request.jwt.claim.sub', admin_id::text, true);
    res := public.save_rechecking_duty(jsonb_build_object(
      'duty_type', 'routine',
      'class_id', v_form_class_id,
      'subject', 'Book Not Present Test',
      'title', 'Book Not Present Sample',
      'checker_id', checker_id,
      'rechecker_id', rechecker_id,
      'materials', jsonb_build_array('notebook'),
      'rechecking_deadline', '2027-01-26'
    ));
    v_duty_id := (res->>'id')::uuid;

    perform set_config('request.jwt.claim.sub', rechecker_id::text, true);
    res := public.log_rechecking_progress(v_duty_id, jsonb_build_object(
      'worked_on', '2026-12-09',
      'syllabus_week', 16,
      'student_entries', jsonb_build_array(
        jsonb_build_object(
          'student_id', v_student_1,
          'student_key', coalesce('s:' || v_student_1, 'm:student1'),
          'student_name', coalesce(v_name_1, 'Student 1'),
          'roll_order', 1,
          'entry_status', 'not_present',
          'is_checked', false,
          'unchecked_count', 3,
          'remarks', 'On leave'
        ),
        jsonb_build_object(
          'student_id', v_student_2,
          'student_key', coalesce('s:' || v_student_2, 'm:student2'),
          'student_name', coalesce(v_name_2, 'Student 2'),
          'roll_order', 2,
          'entry_status', 'not_present',
          'is_checked', false,
          'remarks', ''
        )
      )
    ));
    if (res->>'students_not_present')::int <> 2 or (res->>'students_checked')::int <> 0 then
      raise exception 'Expected 0 checked and 2 not_present on Day 1, got %', res;
    end if;

    -- Transition student 2 from not_present to clean checked and complete
    res := public.submit_rechecking_review(v_duty_id, jsonb_build_object(
      'reviewed_on', '2026-12-09',
      'syllabus_week', 16,
      'outcome', 'completed',
      'student_entries', jsonb_build_array(
        jsonb_build_object(
          'student_id', v_student_1,
          'student_key', coalesce('s:' || v_student_1, 'm:student1'),
          'student_name', coalesce(v_name_1, 'Student 1'),
          'roll_order', 1,
          'entry_status', 'not_present',
          'is_checked', false,
          'remarks', 'On leave'
        ),
        jsonb_build_object(
          'student_id', v_student_2,
          'student_key', coalesce('s:' || v_student_2, 'm:student2'),
          'student_name', coalesce(v_name_2, 'Student 2'),
          'roll_order', 2,
          'entry_status', 'checked',
          'is_checked', true,
          'unchecked_count', 0,
          'no_correction_count', 0,
          'poor_checking_count', 0,
          'wrong_answer_count', 0,
          'remarks', ''
        )
      )
    ));
    if res->>'status' <> 'completed' then
      raise exception 'Expected completed status for not_present scenario';
    end if;
    select * into rev_row from public.rechecking_reviews where duty_id = v_duty_id and review_round = 1;
    if rev_row.students_checked_count <> 1
        or rev_row.students_not_present_count <> 1
        or rev_row.satisfactory_count <> 1
        or rev_row.unchecked_count <> 0 then
      raise exception 'Not-present review totals mismatch: checked=%, not_present=%, clean=%, u=%',
        rev_row.students_checked_count, rev_row.students_not_present_count, rev_row.satisfactory_count, rev_row.unchecked_count;
    end if;
  end;
end $$;

