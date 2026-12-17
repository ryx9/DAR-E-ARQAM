-- Enable altering and deleting student full-day leaves and short leaves while
-- keeping unsent queued parent messages synchronized, plus idempotent
-- attendance absence queue synchronization.

alter table public.messages
  add column if not exists leave_application_id uuid references public.student_leave_applications(id) on delete set null,
  add column if not exists short_leave_id uuid references public.student_short_leaves(id) on delete set null;

create index if not exists messages_leave_application_idx
  on public.messages(leave_application_id)
  where leave_application_id is not null;

create index if not exists messages_short_leave_idx
  on public.messages(short_leave_id)
  where short_leave_id is not null;

-- Backfill existing leave and short-leave messages so edit/delete flows can track them directly.
update public.messages m
set leave_application_id = sl.application_id
from public.student_leaves sl
where m.leave_application_id is null
  and m.type = 'notice'
  and m.student_id = sl.student_id
  and m.text like '*Leave marked*%'
  and m.notice_scheduled_for is not null
  and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date = sl.leave_date;

update public.messages m
set short_leave_id = ssl.id
from public.student_short_leaves ssl
where m.short_leave_id is null
  and m.type = 'notice'
  and m.student_id = ssl.student_id
  and m.text like '*Short leave notice*%'
  and m.text like ('%Date: ' || to_char(ssl.leave_date, 'DD Mon YYYY') || '%');

create or replace function public.save_student_leave(
  p_student_id text,
  p_start_date date,
  p_end_date date,
  p_reason text,
  p_application_text text default '',
  p_status text default 'approved',
  p_application_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  student_row public.students;
  application public.student_leave_applications;
  old_start date;
  old_end date;
  today_pkt date := (now() at time zone 'Asia/Karachi')::date;
  leave_day date;
  scheduled_ts timestamptz;
  has_phone boolean;
  existing_msg_id bigint;
  existing_msg_text text;
  existing_msg_number text;
  existing_msg_class bigint;
  queued integer := 0;
  updated_count integer := 0;
  removed_count integer := 0;
  already_sent_count integer := 0;
  step_count integer := 0;
  payload text;
begin
  if coalesce(public.daily_rounds_role(), '') not in ('admin', 'superadmin', 'teacher') then
    raise exception 'Staff access required';
  end if;

  if p_application_id is not null then
    select * into student_row from public.students where studentid = btrim(p_student_id);
  else
    select * into student_row from public.students where studentid = btrim(p_student_id) and status = 'active';
  end if;

  if not found or not public.student_leave_can_manage(student_row.class_id) then
    raise exception 'You cannot manage leave for this student';
  end if;

  if p_start_date is null or p_end_date is null or p_end_date < p_start_date or p_end_date - p_start_date > 90 then
    raise exception 'Choose a leave period of up to 91 days';
  end if;

  if p_status not in ('pending', 'approved', 'rejected', 'cancelled')
    or length(btrim(coalesce(p_reason, ''))) not between 2 and 1000
    or length(coalesce(p_application_text, '')) > 4000 then
    raise exception 'Enter a valid reason, application and status';
  end if;

  if p_application_id is not null then
    select * into application from public.student_leave_applications where id = p_application_id for update;
    if not found or application.student_id <> student_row.studentid or not public.student_leave_can_manage(application.class_id) then
      raise exception 'Leave application was not found';
    end if;

    old_start := application.start_date;
    old_end := application.end_date;

    -- Attach any unlinked legacy unsent messages from the original date span to this application.
    update public.messages m
    set leave_application_id = application.id
    where m.sent is not true
      and m.leave_application_id is null
      and m.type = 'notice'
      and m.student_id = application.student_id
      and m.text like '*Leave marked*%'
      and m.notice_scheduled_for is not null
      and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date between old_start and old_end;

    delete from public.student_leaves where application_id = application.id;

    update public.student_leave_applications
    set class_id = student_row.class_id,
        start_date = p_start_date,
        end_date = p_end_date,
        reason = btrim(p_reason),
        application_text = coalesce(p_application_text, ''),
        status = p_status,
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = application.id
    returning * into application;
  else
    insert into public.student_leave_applications(
      student_id, class_id, start_date, end_date, reason, application_text, status, created_by, updated_by
    )
    values (
      student_row.studentid, student_row.class_id, p_start_date, p_end_date,
      btrim(p_reason), coalesce(p_application_text, ''), p_status, actor, actor
    )
    returning * into application;
  end if;

  insert into public.student_leaves(application_id, student_id, class_id, leave_date, reason, status)
  select application.id, student_row.studentid, student_row.class_id, d::date, application.reason, application.status
  from generate_series(p_start_date, p_end_date, interval '1 day') d
  on conflict (student_id, leave_date) do update
    set application_id = excluded.application_id,
        class_id = excluded.class_id,
        reason = excluded.reason,
        status = excluded.status;

  has_phone := nullif(btrim(coalesce(student_row.mobilenumber, '')), '') is not null;

  if p_status <> 'approved' or not has_phone then
    delete from public.messages m
    where m.sent is not true
      and m.leave_application_id = application.id;
    get diagnostics removed_count = row_count;
  else
    -- Remove queued messages for days no longer covered by this application (or now in the past).
    delete from public.messages m
    where m.sent is not true
      and m.leave_application_id = application.id
      and (
        m.notice_scheduled_for is null
        or (m.notice_scheduled_for at time zone 'Asia/Karachi')::date < today_pkt
        or not exists (
          select 1 from public.student_leaves sl
          where sl.application_id = application.id
            and sl.leave_date = (m.notice_scheduled_for at time zone 'Asia/Karachi')::date
        )
      );
    get diagnostics removed_count = row_count;

    -- Remove conflicting unsent absence notices for days now covered by approved leave.
    delete from public.messages m
    where m.sent is not true
      and m.student_id = student_row.studentid
      and m.text like '*Absence notice*%'
      and exists (
        select 1 from public.student_leaves sl
        where sl.application_id = application.id
          and sl.leave_date >= today_pkt
          and m.text like ('%marked absent on ' || to_char(sl.leave_date, 'DD Mon YYYY') || '%')
      );
    get diagnostics step_count = row_count;
    removed_count := removed_count + step_count;

    for leave_day in
      select sl.leave_date
      from public.student_leaves sl
      where sl.application_id = application.id
        and sl.leave_date >= today_pkt
      order by sl.leave_date
    loop
      scheduled_ts := ((leave_day::timestamp + time '08:00') at time zone 'Asia/Karachi');
      payload := format(
        E'*Leave marked*\n\nDear Parent/Guardian,\n\nStudent: %s\nDate: %s\nReason: %s\n\nYour child has been marked on approved leave for this date.\n\nDar-e-Arqam School',
        student_row.name,
        to_char(leave_day, 'DD Mon YYYY'),
        application.reason
      );

      select m.id, m.text, m.number, m.class_id
      into existing_msg_id, existing_msg_text, existing_msg_number, existing_msg_class
      from public.messages m
      where m.sent is not true
        and (
          m.leave_application_id = application.id
          or (
            m.type = 'notice'
            and m.student_id = student_row.studentid
            and m.text like '*Leave marked*%'
          )
        )
        and m.notice_scheduled_for is not null
        and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date = leave_day
      order by (m.leave_application_id = application.id) desc, m.id asc
      limit 1;

      if existing_msg_id is not null then
        -- Remove any duplicate unsent leave messages for this same student & date.
        delete from public.messages m
        where m.sent is not true
          and m.id <> existing_msg_id
          and (
            m.leave_application_id = application.id
            or (
              m.type = 'notice'
              and m.student_id = student_row.studentid
              and m.text like '*Leave marked*%'
            )
          )
          and m.notice_scheduled_for is not null
          and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date = leave_day;
        get diagnostics step_count = row_count;
        removed_count := removed_count + step_count;

        update public.messages m
        set leave_application_id = application.id,
            class_id = student_row.class_id,
            number = student_row.mobilenumber,
            text = payload,
            created_at = scheduled_ts,
            notice_template = payload,
            notice_scheduled_for = scheduled_ts,
            notice_queued_at = now()
        where m.id = existing_msg_id;

        if existing_msg_text is distinct from payload
          or existing_msg_number is distinct from student_row.mobilenumber
          or existing_msg_class is distinct from student_row.class_id then
          updated_count := updated_count + 1;
        end if;
      elsif exists (
        select 1 from public.messages m
        where m.sent is true
          and m.student_id = student_row.studentid
          and m.notice_scheduled_for is not null
          and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date = leave_day
          and (
            m.leave_application_id = application.id
            or (m.type = 'notice' and m.text like '*Leave marked*%')
          )
      ) then
        already_sent_count := already_sent_count + 1;
      else
        insert into public.messages(
          student_id, class_id, number, text, sent, created_at, type,
          notice_template, notice_scheduled_for, notice_queued_at, leave_application_id
        )
        values (
          student_row.studentid, student_row.class_id, student_row.mobilenumber, payload, false,
          scheduled_ts, 'notice', payload, scheduled_ts, now(), application.id
        );
        queued := queued + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'id', application.id,
    'revision', application.revision,
    'queued', queued,
    'updated', updated_count,
    'removed', removed_count,
    'already_sent', already_sent_count
  );
end $$;

create or replace function public.delete_student_leave(
  p_application_id uuid,
  p_leave_date date default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  application public.student_leave_applications;
  removed_count integer := 0;
  before_min date;
  before_max date;
  after_min date;
  after_max date;
  after_application public.student_leave_applications;
begin
  if coalesce(public.daily_rounds_role(), '') not in ('admin', 'superadmin', 'teacher') then
    raise exception 'Staff access required';
  end if;

  select * into application
  from public.student_leave_applications
  where id = p_application_id
  for update;

  if not found or not public.student_leave_can_manage(application.class_id) then
    raise exception 'Leave application was not found';
  end if;

  if p_leave_date is null or (application.start_date = application.end_date and p_leave_date = application.start_date) then
    delete from public.messages m
    where m.sent is not true
      and (
        m.leave_application_id = application.id
        or (
          m.leave_application_id is null
          and m.type = 'notice'
          and m.student_id = application.student_id
          and m.text like '*Leave marked*%'
          and m.notice_scheduled_for is not null
          and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date between application.start_date and application.end_date
        )
      );
    get diagnostics removed_count = row_count;

    delete from public.student_leave_applications where id = application.id;

    return jsonb_build_object(
      'deleted', true,
      'mode', 'application',
      'id', application.id,
      'removed', removed_count
    );
  end if;

  if not exists (
    select 1 from public.student_leaves sl
    where sl.application_id = application.id and sl.leave_date = p_leave_date
  ) then
    raise exception 'Selected date is not part of this leave application';
  end if;

  delete from public.messages m
  where m.sent is not true
    and m.notice_scheduled_for is not null
    and (m.notice_scheduled_for at time zone 'Asia/Karachi')::date = p_leave_date
    and (
      m.leave_application_id = application.id
      or (
        m.leave_application_id is null
        and m.type = 'notice'
        and m.student_id = application.student_id
        and m.text like '*Leave marked*%'
      )
    );
  get diagnostics removed_count = row_count;

  delete from public.student_leaves
  where application_id = application.id and leave_date = p_leave_date;

  select min(sl.leave_date), max(sl.leave_date)
  into before_min, before_max
  from public.student_leaves sl
  where sl.application_id = application.id and sl.leave_date < p_leave_date;

  select min(sl.leave_date), max(sl.leave_date)
  into after_min, after_max
  from public.student_leaves sl
  where sl.application_id = application.id and sl.leave_date > p_leave_date;

  if before_min is null and after_min is null then
    delete from public.student_leave_applications where id = application.id;
  elsif before_min is not null and after_min is null then
    update public.student_leave_applications
    set start_date = before_min,
        end_date = before_max,
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = application.id;
  elsif before_min is null and after_min is not null then
    update public.student_leave_applications
    set start_date = after_min,
        end_date = after_max,
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = application.id;
  else
    update public.student_leave_applications
    set start_date = before_min,
        end_date = before_max,
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = application.id;

    insert into public.student_leave_applications(
      student_id, class_id, start_date, end_date, reason, application_text, status, created_by, updated_by
    )
    values (
      application.student_id, application.class_id, after_min, after_max,
      application.reason, application.application_text, application.status, application.created_by, actor
    )
    returning * into after_application;

    update public.student_leaves
    set application_id = after_application.id
    where application_id = application.id and leave_date > p_leave_date;

    update public.messages
    set leave_application_id = after_application.id
    where leave_application_id = application.id
      and notice_scheduled_for is not null
      and (notice_scheduled_for at time zone 'Asia/Karachi')::date > p_leave_date;
  end if;

  return jsonb_build_object(
    'deleted', true,
    'mode', 'single_day',
    'id', application.id,
    'leave_date', p_leave_date,
    'removed', removed_count
  );
end $$;

create or replace function public.save_student_short_leave(
  p_student_id text,
  p_leave_date date,
  p_left_at time,
  p_reason text,
  p_notes text default '',
  p_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  student_row public.students;
  record public.student_short_leaves;
  old_leave_date date;
  at_time timestamptz;
  payload text;
  existing_msg_id bigint;
  existing_msg_text text;
  existing_msg_number text;
  existing_msg_class bigint;
  queued integer := 0;
  updated_count integer := 0;
  removed_count integer := 0;
  step_count integer := 0;
  already_sent boolean := false;
begin
  if coalesce(public.daily_rounds_role(), '') not in ('admin', 'superadmin', 'teacher') then
    raise exception 'Staff access required';
  end if;

  if p_id is not null then
    select * into student_row from public.students where studentid = btrim(p_student_id);
  else
    select * into student_row from public.students where studentid = btrim(p_student_id) and status = 'active';
  end if;

  if not found or not public.student_leave_can_manage(student_row.class_id) then
    raise exception 'You cannot manage short leave for this student';
  end if;

  if p_leave_date is null or p_leave_date > (now() at time zone 'Asia/Karachi')::date or p_left_at is null
    or length(btrim(coalesce(p_reason, ''))) not between 2 and 1000
    or length(coalesce(p_notes, '')) > 4000 then
    raise exception 'Enter a valid date, time and reason';
  end if;

  at_time := ((p_leave_date::timestamp + p_left_at) at time zone 'Asia/Karachi');

  if p_id is not null then
    select * into record from public.student_short_leaves where id = p_id for update;
    if not found or record.student_id <> student_row.studentid or not public.student_leave_can_manage(record.class_id) then
      raise exception 'Short leave was not found';
    end if;

    if exists (
      select 1 from public.student_short_leaves s
      where s.student_id = student_row.studentid
        and s.leave_date = p_leave_date
        and s.id <> p_id
    ) then
      raise exception 'A short leave already exists for this student on %', to_char(p_leave_date, 'DD Mon YYYY');
    end if;

    old_leave_date := record.leave_date;

    update public.student_short_leaves
    set class_id = student_row.class_id,
        leave_date = p_leave_date,
        left_at = at_time,
        reason = btrim(p_reason),
        notes = coalesce(p_notes, ''),
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = p_id
    returning * into record;
  else
    old_leave_date := p_leave_date;
    insert into public.student_short_leaves(
      student_id, class_id, leave_date, left_at, reason, notes, created_by, updated_by
    )
    values (
      student_row.studentid, student_row.class_id, p_leave_date, at_time,
      btrim(p_reason), coalesce(p_notes, ''), actor, actor
    )
    on conflict (student_id, leave_date) do update
      set class_id = excluded.class_id,
          left_at = excluded.left_at,
          reason = excluded.reason,
          notes = excluded.notes,
          updated_by = actor,
          updated_at = now(),
          revision = public.student_short_leaves.revision + 1
    returning * into record;
  end if;

  -- Link any legacy unsent short-leave message for this record.
  update public.messages m
  set short_leave_id = record.id
  where m.sent is not true
    and m.short_leave_id is null
    and m.type = 'notice'
    and m.student_id = student_row.studentid
    and m.text like '*Short leave notice*%'
    and m.text like ('%Date: ' || to_char(old_leave_date, 'DD Mon YYYY') || '%');

  if nullif(btrim(coalesce(student_row.mobilenumber, '')), '') is null then
    delete from public.messages m
    where m.sent is not true and m.short_leave_id = record.id;
    get diagnostics removed_count = row_count;
  else
    payload := format(
      E'*Short leave notice*\n\nDear Parent/Guardian,\n\nStudent: %s\nDate: %s\nLeft school at: %s\nReason: %s\n\nPlease contact the school office if this needs correction.\n\nDar-e-Arqam School',
      student_row.name,
      to_char(record.leave_date, 'DD Mon YYYY'),
      to_char(record.left_at at time zone 'Asia/Karachi', 'HH12:MI AM'),
      record.reason
    );

    select m.id, m.text, m.number, m.class_id
    into existing_msg_id, existing_msg_text, existing_msg_number, existing_msg_class
    from public.messages m
    where m.sent is not true
      and m.short_leave_id = record.id
    order by m.id asc
    limit 1;

    if existing_msg_id is not null then
      delete from public.messages m
      where m.sent is not true
        and m.short_leave_id = record.id
        and m.id <> existing_msg_id;
      get diagnostics step_count = row_count;
      removed_count := removed_count + step_count;

      update public.messages m
      set class_id = student_row.class_id,
          number = student_row.mobilenumber,
          text = payload,
          notice_template = payload,
          notice_queued_at = now()
      where m.id = existing_msg_id;

      if existing_msg_text is distinct from payload
        or existing_msg_number is distinct from student_row.mobilenumber
        or existing_msg_class is distinct from student_row.class_id then
        updated_count := 1;
      end if;
    elsif exists (
      select 1 from public.messages m
      where m.sent is true
        and (
          m.short_leave_id = record.id
          or (
            m.type = 'notice'
            and m.student_id = student_row.studentid
            and m.text like '*Short leave notice*%'
            and m.text like ('%Date: ' || to_char(record.leave_date, 'DD Mon YYYY') || '%')
          )
        )
    ) then
      already_sent := true;
    else
      insert into public.messages(
        student_id, class_id, number, text, sent, type, notice_template, notice_queued_at, short_leave_id
      )
      values (
        student_row.studentid, student_row.class_id, student_row.mobilenumber,
        payload, false, 'notice', payload, now(), record.id
      );
      queued := 1;
    end if;
  end if;

  return jsonb_build_object(
    'id', record.id,
    'revision', record.revision,
    'queued', queued,
    'updated', updated_count,
    'removed', removed_count,
    'already_sent', already_sent
  );
end $$;

create or replace function public.delete_student_short_leave(
  p_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  record public.student_short_leaves;
  removed_count integer := 0;
begin
  if coalesce(public.daily_rounds_role(), '') not in ('admin', 'superadmin', 'teacher') then
    raise exception 'Staff access required';
  end if;

  select * into record
  from public.student_short_leaves
  where id = p_id
  for update;

  if not found or not public.student_leave_can_manage(record.class_id) then
    raise exception 'Short leave was not found';
  end if;

  delete from public.messages m
  where m.sent is not true
    and (
      m.short_leave_id = record.id
      or (
        m.short_leave_id is null
        and m.type = 'notice'
        and m.student_id = record.student_id
        and m.text like '*Short leave notice*%'
        and m.text like ('%Date: ' || to_char(record.leave_date, 'DD Mon YYYY') || '%')
      )
    );
  get diagnostics removed_count = row_count;

  delete from public.student_short_leaves where id = record.id;

  return jsonb_build_object(
    'deleted', true,
    'id', record.id,
    'removed', removed_count
  );
end $$;

create or replace function public.sync_attendance_absence_messages(
  p_class_id bigint,
  p_date date,
  p_absent_student_ids text[],
  p_notify boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  date_label text;
  absent_ids text[] := coalesce(p_absent_student_ids, array[]::text[]);
  student_rec record;
  payload text;
  existing_msg_id bigint;
  existing_msg_text text;
  existing_msg_number text;
  queued_count integer := 0;
  updated_count integer := 0;
  removed_count integer := 0;
  step_count integer := 0;
begin
  if coalesce(public.daily_rounds_role(), '') not in ('admin', 'superadmin', 'teacher') then
    raise exception 'Staff access required';
  end if;
  if p_class_id is null or p_date is null or not public.student_leave_can_manage(p_class_id) then
    raise exception 'You cannot manage attendance notices for this class';
  end if;

  date_label := to_char(p_date, 'DD Mon YYYY');

  -- Remove queued unsent absence notices for students who are no longer marked absent
  -- (or who are on approved leave, or when parent notifications were turned off).
  delete from public.messages m
  where m.sent is not true
    and m.class_id = p_class_id
    and m.text like '*Absence notice*%'
    and m.text like ('%marked absent on ' || date_label || '%')
    and (
      not coalesce(p_notify, false)
      or not (m.student_id = any(absent_ids))
      or exists (
        select 1 from public.student_leaves sl
        where sl.student_id = m.student_id
          and sl.leave_date = p_date
          and sl.status = 'approved'
      )
    );
  get diagnostics removed_count = row_count;

  if coalesce(p_notify, false) and coalesce(cardinality(absent_ids), 0) > 0 then
    for student_rec in
      select s.studentid, s.name, s.mobilenumber
      from public.students s
      where s.studentid = any(absent_ids)
        and s.class_id = p_class_id
        and nullif(btrim(coalesce(s.mobilenumber, '')), '') is not null
        and not exists (
          select 1 from public.student_leaves sl
          where sl.student_id = s.studentid
            and sl.leave_date = p_date
            and sl.status = 'approved'
        )
    loop
      payload := format(
        E'*Absence notice*\n\nDear Parent/Guardian,\n\nYour child, %s, was marked absent on %s.\n\nPlease let us know if this is incorrect.\n\nDar-e-Arqam School',
        student_rec.name,
        date_label
      );

      select m.id, m.text, m.number
      into existing_msg_id, existing_msg_text, existing_msg_number
      from public.messages m
      where m.sent is not true
        and m.student_id = student_rec.studentid
        and m.class_id = p_class_id
        and m.text like '*Absence notice*%'
        and m.text like ('%marked absent on ' || date_label || '%')
      order by m.id asc
      limit 1;

      if existing_msg_id is not null then
        delete from public.messages m
        where m.sent is not true
          and m.id <> existing_msg_id
          and m.student_id = student_rec.studentid
          and m.class_id = p_class_id
          and m.text like '*Absence notice*%'
          and m.text like ('%marked absent on ' || date_label || '%');
        get diagnostics step_count = row_count;
        removed_count := removed_count + step_count;

        update public.messages m
        set number = student_rec.mobilenumber,
            text = payload
        where m.id = existing_msg_id;

        if existing_msg_text is distinct from payload or existing_msg_number is distinct from student_rec.mobilenumber then
          updated_count := updated_count + 1;
        end if;
      elsif not exists (
        select 1 from public.messages m
        where m.sent is true
          and m.student_id = student_rec.studentid
          and m.class_id = p_class_id
          and m.text like '*Absence notice*%'
          and m.text like ('%marked absent on ' || date_label || '%')
      ) then
        insert into public.messages(student_id, class_id, number, text)
        values (student_rec.studentid, p_class_id, student_rec.mobilenumber, payload);
        queued_count := queued_count + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'queued', queued_count,
    'updated', updated_count,
    'removed', removed_count
  );
end $$;

revoke all on function
  public.save_student_leave(text, date, date, text, text, text, uuid),
  public.delete_student_leave(uuid, date),
  public.save_student_short_leave(text, date, time, text, text, uuid),
  public.delete_student_short_leave(uuid),
  public.sync_attendance_absence_messages(bigint, date, text[], boolean)
  from public, anon;

grant execute on function
  public.save_student_leave(text, date, date, text, text, text, uuid),
  public.delete_student_leave(uuid, date),
  public.save_student_short_leave(text, date, time, text, text, uuid),
  public.delete_student_short_leave(uuid),
  public.sync_attendance_absence_messages(bigint, date, text[], boolean)
  to authenticated;
