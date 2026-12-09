-- Support explicit per-student status ('checked' vs 'not_present' for books not present /
-- not rechecked) on rechecking_student_entries, plus clean tracking in progress logs and reviews.

alter table public.rechecking_student_entries
  add column if not exists entry_status text not null default 'checked';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.rechecking_student_entries'::regclass
      and conname = 'rechecking_student_entries_entry_status_check'
  ) then
    alter table public.rechecking_student_entries
      add constraint rechecking_student_entries_entry_status_check
      check (entry_status in ('checked', 'not_present'));
  end if;
end $$;

alter table public.rechecking_progress_logs
  add column if not exists students_not_present_count integer not null default 0 check (students_not_present_count >= 0);

alter table public.rechecking_reviews
  add column if not exists students_not_present_count integer not null default 0 check (students_not_present_count >= 0);

create or replace function public.rechecking_sync_student_entries(
  p_duty_id uuid,
  p_review_round integer,
  p_entries jsonb,
  p_worked_on date,
  p_log_id uuid,
  p_actor uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  v_student_id text;
  v_student_key text;
  v_student_name text;
  v_roll integer;
  v_raw_status text;
  v_entry_status text;
  v_checked boolean;
  v_unchecked integer;
  v_no_corr integer;
  v_poor integer;
  v_wrong integer;
  v_remarks text;
  v_existing public.rechecking_student_entries;
  v_new_students integer := 0;
  v_new_not_present integer := 0;
  v_updated_students integer := 0;
  v_batch_unchecked integer := 0;
  v_batch_no_corr integer := 0;
  v_batch_poor integer := 0;
  v_batch_wrong integer := 0;
  v_batch_clean integer := 0;
begin
  if jsonb_typeof(coalesce(p_entries, '[]'::jsonb)) <> 'array' then
    raise exception 'student_entries must be an array';
  end if;

  for item in select value from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    v_student_id := nullif(btrim(coalesce(item->>'student_id', '')), '');
    v_student_name := btrim(coalesce(item->>'student_name', ''));
    if v_student_id is not null and v_student_name = '' then
      select name into v_student_name from public.students where studentid = v_student_id;
    end if;
    v_student_name := coalesce(nullif(v_student_name, ''), 'Student');
    v_student_key := coalesce(
      nullif(btrim(coalesce(item->>'student_key', '')), ''),
      case when v_student_id is not null then 's:' || v_student_id else 'm:' || lower(v_student_name) end
    );
    v_roll := greatest(0, coalesce(nullif(btrim(coalesce(item->>'roll_order', '')), '')::integer, 0));
    v_unchecked := greatest(0, coalesce(nullif(btrim(coalesce(item->>'unchecked_count', '')), '')::integer, 0));
    v_no_corr := greatest(0, coalesce(nullif(btrim(coalesce(item->>'no_correction_count', '')), '')::integer, 0));
    v_poor := greatest(0, coalesce(nullif(btrim(coalesce(item->>'poor_checking_count', '')), '')::integer, 0));
    v_wrong := greatest(0, coalesce(nullif(btrim(coalesce(item->>'wrong_answer_count', '')), '')::integer, 0));
    v_remarks := btrim(coalesce(item->>'remarks', ''));
    v_raw_status := lower(btrim(coalesce(item->>'entry_status', '')));

    if v_raw_status = 'not_present' then
      v_entry_status := 'not_present';
      v_checked := false;
      v_unchecked := 0;
      v_no_corr := 0;
      v_poor := 0;
      v_wrong := 0;
    elsif v_raw_status = 'checked'
        or coalesce((item->>'is_checked')::boolean, false)
        or v_unchecked > 0 or v_no_corr > 0 or v_poor > 0 or v_wrong > 0 or v_remarks <> '' then
      v_entry_status := 'checked';
      v_checked := true;
    else
      v_entry_status := 'pending';
      v_checked := false;
    end if;

    select * into v_existing
    from public.rechecking_student_entries
    where duty_id = p_duty_id
      and review_round = p_review_round
      and student_key = v_student_key
    for update;

    if v_entry_status = 'pending' then
      if found then
        delete from public.rechecking_student_entries where id = v_existing.id;
        v_updated_students := v_updated_students + 1;
      end if;
      continue;
    end if;

    if not found then
      insert into public.rechecking_student_entries (
        duty_id, review_round, student_id, student_key, student_name, roll_order,
        entry_status, is_checked, unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count,
        remarks, worked_on, progress_log_id, actor_id
      )
      values (
        p_duty_id, p_review_round, v_student_id, v_student_key, v_student_name, v_roll,
        v_entry_status, v_checked, v_unchecked, v_no_corr, v_poor, v_wrong,
        v_remarks, p_worked_on, p_log_id, p_actor
      );
      if v_entry_status = 'checked' then
        v_new_students := v_new_students + 1;
        v_batch_unchecked := v_batch_unchecked + v_unchecked;
        v_batch_no_corr := v_batch_no_corr + v_no_corr;
        v_batch_poor := v_batch_poor + v_poor;
        v_batch_wrong := v_batch_wrong + v_wrong;
        if v_unchecked = 0 and v_no_corr = 0 and v_poor = 0 and v_wrong = 0 then
          v_batch_clean := v_batch_clean + 1;
        end if;
      else
        v_new_not_present := v_new_not_present + 1;
      end if;
    else
      if v_existing.entry_status is distinct from v_entry_status
          or v_existing.is_checked is distinct from v_checked
          or v_existing.unchecked_count is distinct from v_unchecked
          or v_existing.no_correction_count is distinct from v_no_corr
          or v_existing.poor_checking_count is distinct from v_poor
          or v_existing.wrong_answer_count is distinct from v_wrong
          or v_existing.remarks is distinct from v_remarks
          or v_existing.student_name is distinct from v_student_name
          or v_existing.roll_order is distinct from v_roll then
        update public.rechecking_student_entries
        set student_name = v_student_name,
            roll_order = v_roll,
            entry_status = v_entry_status,
            is_checked = v_checked,
            unchecked_count = v_unchecked,
            no_correction_count = v_no_corr,
            poor_checking_count = v_poor,
            wrong_answer_count = v_wrong,
            remarks = v_remarks,
            actor_id = p_actor,
            updated_at = now()
        where id = v_existing.id;
        v_updated_students := v_updated_students + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'new_students', v_new_students,
    'new_not_present', v_new_not_present,
    'updated_students', v_updated_students,
    'unchecked_count', v_batch_unchecked,
    'no_correction_count', v_batch_no_corr,
    'poor_checking_count', v_batch_poor,
    'wrong_answer_count', v_batch_wrong,
    'clean_count', v_batch_clean
  );
end $$;

create or replace function public.log_rechecking_progress(p_id uuid, p_progress jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  duty public.rechecking_duties;
  log_row public.rechecking_progress_logs;
  actor uuid := auth.uid();
  v_worked_on date := coalesce(nullif(btrim(coalesce(p_progress->>'worked_on', '')), '')::date, (now() at time zone 'Asia/Karachi')::date);
  v_syllabus_week integer := nullif(btrim(coalesce(p_progress->>'syllabus_week', '')), '')::integer;
  v_total_items integer := nullif(btrim(coalesce(p_progress->>'total_items', '')), '')::integer;
  v_notes text := btrim(coalesce(p_progress->>'notes', p_progress->>'notes_to_teacher', ''));
  v_has_students boolean := p_progress ? 'student_entries';
  v_sync jsonb;
  v_new_students integer := 0;
  v_new_not_present integer := 0;
  v_updated_students integer := 0;
  v_unch integer := 0;
  v_nocorr integer := 0;
  v_poor integer := 0;
  v_wrong integer := 0;
  v_clean integer := 0;
  v_very integer := 0;
  v_slight integer := 0;
  v_inc integer := 0;
  v_items integer := 0;
begin
  select * into duty from public.rechecking_duties where id = p_id for update;
  if not found or (actor <> duty.rechecker_id and not public.rechecking_can_manage(duty.class_id)) then
    raise exception 'Only the assigned rechecker or an authorised manager can log progress';
  end if;
  if duty.status not in ('awaiting_recheck', 'in_progress') then
    raise exception 'This duty is not open for rechecking progress';
  end if;
  if duty.duty_type = 'exam' then
    v_syllabus_week := null;
  elsif v_syllabus_week is not null and v_syllabus_week < 1 then
    raise exception 'Syllabus week must be a positive whole number';
  end if;
  if v_total_items is not null and v_total_items < 0 then
    raise exception 'Total items cannot be negative';
  end if;

  if v_has_students then
    insert into public.rechecking_progress_logs (
      duty_id, review_round, actor_id, worked_on, entry_type,
      syllabus_week, notes
    )
    values (
      p_id, duty.checking_round, actor, v_worked_on, 'progress',
      v_syllabus_week, v_notes
    )
    returning * into log_row;

    v_sync := public.rechecking_sync_student_entries(
      p_id, duty.checking_round, p_progress->'student_entries', v_worked_on, log_row.id, actor
    );
    v_new_students := coalesce((v_sync->>'new_students')::integer, 0);
    v_new_not_present := coalesce((v_sync->>'new_not_present')::integer, 0);
    v_updated_students := coalesce((v_sync->>'updated_students')::integer, 0);
    v_unch := coalesce((v_sync->>'unchecked_count')::integer, 0);
    v_nocorr := coalesce((v_sync->>'no_correction_count')::integer, 0);
    v_poor := coalesce((v_sync->>'poor_checking_count')::integer, 0);
    v_wrong := coalesce((v_sync->>'wrong_answer_count')::integer, 0);
    v_clean := coalesce((v_sync->>'clean_count')::integer, 0);

    if v_new_students = 0 and v_new_not_present = 0 and v_updated_students = 0 and v_notes = '' and v_syllabus_week is null then
      raise exception 'Mark at least one student clean or not present, or add a progress note';
    end if;

    update public.rechecking_progress_logs
    set unchecked_count = v_unch,
        no_correction_count = v_nocorr,
        poor_checking_count = v_poor,
        wrong_answer_count = v_wrong,
        students_checked_count = v_new_students,
        students_not_present_count = v_new_not_present,
        very_poor_count = v_wrong,
        poor_count = v_poor,
        slightly_poor_count = v_nocorr,
        incomplete_or_absent_count = v_unch,
        satisfactory_count = v_clean
    where id = log_row.id
    returning * into log_row;
  else
    v_very := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'very_poor_count', '')), '')::int, 0));
    v_poor := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'poor_count', '')), '')::int, 0));
    v_slight := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'slightly_poor_count', '')), '')::int, 0));
    v_clean := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'satisfactory_count', '')), '')::int, 0));
    v_inc := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'incomplete_or_absent_count', '')), '')::int, 0));
    v_items := v_very + v_poor + v_slight + v_clean + v_inc;
    if v_items = 0 and v_notes = '' and v_syllabus_week is null then
      raise exception 'Enter at least one rechecked item or a progress note';
    end if;

    insert into public.rechecking_progress_logs (
      duty_id, review_round, actor_id, worked_on, entry_type,
      very_poor_count, poor_count, slightly_poor_count, satisfactory_count, incomplete_or_absent_count,
      unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count, students_checked_count,
      syllabus_week, notes
    )
    values (
      p_id, duty.checking_round, actor, v_worked_on, 'progress',
      v_very, v_poor, v_slight, v_clean, v_inc,
      v_inc, v_slight, v_poor, v_very, v_items,
      v_syllabus_week, v_notes
    )
    returning * into log_row;
  end if;

  update public.rechecking_duties
  set status = 'in_progress',
      total_items = case when duty.duty_type = 'routine' and v_total_items is not null then v_total_items else total_items end,
      updated_by = actor,
      updated_at = now(),
      revision = revision + 1
  where id = p_id
  returning * into duty;

  return jsonb_build_object(
    'log_id', log_row.id,
    'status', duty.status,
    'revision', duty.revision,
    'items_checked', log_row.items_checked,
    'students_checked', log_row.students_checked_count,
    'students_not_present', log_row.students_not_present_count
  );
end $$;

create or replace function public.submit_rechecking_review(p_id uuid, p_review jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  duty public.rechecking_duties;
  actor uuid := auth.uid();
  outcome text := p_review->>'outcome';
  review public.rechecking_reviews;
  log_row public.rechecking_progress_logs;
  v_reviewed_on date := coalesce(nullif(btrim(coalesce(p_review->>'reviewed_on', p_review->>'worked_on', '')), '')::date, (now() at time zone 'Asia/Karachi')::date);
  v_syllabus_week integer := nullif(btrim(coalesce(p_review->>'syllabus_week', '')), '')::integer;
  v_total_items integer := nullif(btrim(coalesce(p_review->>'total_items', '')), '')::integer;
  v_notes text := btrim(coalesce(p_review->>'notes_to_teacher', p_review->>'notes', ''));
  v_has_students boolean := p_review ? 'student_entries';
  v_sync jsonb;
  v_new_students integer := 0;
  v_new_not_present integer := 0;
  v_unch integer := 0;
  v_nocorr integer := 0;
  v_poor integer := 0;
  v_wrong integer := 0;
  v_clean integer := 0;
  v_very integer := 0;
  v_slight integer := 0;
  v_inc integer := 0;
  t_unchecked integer := 0;
  t_no_correction integer := 0;
  t_poor_checking integer := 0;
  t_wrong_answer integer := 0;
  t_students_checked integer := 0;
  t_students_not_present integer := 0;
  t_very integer := 0;
  t_poor integer := 0;
  t_slight integer := 0;
  t_sat integer := 0;
  t_inc integer := 0;
  t_syllabus_week integer;
  t_notes text;
  v_has_student_rows boolean := false;
begin
  select * into duty from public.rechecking_duties where id = p_id for update;
  if not found or (actor <> duty.rechecker_id and not public.rechecking_can_manage(duty.class_id)) then
    raise exception 'Only the assigned rechecker or an authorised manager can submit this review';
  end if;
  if duty.status not in ('awaiting_recheck', 'in_progress') or outcome not in ('completed', 'returned') then
    raise exception 'This bundle is not ready for rechecking';
  end if;
  if duty.duty_type = 'exam' then
    v_syllabus_week := null;
  elsif v_syllabus_week is not null and v_syllabus_week < 1 then
    raise exception 'Enter the syllabus week covered by this routine recheck';
  end if;
  if v_total_items is not null and v_total_items < 0 then
    raise exception 'Total items cannot be negative';
  end if;

  if v_has_students then
    insert into public.rechecking_progress_logs (
      duty_id, review_round, actor_id, worked_on, entry_type,
      syllabus_week, notes
    )
    values (
      p_id, duty.checking_round, actor, v_reviewed_on, outcome,
      v_syllabus_week, v_notes
    )
    returning * into log_row;

    v_sync := public.rechecking_sync_student_entries(
      p_id, duty.checking_round, p_review->'student_entries', v_reviewed_on, log_row.id, actor
    );
    v_new_students := coalesce((v_sync->>'new_students')::integer, 0);
    v_new_not_present := coalesce((v_sync->>'new_not_present')::integer, 0);
    v_unch := coalesce((v_sync->>'unchecked_count')::integer, 0);
    v_nocorr := coalesce((v_sync->>'no_correction_count')::integer, 0);
    v_poor := coalesce((v_sync->>'poor_checking_count')::integer, 0);
    v_wrong := coalesce((v_sync->>'wrong_answer_count')::integer, 0);
    v_clean := coalesce((v_sync->>'clean_count')::integer, 0);

    update public.rechecking_progress_logs
    set unchecked_count = v_unch,
        no_correction_count = v_nocorr,
        poor_checking_count = v_poor,
        wrong_answer_count = v_wrong,
        students_checked_count = v_new_students,
        students_not_present_count = v_new_not_present,
        very_poor_count = v_wrong,
        poor_count = v_poor,
        slightly_poor_count = v_nocorr,
        incomplete_or_absent_count = v_unch,
        satisfactory_count = v_clean
    where id = log_row.id;

    select exists(
      select 1 from public.rechecking_student_entries
      where duty_id = p_id
        and review_round = duty.checking_round
        and entry_status in ('checked', 'not_present')
    ) into v_has_student_rows;

    if not v_has_student_rows then
      raise exception 'Mark at least one student clean or not present before finishing this recheck';
    end if;
  else
    v_very := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'very_poor_count', '')), '')::int, 0));
    v_poor := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'poor_count', '')), '')::int, 0));
    v_slight := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'slightly_poor_count', '')), '')::int, 0));
    v_clean := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'satisfactory_count', '')), '')::int, 0));
    v_inc := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'incomplete_or_absent_count', '')), '')::int, 0));

    insert into public.rechecking_progress_logs (
      duty_id, review_round, actor_id, worked_on, entry_type,
      very_poor_count, poor_count, slightly_poor_count, satisfactory_count, incomplete_or_absent_count,
      unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count,
      students_checked_count, syllabus_week, notes
    )
    values (
      p_id, duty.checking_round, actor, v_reviewed_on, outcome,
      v_very, v_poor, v_slight, v_clean, v_inc,
      v_inc, v_slight, v_poor, v_very,
      v_very + v_poor + v_slight + v_clean + v_inc,
      v_syllabus_week, v_notes
    );
  end if;

  select exists(
    select 1 from public.rechecking_student_entries
    where duty_id = p_id
      and review_round = duty.checking_round
      and entry_status in ('checked', 'not_present')
  ) into v_has_student_rows;

  if v_has_student_rows then
    select
      coalesce(sum(unchecked_count) filter (where entry_status = 'checked'), 0)::integer,
      coalesce(sum(no_correction_count) filter (where entry_status = 'checked'), 0)::integer,
      coalesce(sum(poor_checking_count) filter (where entry_status = 'checked'), 0)::integer,
      coalesce(sum(wrong_answer_count) filter (where entry_status = 'checked'), 0)::integer,
      count(*) filter (where entry_status = 'checked')::integer,
      count(*) filter (where entry_status = 'not_present')::integer,
      count(*) filter (
        where entry_status = 'checked'
          and unchecked_count = 0 and no_correction_count = 0 and poor_checking_count = 0 and wrong_answer_count = 0
      )::integer
    into t_unchecked, t_no_correction, t_poor_checking, t_wrong_answer, t_students_checked, t_students_not_present, t_sat
    from public.rechecking_student_entries
    where duty_id = p_id
      and review_round = duty.checking_round;

    t_very := t_wrong_answer;
    t_poor := t_poor_checking;
    t_slight := t_no_correction;
    t_inc := t_unchecked;
  else
    select
      coalesce(sum(very_poor_count), 0)::integer,
      coalesce(sum(poor_count), 0)::integer,
      coalesce(sum(slightly_poor_count), 0)::integer,
      coalesce(sum(satisfactory_count), 0)::integer,
      coalesce(sum(incomplete_or_absent_count), 0)::integer,
      coalesce(sum(unchecked_count), 0)::integer,
      coalesce(sum(no_correction_count), 0)::integer,
      coalesce(sum(poor_checking_count), 0)::integer,
      coalesce(sum(wrong_answer_count), 0)::integer,
      coalesce(sum(students_checked_count), 0)::integer,
      coalesce(sum(students_not_present_count), 0)::integer
    into t_very, t_poor, t_slight, t_sat, t_inc,
         t_unchecked, t_no_correction, t_poor_checking, t_wrong_answer, t_students_checked, t_students_not_present
    from public.rechecking_progress_logs
    where duty_id = p_id
      and review_round = duty.checking_round;
  end if;

  if duty.duty_type = 'routine' then
    select coalesce(
      v_syllabus_week,
      (
        select syllabus_week
        from public.rechecking_progress_logs
        where duty_id = p_id
          and review_round = duty.checking_round
          and syllabus_week is not null
        order by created_at desc
        limit 1
      )
    ) into t_syllabus_week;
    if t_syllabus_week is null or t_syllabus_week < 1 then
      raise exception 'Enter the syllabus week covered by this routine recheck';
    end if;
  else
    t_syllabus_week := null;
  end if;

  if v_notes <> '' then
    t_notes := v_notes;
  else
    select coalesce(
      (
        select notes
        from public.rechecking_progress_logs
        where duty_id = p_id
          and review_round = duty.checking_round
          and btrim(notes) <> ''
        order by created_at desc
        limit 1
      ),
      ''
    ) into t_notes;
  end if;

  insert into public.rechecking_reviews (
    duty_id, review_round, reviewer_id, reviewed_on,
    very_poor_count, poor_count, slightly_poor_count, satisfactory_count, incomplete_or_absent_count,
    unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count,
    students_checked_count, students_not_present_count,
    syllabus_week, notes_to_teacher, outcome
  )
  values (
    p_id, duty.checking_round, actor, v_reviewed_on,
    t_very, t_poor, t_slight, t_sat, t_inc,
    t_unchecked, t_no_correction, t_poor_checking, t_wrong_answer,
    t_students_checked, t_students_not_present,
    t_syllabus_week, t_notes, outcome
  )
  returning * into review;

  update public.rechecking_duties
  set status = case
        when outcome = 'returned' and duty.duty_type = 'exam' then 'returned'
        when outcome = 'returned' then 'awaiting_recheck'
        else 'completed'
      end,
      total_items = case when duty.duty_type = 'routine' and v_total_items is not null then v_total_items else total_items end,
      returned_at = case when outcome = 'returned' then now() else returned_at end,
      return_reason = case when outcome = 'returned' then t_notes else return_reason end,
      completed_at = case when outcome = 'completed' then now() else completed_at end,
      checking_round = case when outcome = 'returned' then checking_round + 1 else checking_round end,
      updated_by = actor,
      updated_at = now(),
      revision = revision + 1
  where id = p_id
  returning * into duty;

  perform public.rechecking_notify(
    duty.checker_id,
    format(
      E'Rechecking %s\nClass: %s\nSubject: %s\nStudents rechecked: %s%s\nUnchecked: %s · No correction: %s · Poor checking: %s · Wrong answer: %s\n%s',
      case when outcome = 'returned' then 'returned for correction' else 'completed' end,
      (select name from public.classes where id = duty.class_id),
      duty.subject,
      review.students_checked_count,
      case when review.students_not_present_count > 0 then format(' · Not present: %s', review.students_not_present_count) else '' end,
      review.unchecked_count,
      review.no_correction_count,
      review.poor_checking_count,
      review.wrong_answer_count,
      case when outcome = 'returned' then 'Please correct the issues noted in Rechecking.' else 'Open Rechecking to view notes.' end
    ),
    duty.class_id
  );

  return jsonb_build_object('status', duty.status, 'revision', duty.revision);
end $$;

revoke all on function
  public.rechecking_sync_student_entries(uuid, integer, jsonb, date, uuid, uuid),
  public.log_rechecking_progress(uuid, jsonb),
  public.submit_rechecking_review(uuid, jsonb)
from public, anon;

grant execute on function
  public.log_rechecking_progress(uuid, jsonb),
  public.submit_rechecking_review(uuid, jsonb)
to authenticated;
