-- Upgrade rechecking module to per-student Work Books Rechecking Report metrics
-- (Unchecked, No correction, Poor checking, Wrong answer by teacher, Remarks),
-- expose class student rosters via rechecking_catalogue(), and reopen trivial
-- aggregate-only submissions so recheckers fill them again using the new form.

create table if not exists public.rechecking_student_entries (
  id uuid primary key default gen_random_uuid(),
  duty_id uuid not null references public.rechecking_duties(id) on delete cascade,
  review_round integer not null check (review_round >= 1),
  student_id text references public.students(studentid) on delete set null,
  student_key text not null,
  student_name text not null,
  roll_order integer not null default 0,
  is_checked boolean not null default true,
  unchecked_count integer not null default 0 check (unchecked_count >= 0),
  no_correction_count integer not null default 0 check (no_correction_count >= 0),
  poor_checking_count integer not null default 0 check (poor_checking_count >= 0),
  wrong_answer_count integer not null default 0 check (wrong_answer_count >= 0),
  remarks text not null default '',
  worked_on date not null default ((now() at time zone 'Asia/Karachi')::date),
  progress_log_id uuid references public.rechecking_progress_logs(id) on delete set null,
  actor_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (duty_id, review_round, student_key)
);

create index if not exists rechecking_student_entries_duty_round
  on public.rechecking_student_entries(duty_id, review_round, roll_order, student_name);
create index if not exists rechecking_student_entries_log
  on public.rechecking_student_entries(progress_log_id);

alter table public.rechecking_student_entries enable row level security;
revoke all on public.rechecking_student_entries from public, anon, authenticated;
grant select on public.rechecking_student_entries to authenticated;

drop policy if exists rechecking_student_entries_read on public.rechecking_student_entries;
create policy rechecking_student_entries_read
  on public.rechecking_student_entries
  for select
  to authenticated
  using (
    exists (
      select 1 from public.rechecking_duties d
      where d.id = duty_id
        and public.rechecking_can_read(d.class_id, d.checker_id, d.rechecker_id)
    )
  );

alter table public.rechecking_progress_logs
  add column if not exists unchecked_count integer not null default 0 check (unchecked_count >= 0),
  add column if not exists no_correction_count integer not null default 0 check (no_correction_count >= 0),
  add column if not exists poor_checking_count integer not null default 0 check (poor_checking_count >= 0),
  add column if not exists wrong_answer_count integer not null default 0 check (wrong_answer_count >= 0),
  add column if not exists students_checked_count integer not null default 0 check (students_checked_count >= 0);

alter table public.rechecking_reviews
  add column if not exists unchecked_count integer not null default 0 check (unchecked_count >= 0),
  add column if not exists no_correction_count integer not null default 0 check (no_correction_count >= 0),
  add column if not exists poor_checking_count integer not null default 0 check (poor_checking_count >= 0),
  add column if not exists wrong_answer_count integer not null default 0 check (wrong_answer_count >= 0),
  add column if not exists students_checked_count integer not null default 0 check (students_checked_count >= 0);

-- Include active students for classes in the caller's rechecking scope.
create or replace function public.rechecking_catalogue()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with scope as (
    select c.id, c.name
    from public.classes c
    where public.rechecking_can_manage(c.id)
      or exists (
        select 1 from public.rechecking_duties d
        where d.class_id = c.id and auth.uid() in (d.checker_id, d.rechecker_id)
      )
  ),
  lessons as (
    select l.class_id::bigint as class_id, s.name as subject, array_agg(distinct l.teacher_id) as teacher_ids
    from public.school_timetable st
    cross join lateral public.timetable_lessons(st.published) l
    join public.subjects s on s.id::text = l.detail->>'subject'
    join scope c on c.id = l.class_id::bigint
    group by l.class_id, s.name
  )
  select jsonb_build_object(
    'classes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by id) from scope), '[]'),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', coalesce(name, 'Staff member'), 'role', role) order by name)
      from public.profiles
      where lower(role) in ('teacher', 'admin', 'superadmin') and is_active is not false
    ), '[]'),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object('class_id', cs.class_id, 'name', s.name) order by s.name)
      from public.class_subjects cs
      join public.subjects s on s.id = cs.subject_id
      join scope c on c.id = cs.class_id
    ), '[]'),
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('class_id', class_id, 'subject', subject, 'teacher_ids', teacher_ids)) from lessons), '[]'),
    'batches', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'start', b.exam_start_date, 'end', b.exam_end_date) order by b.created_at desc) from public.datesheet_batches b), '[]'),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'class_id', t.class_id, 'subject', t.subject, 'test_name', t.test_name, 'date', t.date) order by t.date desc)
      from public.tests t
      join scope c on c.id = t.class_id
    ), '[]'),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.studentid, 'name', s.name, 'class_id', s.class_id) order by s.class_id, s.name, s.studentid)
      from public.students s
      join scope c on c.id = s.class_id
      where lower(coalesce(s.status, 'active')) = 'active'
    ), '[]')
  )
$$;

-- Helper used internally by log_rechecking_progress & submit_rechecking_review to sync per-student rows.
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
  v_checked boolean;
  v_unchecked integer;
  v_no_corr integer;
  v_poor integer;
  v_wrong integer;
  v_remarks text;
  v_existing public.rechecking_student_entries;
  v_new_students integer := 0;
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
    v_checked := coalesce((item->>'is_checked')::boolean, false)
      or v_unchecked > 0 or v_no_corr > 0 or v_poor > 0 or v_wrong > 0 or v_remarks <> '';

    select * into v_existing
    from public.rechecking_student_entries
    where duty_id = p_duty_id
      and review_round = p_review_round
      and student_key = v_student_key
    for update;

    if not v_checked then
      if found then
        delete from public.rechecking_student_entries where id = v_existing.id;
        v_updated_students := v_updated_students + 1;
      end if;
      continue;
    end if;

    if not found then
      insert into public.rechecking_student_entries (
        duty_id, review_round, student_id, student_key, student_name, roll_order,
        is_checked, unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count,
        remarks, worked_on, progress_log_id, actor_id
      )
      values (
        p_duty_id, p_review_round, v_student_id, v_student_key, v_student_name, v_roll,
        true, v_unchecked, v_no_corr, v_poor, v_wrong,
        v_remarks, p_worked_on, p_log_id, p_actor
      );
      v_new_students := v_new_students + 1;
      v_batch_unchecked := v_batch_unchecked + v_unchecked;
      v_batch_no_corr := v_batch_no_corr + v_no_corr;
      v_batch_poor := v_batch_poor + v_poor;
      v_batch_wrong := v_batch_wrong + v_wrong;
      if v_unchecked = 0 and v_no_corr = 0 and v_poor = 0 and v_wrong = 0 then
        v_batch_clean := v_batch_clean + 1;
      end if;
    else
      if v_existing.unchecked_count is distinct from v_unchecked
          or v_existing.no_correction_count is distinct from v_no_corr
          or v_existing.poor_checking_count is distinct from v_poor
          or v_existing.wrong_answer_count is distinct from v_wrong
          or v_existing.remarks is distinct from v_remarks
          or v_existing.student_name is distinct from v_student_name
          or v_existing.roll_order is distinct from v_roll then
        update public.rechecking_student_entries
        set student_name = v_student_name,
            roll_order = v_roll,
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
    v_updated_students := coalesce((v_sync->>'updated_students')::integer, 0);
    v_unch := coalesce((v_sync->>'unchecked_count')::integer, 0);
    v_nocorr := coalesce((v_sync->>'no_correction_count')::integer, 0);
    v_poor := coalesce((v_sync->>'poor_checking_count')::integer, 0);
    v_wrong := coalesce((v_sync->>'wrong_answer_count')::integer, 0);
    v_clean := coalesce((v_sync->>'clean_count')::integer, 0);

    if v_new_students = 0 and v_updated_students = 0 and v_notes = '' and v_syllabus_week is null then
      raise exception 'Check at least one student or add a progress note';
    end if;

    update public.rechecking_progress_logs
    set unchecked_count = v_unch,
        no_correction_count = v_nocorr,
        poor_checking_count = v_poor,
        wrong_answer_count = v_wrong,
        students_checked_count = v_new_students,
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
    'students_checked', log_row.students_checked_count
  );
end $$;

create or replace function public.delete_rechecking_progress_log(p_log_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  log_row public.rechecking_progress_logs;
  duty public.rechecking_duties;
  actor uuid := auth.uid();
  has_remaining boolean;
begin
  select * into log_row from public.rechecking_progress_logs where id = p_log_id for update;
  if not found then
    raise exception 'Progress entry not found';
  end if;
  select * into duty from public.rechecking_duties where id = log_row.duty_id for update;
  if not found then
    raise exception 'Rechecking duty not found';
  end if;
  if actor <> log_row.actor_id and actor <> duty.rechecker_id and not public.rechecking_can_manage(duty.class_id) then
    raise exception 'You are not permitted to remove this progress entry';
  end if;
  if log_row.entry_type <> 'progress' or duty.status not in ('awaiting_recheck', 'in_progress') or log_row.review_round <> duty.checking_round then
    raise exception 'Only partial progress entries from an active round can be removed';
  end if;

  delete from public.rechecking_student_entries where progress_log_id = p_log_id;
  delete from public.rechecking_progress_logs where id = p_log_id;

  select exists (
    select 1 from public.rechecking_progress_logs
    where duty_id = duty.id
      and review_round = duty.checking_round
      and entry_type = 'progress'
  ) or exists (
    select 1 from public.rechecking_student_entries
    where duty_id = duty.id
      and review_round = duty.checking_round
  ) into has_remaining;

  update public.rechecking_duties
  set status = case when has_remaining then 'in_progress' else 'awaiting_recheck' end,
      updated_by = actor,
      updated_at = now(),
      revision = revision + 1
  where id = duty.id
  returning * into duty;

  return jsonb_build_object('status', duty.status, 'revision', duty.revision);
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
        very_poor_count = v_wrong,
        poor_count = v_poor,
        slightly_poor_count = v_nocorr,
        incomplete_or_absent_count = v_unch,
        satisfactory_count = v_clean
    where id = log_row.id;

    select exists(
      select 1 from public.rechecking_student_entries
      where duty_id = p_id and review_round = duty.checking_round and is_checked = true
    ) into v_has_student_rows;

    if not v_has_student_rows then
      raise exception 'Check at least one student before finishing this recheck';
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

  -- Check if student entries exist for this round (either synced just now or in prior partial saves)
  select exists(
    select 1 from public.rechecking_student_entries
    where duty_id = p_id and review_round = duty.checking_round and is_checked = true
  ) into v_has_student_rows;

  if v_has_student_rows then
    select
      coalesce(sum(unchecked_count), 0)::integer,
      coalesce(sum(no_correction_count), 0)::integer,
      coalesce(sum(poor_checking_count), 0)::integer,
      coalesce(sum(wrong_answer_count), 0)::integer,
      count(*)::integer,
      count(*) filter (
        where unchecked_count = 0 and no_correction_count = 0 and poor_checking_count = 0 and wrong_answer_count = 0
      )::integer
    into t_unchecked, t_no_correction, t_poor_checking, t_wrong_answer, t_students_checked, t_sat
    from public.rechecking_student_entries
    where duty_id = p_id
      and review_round = duty.checking_round
      and is_checked = true;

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
      coalesce(sum(students_checked_count), 0)::integer
    into t_very, t_poor, t_slight, t_sat, t_inc,
         t_unchecked, t_no_correction, t_poor_checking, t_wrong_answer, t_students_checked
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
    unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count, students_checked_count,
    syllabus_week, notes_to_teacher, outcome
  )
  values (
    p_id, duty.checking_round, actor, v_reviewed_on,
    t_very, t_poor, t_slight, t_sat, t_inc,
    t_unchecked, t_no_correction, t_poor_checking, t_wrong_answer, t_students_checked,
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
      E'Rechecking %s\nClass: %s\nSubject: %s\nStudents checked: %s\nUnchecked: %s · No correction: %s · Poor checking: %s · Wrong answer: %s\n%s',
      case when outcome = 'returned' then 'returned for correction' else 'completed' end,
      (select name from public.classes where id = duty.class_id),
      duty.subject,
      review.students_checked_count,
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
  public.rechecking_catalogue(),
  public.rechecking_sync_student_entries(uuid, integer, jsonb, date, uuid, uuid),
  public.log_rechecking_progress(uuid, jsonb),
  public.delete_rechecking_progress_log(uuid),
  public.submit_rechecking_review(uuid, jsonb)
from public, anon;

grant execute on function
  public.rechecking_catalogue(),
  public.log_rechecking_progress(uuid, jsonb),
  public.delete_rechecking_progress_log(uuid),
  public.submit_rechecking_review(uuid, jsonb)
to authenticated;

-- Reopen any existing trivial (aggregate-only, zero per-student entries) completed or
-- in-progress rechecking duties and notify their recheckers to fill in the new form.
do $$
declare
  d record;
  v_prev_note text;
begin
  for d in
    select
      rd.id,
      rd.class_id,
      c.name as class_name,
      rd.subject,
      rd.title,
      rd.rechecker_id,
      rd.status
    from public.rechecking_duties rd
    join public.classes c on c.id = rd.class_id
    where rd.status <> 'cancelled'
      and not exists (
        select 1 from public.rechecking_student_entries e where e.duty_id = rd.id
      )
      and (
        rd.status in ('completed', 'in_progress')
        or exists (select 1 from public.rechecking_reviews r where r.duty_id = rd.id)
        or exists (select 1 from public.rechecking_progress_logs l where l.duty_id = rd.id)
      )
  loop
    select coalesce(
      (
        select nullif(btrim(notes_to_teacher), '')
        from public.rechecking_reviews
        where duty_id = d.id and btrim(notes_to_teacher) <> ''
        order by created_at desc
        limit 1
      ),
      (
        select nullif(btrim(notes), '')
        from public.rechecking_progress_logs
        where duty_id = d.id and btrim(notes) <> ''
        order by created_at desc
        limit 1
      ),
      ''
    ) into v_prev_note;

    delete from public.rechecking_reviews where duty_id = d.id;
    delete from public.rechecking_progress_logs where duty_id = d.id;

    update public.rechecking_duties
    set status = 'awaiting_recheck',
        completed_at = null,
        updated_at = now(),
        revision = revision + 1
    where id = d.id;

    perform public.rechecking_notify(
      d.rechecker_id,
      format(
        E'*RECHECKING FORM UPDATED — PLEASE RE-SUBMIT*\n\nClass: %s\nSubject: %s\nTask: %s\nThe rechecking module now uses the per-student Work Books Rechecking Report (Unchecked, No correction, Poor checking, Wrong answer by teacher). Please open Rechecking and fill in this report again.%s',
        d.class_name,
        d.subject,
        d.title,
        case when v_prev_note <> '' then E'\nPrevious note: ' || v_prev_note else '' end
      ),
      d.class_id
    );
  end loop;
end $$;
