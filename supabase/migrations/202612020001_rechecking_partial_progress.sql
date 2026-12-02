-- Partial rechecking progress tracking and daily work log.

do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.rechecking_duties'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.rechecking_duties drop constraint %I', v_constraint);
  end loop;
end $$;

alter table public.rechecking_duties
  add constraint rechecking_duties_status_check
  check (status in ('checking', 'awaiting_recheck', 'in_progress', 'returned', 'completed', 'cancelled'));

create table if not exists public.rechecking_progress_logs (
  id uuid primary key default gen_random_uuid(),
  duty_id uuid not null references public.rechecking_duties(id) on delete cascade,
  review_round integer not null check (review_round >= 1),
  actor_id uuid not null references public.profiles(id),
  worked_on date not null default ((now() at time zone 'Asia/Karachi')::date),
  entry_type text not null check (entry_type in ('progress', 'completed', 'returned')),
  very_poor_count integer not null default 0 check (very_poor_count >= 0),
  poor_count integer not null default 0 check (poor_count >= 0),
  slightly_poor_count integer not null default 0 check (slightly_poor_count >= 0),
  satisfactory_count integer not null default 0 check (satisfactory_count >= 0),
  incomplete_or_absent_count integer not null default 0 check (incomplete_or_absent_count >= 0),
  items_checked integer generated always as (
    very_poor_count + poor_count + slightly_poor_count + satisfactory_count + incomplete_or_absent_count
  ) stored,
  syllabus_week integer check (syllabus_week is null or syllabus_week > 0),
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists rechecking_progress_logs_duty_round
  on public.rechecking_progress_logs(duty_id, review_round, created_at desc);
create index if not exists rechecking_progress_logs_worked_on
  on public.rechecking_progress_logs(worked_on desc, created_at desc);
create index if not exists rechecking_progress_logs_actor_day
  on public.rechecking_progress_logs(actor_id, worked_on desc);

-- Backfill existing historical reviews into daily work logs once.
insert into public.rechecking_progress_logs (
  duty_id, review_round, actor_id, worked_on, entry_type,
  very_poor_count, poor_count, slightly_poor_count, satisfactory_count, incomplete_or_absent_count,
  syllabus_week, notes, created_at
)
select
  r.duty_id, r.review_round, r.reviewer_id, r.reviewed_on, r.outcome,
  r.very_poor_count, r.poor_count, r.slightly_poor_count, r.satisfactory_count, r.incomplete_or_absent_count,
  r.syllabus_week, r.notes_to_teacher, r.created_at
from public.rechecking_reviews r
where not exists (
  select 1 from public.rechecking_progress_logs l
  where l.duty_id = r.duty_id
    and l.review_round = r.review_round
    and l.entry_type = r.outcome
);

alter table public.rechecking_progress_logs enable row level security;
revoke all on public.rechecking_progress_logs from public, anon, authenticated;
grant select on public.rechecking_progress_logs to authenticated;

drop policy if exists rechecking_progress_logs_read on public.rechecking_progress_logs;
create policy rechecking_progress_logs_read
  on public.rechecking_progress_logs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.rechecking_duties d
      where d.id = duty_id
        and public.rechecking_can_read(d.class_id, d.checker_id, d.rechecker_id)
    )
  );

create or replace function public.log_rechecking_progress(p_id uuid, p_progress jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  duty public.rechecking_duties;
  log_row public.rechecking_progress_logs;
  actor uuid := auth.uid();
  v_worked_on date := coalesce(nullif(btrim(coalesce(p_progress->>'worked_on', '')), '')::date, (now() at time zone 'Asia/Karachi')::date);
  v_very integer := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'very_poor_count', '')), '')::int, 0));
  v_poor integer := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'poor_count', '')), '')::int, 0));
  v_slight integer := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'slightly_poor_count', '')), '')::int, 0));
  v_sat integer := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'satisfactory_count', '')), '')::int, 0));
  v_inc integer := greatest(0, coalesce(nullif(btrim(coalesce(p_progress->>'incomplete_or_absent_count', '')), '')::int, 0));
  v_items integer;
  v_syllabus_week integer := nullif(btrim(coalesce(p_progress->>'syllabus_week', '')), '')::integer;
  v_total_items integer := nullif(btrim(coalesce(p_progress->>'total_items', '')), '')::integer;
  v_notes text := btrim(coalesce(p_progress->>'notes', p_progress->>'notes_to_teacher', ''));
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
  v_items := v_very + v_poor + v_slight + v_sat + v_inc;
  if v_items = 0 and v_notes = '' and v_syllabus_week is null then
    raise exception 'Enter at least one rechecked item or a progress note';
  end if;

  insert into public.rechecking_progress_logs (
    duty_id, review_round, actor_id, worked_on, entry_type,
    very_poor_count, poor_count, slightly_poor_count, satisfactory_count, incomplete_or_absent_count,
    syllabus_week, notes
  )
  values (
    p_id, duty.checking_round, actor, v_worked_on, 'progress',
    v_very, v_poor, v_slight, v_sat, v_inc,
    v_syllabus_week, v_notes
  )
  returning * into log_row;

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
    'items_checked', log_row.items_checked
  );
end $$;

create or replace function public.delete_rechecking_progress_log(p_log_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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

  delete from public.rechecking_progress_logs where id = p_log_id;

  select exists (
    select 1 from public.rechecking_progress_logs
    where duty_id = duty.id
      and review_round = duty.checking_round
      and entry_type = 'progress'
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
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  duty public.rechecking_duties;
  actor uuid := auth.uid();
  outcome text := p_review->>'outcome';
  review public.rechecking_reviews;
  v_reviewed_on date := coalesce(nullif(btrim(coalesce(p_review->>'reviewed_on', p_review->>'worked_on', '')), '')::date, (now() at time zone 'Asia/Karachi')::date);
  v_very integer := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'very_poor_count', '')), '')::int, 0));
  v_poor integer := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'poor_count', '')), '')::int, 0));
  v_slight integer := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'slightly_poor_count', '')), '')::int, 0));
  v_sat integer := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'satisfactory_count', '')), '')::int, 0));
  v_inc integer := greatest(0, coalesce(nullif(btrim(coalesce(p_review->>'incomplete_or_absent_count', '')), '')::int, 0));
  v_syllabus_week integer := nullif(btrim(coalesce(p_review->>'syllabus_week', '')), '')::integer;
  v_total_items integer := nullif(btrim(coalesce(p_review->>'total_items', '')), '')::integer;
  v_notes text := btrim(coalesce(p_review->>'notes_to_teacher', p_review->>'notes', ''));
  t_very integer;
  t_poor integer;
  t_slight integer;
  t_sat integer;
  t_inc integer;
  t_syllabus_week integer;
  t_notes text;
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

  insert into public.rechecking_progress_logs (
    duty_id, review_round, actor_id, worked_on, entry_type,
    very_poor_count, poor_count, slightly_poor_count, satisfactory_count, incomplete_or_absent_count,
    syllabus_week, notes
  )
  values (
    p_id, duty.checking_round, actor, v_reviewed_on, outcome,
    v_very, v_poor, v_slight, v_sat, v_inc,
    v_syllabus_week, v_notes
  );

  select
    coalesce(sum(very_poor_count), 0)::integer,
    coalesce(sum(poor_count), 0)::integer,
    coalesce(sum(slightly_poor_count), 0)::integer,
    coalesce(sum(satisfactory_count), 0)::integer,
    coalesce(sum(incomplete_or_absent_count), 0)::integer
  into t_very, t_poor, t_slight, t_sat, t_inc
  from public.rechecking_progress_logs
  where duty_id = p_id
    and review_round = duty.checking_round;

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
    syllabus_week, notes_to_teacher, outcome
  )
  values (
    p_id, duty.checking_round, actor, v_reviewed_on,
    t_very, t_poor, t_slight, t_sat, t_inc,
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
      'Rechecking %s\nClass: %s\nSubject: %s\nVery poor: %s · Poor: %s · Slightly poor: %s · Incomplete/absent: %s\n%s',
      case when outcome = 'returned' then 'returned for correction' else 'completed' end,
      (select name from public.classes where id = duty.class_id),
      duty.subject,
      review.very_poor_count,
      review.poor_count,
      review.slightly_poor_count,
      review.incomplete_or_absent_count,
      case when outcome = 'returned' then 'Please correct the issues noted in Rechecking.' else 'Open Rechecking to view notes.' end
    ),
    duty.class_id
  );

  return jsonb_build_object('status', duty.status, 'revision', duty.revision);
end $$;

create or replace function public.save_rechecking_duty(p_duty jsonb, p_id uuid default null, p_revision integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  duty public.rechecking_duties;
  old_duty public.rechecking_duties;
  duty_class bigint := (p_duty->>'class_id')::bigint;
  v_duty_type text := p_duty->>'duty_type';
  checker uuid := nullif(p_duty->>'checker_id', '')::uuid;
  rechecker uuid := nullif(p_duty->>'rechecker_id', '')::uuid;
  duty_subject text := btrim(p_duty->>'subject');
  duty_title text := btrim(p_duty->>'title');
  v_materials text[];
begin
  if not public.rechecking_can_manage(duty_class) then
    raise exception 'Only an administrator or rechecking incharge can assign duties';
  end if;
  if v_duty_type not in ('exam', 'routine') or coalesce(duty_subject, '') = '' or coalesce(duty_title, '') = ''
      or not public.rechecking_staff_valid(checker)
      or not public.rechecking_staff_valid(rechecker) or checker = rechecker then
    raise exception 'Enter valid duty details and two different active staff members';
  end if;
  select coalesce(array_agg(btrim(value)), '{}') into v_materials
  from jsonb_array_elements_text(coalesce(p_duty->'materials', '[]')) value
  where btrim(value) in ('book', 'notebook', 'workbook');
  if v_duty_type = 'exam' and (p_duty->>'test_id' is null or not exists(
    select 1 from public.tests t where t.id = (p_duty->>'test_id')::bigint and t.class_id = duty_class and t.subject = duty_subject
  )) then
    raise exception 'Choose a valid datesheet paper';
  end if;
  if v_duty_type = 'routine' and cardinality(v_materials) = 0 then
    raise exception 'Select at least one item to recheck';
  end if;

  if p_id is not null then
    select * into old_duty from public.rechecking_duties where id = p_id for update;
    if not found or old_duty.revision is distinct from p_revision then
      raise exception 'This duty changed. Refresh before editing.';
    end if;
    if old_duty.status not in ('checking', 'returned', 'awaiting_recheck', 'in_progress') then
      raise exception 'Completed or cancelled duties cannot be edited';
    end if;
    if old_duty.class_id is distinct from duty_class or old_duty.duty_type is distinct from v_duty_type
        or old_duty.test_id is distinct from nullif(p_duty->>'test_id', '')::bigint
        or old_duty.subject is distinct from duty_subject then
      raise exception 'A duty cannot be moved to another class, subject or paper';
    end if;
    if old_duty.checker_id is distinct from checker and (
      old_duty.handed_over_at is not null
      or exists(select 1 from public.rechecking_reviews where duty_id = p_id)
      or exists(select 1 from public.rechecking_progress_logs where duty_id = p_id)
    ) then
      raise exception 'The checker cannot be changed after handover or review; remove this duty and create a new one';
    end if;
    update public.rechecking_duties
    set title = duty_title,
        materials = v_materials,
        checker_id = checker,
        rechecker_id = rechecker,
        checking_deadline = case when v_duty_type = 'routine' then null else nullif(p_duty->>'checking_deadline', '')::date end,
        rechecking_deadline = nullif(p_duty->>'rechecking_deadline', '')::date,
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = p_id
    returning * into duty;
  else
    insert into public.rechecking_duties (
      duty_type, batch_id, test_id, class_id, subject, title, materials,
      checker_id, rechecker_id, checking_deadline, rechecking_deadline, status, created_by, updated_by
    )
    values (
      v_duty_type, nullif(p_duty->>'batch_id', '')::bigint, nullif(p_duty->>'test_id', '')::bigint,
      duty_class, duty_subject, duty_title, v_materials,
      checker, rechecker,
      case when v_duty_type = 'routine' then null else nullif(p_duty->>'checking_deadline', '')::date end,
      nullif(p_duty->>'rechecking_deadline', '')::date,
      case when v_duty_type = 'routine' then 'awaiting_recheck' else 'checking' end,
      actor, actor
    )
    returning * into duty;
  end if;

  if duty.duty_type = 'exam' then
    perform public.rechecking_notify(
      duty.checker_id,
      format(
        'Rechecking duty assigned\nClass: %s\nSubject: %s\nTask: %s\nChecking deadline: %s\nPlease record completion and handover in Rechecking.',
        (select name from public.classes where id = duty.class_id),
        duty.subject,
        duty.title,
        coalesce(duty.checking_deadline::text, 'Not set')
      ),
      duty.class_id
    );
  end if;
  perform public.rechecking_notify(
    duty.rechecker_id,
    format(
      'Rechecking duty assigned\nClass: %s\nSubject: %s\nTask: %s\nRechecking deadline: %s\n%s',
      (select name from public.classes where id = duty.class_id),
      duty.subject,
      duty.title,
      coalesce(duty.rechecking_deadline::text, 'Not set'),
      case when duty.duty_type = 'routine' then 'This routine sample is ready for your rechecking now.' else 'Open Rechecking for the current status.' end
    ),
    duty.class_id
  );
  return jsonb_build_object('id', duty.id, 'revision', duty.revision);
end $$;

create or replace function public.cancel_rechecking_duty(p_id uuid, p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  duty public.rechecking_duties;
begin
  select * into duty from public.rechecking_duties where id = p_id for update;
  if not found or duty.revision is distinct from p_revision then
    raise exception 'This duty changed. Refresh before removing it.';
  end if;
  if not public.rechecking_can_manage(duty.class_id) then
    raise exception 'Only an administrator or rechecking incharge can remove duties';
  end if;
  if duty.status not in ('checking', 'returned', 'awaiting_recheck', 'in_progress') then
    raise exception 'Only active duties can be removed';
  end if;
  update public.rechecking_duties
  set status = 'cancelled',
      updated_by = auth.uid(),
      updated_at = now(),
      revision = revision + 1
  where id = p_id;
end $$;

revoke all on function
  public.log_rechecking_progress(uuid, jsonb),
  public.delete_rechecking_progress_log(uuid),
  public.submit_rechecking_review(uuid, jsonb),
  public.save_rechecking_duty(jsonb, uuid, integer),
  public.cancel_rechecking_duty(uuid, integer)
from public, anon;

grant execute on function
  public.log_rechecking_progress(uuid, jsonb),
  public.delete_rechecking_progress_log(uuid),
  public.submit_rechecking_review(uuid, jsonb),
  public.save_rechecking_duty(jsonb, uuid, integer),
  public.cancel_rechecking_duty(uuid, integer)
to authenticated;
