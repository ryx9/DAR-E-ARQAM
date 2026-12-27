-- Employee leave management system.
-- Employees (teacher, admin, superadmin) can submit, edit (while pending), and cancel
-- their own leave requests. ONLY superadmin can approve or reject leave requests.
-- Writes go exclusively through SECURITY DEFINER RPCs; direct table DML is revoked.

create table if not exists public.employee_leave_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  leave_type text not null check (
    leave_type in ('casual', 'sick', 'emergency', 'annual', 'unpaid', 'half_day', 'short_leave')
  ),
  start_date date not null,
  end_date date not null,
  start_time time,
  end_time time,
  total_days numeric(5, 2) not null check (total_days > 0 and total_days <= 91),
  reason text not null check (length(btrim(reason)) between 2 and 1000),
  notes text not null default '' check (length(notes) <= 4000),
  status text not null default 'pending' check (
    status in ('pending', 'approved', 'rejected', 'cancelled')
  ),
  is_paid boolean not null default true,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_notes text not null default '' check (length(review_notes) <= 2000),
  created_by uuid not null references public.profiles(id),
  updated_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1,
  check (end_date >= start_date),
  check (end_date - start_date <= 90)
);

create index if not exists employee_leave_requests_profile_idx
  on public.employee_leave_requests(profile_id, start_date desc);
create index if not exists employee_leave_requests_status_idx
  on public.employee_leave_requests(status, start_date desc);

create table if not exists public.employee_leave_days (
  request_id uuid not null references public.employee_leave_requests(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  leave_date date not null,
  leave_type text not null check (
    leave_type in ('casual', 'sick', 'emergency', 'annual', 'unpaid', 'half_day', 'short_leave')
  ),
  day_value numeric(3, 2) not null default 1.00 check (day_value in (0.25, 0.50, 1.00)),
  is_paid boolean not null default true,
  status text not null check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  primary key (request_id, leave_date)
);

create index if not exists employee_leave_days_profile_date_idx
  on public.employee_leave_days(profile_id, leave_date);
create index if not exists employee_leave_days_date_status_idx
  on public.employee_leave_days(leave_date, status);

alter table public.employee_leave_requests enable row level security;
alter table public.employee_leave_days enable row level security;

revoke all on public.employee_leave_requests, public.employee_leave_days
  from public, anon, authenticated;
grant select on public.employee_leave_requests, public.employee_leave_days
  to authenticated;

drop policy if exists employee_leave_requests_read on public.employee_leave_requests;
create policy employee_leave_requests_read
  on public.employee_leave_requests
  for select to authenticated
  using (
    profile_id = auth.uid()
    or coalesce(public.daily_rounds_role(), '') = 'superadmin'
  );

drop policy if exists employee_leave_days_read on public.employee_leave_days;
create policy employee_leave_days_read
  on public.employee_leave_days
  for select to authenticated
  using (
    profile_id = auth.uid()
    or coalesce(public.daily_rounds_role(), '') = 'superadmin'
  );

create or replace function public.employee_leave_type_label(p_type text)
returns text
language sql
immutable
as $$
  select case p_type
    when 'casual' then 'Casual leave'
    when 'sick' then 'Sick leave'
    when 'emergency' then 'Emergency leave'
    when 'annual' then 'Annual leave'
    when 'unpaid' then 'Unpaid leave'
    when 'half_day' then 'Half-day leave'
    when 'short_leave' then 'Short leave'
    else initcap(replace(coalesce(p_type, ''), '_', ' '))
  end;
$$;

create or replace function public.submit_employee_leave_request(
  p_leave_type text,
  p_start_date date,
  p_end_date date,
  p_reason text,
  p_notes text default '',
  p_start_time time default null,
  p_end_time time default null,
  p_request_id uuid default null,
  p_profile_id uuid default null,
  p_auto_approve boolean default false,
  p_is_paid boolean default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text := coalesce(public.daily_rounds_role(), '');
  target_profile_id uuid;
  target_profile public.profiles;
  req public.employee_leave_requests;
  eff_end_date date;
  calc_days numeric(5, 2);
  day_val numeric(3, 2);
  eff_paid boolean;
  eff_status text := 'pending';
  overlap_date date;
begin
  if actor is null or actor_role not in ('teacher', 'admin', 'superadmin') then
    raise exception 'Active staff account required';
  end if;

  if p_leave_type is null or p_leave_type not in (
    'casual', 'sick', 'emergency', 'annual', 'unpaid', 'half_day', 'short_leave'
  ) then
    raise exception 'Select a valid leave type';
  end if;

  if p_start_date is null then
    raise exception 'Select a start date';
  end if;

  if p_leave_type in ('half_day', 'short_leave') then
    eff_end_date := p_start_date;
  else
    eff_end_date := coalesce(p_end_date, p_start_date);
  end if;

  if eff_end_date < p_start_date or eff_end_date - p_start_date > 90 then
    raise exception 'Choose a leave period of up to 91 days';
  end if;

  if length(btrim(coalesce(p_reason, ''))) not between 2 and 1000 then
    raise exception 'Enter a valid reason (2 to 1000 characters)';
  end if;

  if length(coalesce(p_notes, '')) > 4000 then
    raise exception 'Notes cannot exceed 4000 characters';
  end if;

  if p_start_time is not null and p_end_time is not null and p_end_time <= p_start_time then
    raise exception 'End time must be after start time';
  end if;

  if p_request_id is not null then
    select * into req
    from public.employee_leave_requests
    where id = p_request_id
    for update;

    if not found then
      raise exception 'Leave request was not found';
    end if;

    if req.profile_id <> actor and actor_role <> 'superadmin' then
      raise exception 'You can only edit your own leave requests';
    end if;

    if req.status <> 'pending' and actor_role <> 'superadmin' then
      raise exception 'Only pending leave requests can be edited';
    end if;

    target_profile_id := req.profile_id;
    eff_status := req.status;
  else
    target_profile_id := coalesce(p_profile_id, actor);
    if target_profile_id <> actor and actor_role <> 'superadmin' then
      raise exception 'Only a superadmin can submit leave on behalf of another employee';
    end if;

    if coalesce(p_auto_approve, false) then
      if actor_role <> 'superadmin' then
        raise exception 'Only a superadmin can approve employee leaves';
      end if;
      eff_status := 'approved';
    else
      eff_status := 'pending';
    end if;
  end if;

  select * into target_profile
  from public.profiles
  where id = target_profile_id;

  if not found or target_profile.is_active is false then
    raise exception 'Employee profile was not found or is inactive';
  end if;

  if p_leave_type = 'half_day' then
    day_val := 0.50;
    calc_days := 0.50;
  elsif p_leave_type = 'short_leave' then
    day_val := 0.25;
    calc_days := 0.25;
  else
    day_val := 1.00;
    calc_days := ((eff_end_date - p_start_date) + 1)::numeric(5, 2);
  end if;

  eff_paid := true;

  -- Prevent overlapping pending/approved leave requests for the same employee.
  select d.leave_date into overlap_date
  from public.employee_leave_days d
  where d.profile_id = target_profile_id
    and d.status in ('pending', 'approved')
    and d.leave_date between p_start_date and eff_end_date
    and (p_request_id is null or d.request_id <> p_request_id)
  order by d.leave_date
  limit 1;

  if overlap_date is not null then
    raise exception 'An active or pending leave request already covers %', to_char(overlap_date, 'DD Mon YYYY');
  end if;

  if p_request_id is not null then
    delete from public.employee_leave_days where request_id = req.id;

    update public.employee_leave_requests
    set leave_type = p_leave_type,
        start_date = p_start_date,
        end_date = eff_end_date,
        start_time = p_start_time,
        end_time = p_end_time,
        total_days = calc_days,
        reason = btrim(p_reason),
        notes = coalesce(p_notes, ''),
        updated_by = actor,
        updated_at = now(),
        revision = revision + 1
    where id = req.id
    returning * into req;
  else
    insert into public.employee_leave_requests(
      profile_id, leave_type, start_date, end_date, start_time, end_time,
      total_days, reason, notes, status, is_paid,
      reviewed_by, reviewed_at, created_by, updated_by
    )
    values (
      target_profile_id, p_leave_type, p_start_date, eff_end_date, p_start_time, p_end_time,
      calc_days, btrim(p_reason), coalesce(p_notes, ''), eff_status, eff_paid,
      case when eff_status = 'approved' then actor else null end,
      case when eff_status = 'approved' then now() else null end,
      actor, actor
    )
    returning * into req;
  end if;

  insert into public.employee_leave_days(
    request_id, profile_id, leave_date, leave_type, day_value, is_paid, status
  )
  select
    req.id, req.profile_id, d::date, req.leave_type, day_val, req.is_paid, req.status
  from generate_series(req.start_date, req.end_date, interval '1 day') d;

  -- Notify active superadmins upon a new/updated pending employee leave request.
  if req.status = 'pending' then
    insert into public.messages(number, text, sent, type, notice_template, notice_queued_at)
    select
      sa.mobilenumber,
      format(
        E'*Staff leave request%s*\n\nEmployee: %s (%s)\nType: %s\nDates: %s (%s day(s))\nReason: %s\n\nPlease approve or reject in Employee Leaves.\n\nDar-e-Arqam School',
        case when p_request_id is not null then ' updated' else '' end,
        coalesce(nullif(btrim(target_profile.name), ''), target_profile.email, 'Staff Member'),
        initcap(coalesce(target_profile.role, 'staff')),
        public.employee_leave_type_label(req.leave_type),
        case
          when req.start_date = req.end_date then to_char(req.start_date, 'DD Mon YYYY')
          else to_char(req.start_date, 'DD Mon YYYY') || ' to ' || to_char(req.end_date, 'DD Mon YYYY')
        end,
        req.total_days,
        req.reason
      ),
      false,
      'notice',
      format(
        E'*Staff leave request%s*\n\nEmployee: %s (%s)\nType: %s\nDates: %s (%s day(s))\nReason: %s\n\nPlease approve or reject in Employee Leaves.\n\nDar-e-Arqam School',
        case when p_request_id is not null then ' updated' else '' end,
        coalesce(nullif(btrim(target_profile.name), ''), target_profile.email, 'Staff Member'),
        initcap(coalesce(target_profile.role, 'staff')),
        public.employee_leave_type_label(req.leave_type),
        case
          when req.start_date = req.end_date then to_char(req.start_date, 'DD Mon YYYY')
          else to_char(req.start_date, 'DD Mon YYYY') || ' to ' || to_char(req.end_date, 'DD Mon YYYY')
        end,
        req.total_days,
        req.reason
      ),
      now()
    from public.profiles sa
    where lower(coalesce(sa.role, '')) = 'superadmin'
      and sa.is_active is not false
      and sa.id <> target_profile_id
      and nullif(btrim(coalesce(sa.mobilenumber, '')), '') is not null;
  elsif req.status = 'approved' and p_request_id is null
    and nullif(btrim(coalesce(target_profile.mobilenumber, '')), '') is not null then
    insert into public.messages(number, text, sent, type, notice_template, notice_queued_at)
    values (
      target_profile.mobilenumber,
      format(
        E'*Staff leave APPROVED*\n\nDear %s,\n\nType: %s\nDates: %s (%s day(s))\nStatus: Approved\n\nDar-e-Arqam School',
        coalesce(nullif(btrim(target_profile.name), ''), target_profile.email, 'Staff Member'),
        public.employee_leave_type_label(req.leave_type),
        case
          when req.start_date = req.end_date then to_char(req.start_date, 'DD Mon YYYY')
          else to_char(req.start_date, 'DD Mon YYYY') || ' to ' || to_char(req.end_date, 'DD Mon YYYY')
        end,
        req.total_days
      ),
      false,
      'notice',
      format(
        E'*Staff leave APPROVED*\n\nDear %s,\n\nType: %s\nDates: %s (%s day(s))\nStatus: Approved\n\nDar-e-Arqam School',
        coalesce(nullif(btrim(target_profile.name), ''), target_profile.email, 'Staff Member'),
        public.employee_leave_type_label(req.leave_type),
        case
          when req.start_date = req.end_date then to_char(req.start_date, 'DD Mon YYYY')
          else to_char(req.start_date, 'DD Mon YYYY') || ' to ' || to_char(req.end_date, 'DD Mon YYYY')
        end,
        req.total_days
      ),
      now()
    );
  end if;

  return jsonb_build_object(
    'id', req.id,
    'status', req.status,
    'total_days', req.total_days,
    'revision', req.revision
  );
end $$;

create or replace function public.review_employee_leave_request(
  p_request_id uuid,
  p_decision text,
  p_review_notes text default '',
  p_is_paid boolean default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text := coalesce(public.daily_rounds_role(), '');
  req public.employee_leave_requests;
  emp public.profiles;
  overlap_date date;
  eff_paid boolean;
  date_label text;
  msg_text text;
begin
  if actor is null or actor_role <> 'superadmin' then
    raise exception 'Only a superadmin can approve or reject employee leave requests';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;

  if length(coalesce(p_review_notes, '')) > 2000 then
    raise exception 'Review notes cannot exceed 2000 characters';
  end if;

  select * into req
  from public.employee_leave_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Leave request was not found';
  end if;

  if p_decision = 'approved' then
    select d.leave_date into overlap_date
    from public.employee_leave_days d
    where d.profile_id = req.profile_id
      and d.status = 'approved'
      and d.leave_date between req.start_date and req.end_date
      and d.request_id <> req.id
    order by d.leave_date
    limit 1;

    if overlap_date is not null then
      raise exception 'Another approved leave already covers % for this employee', to_char(overlap_date, 'DD Mon YYYY');
    end if;
  end if;

  eff_paid := coalesce(p_is_paid, req.is_paid);

  update public.employee_leave_requests
  set status = p_decision,
      is_paid = eff_paid,
      reviewed_by = actor,
      reviewed_at = now(),
      review_notes = coalesce(btrim(p_review_notes), ''),
      updated_by = actor,
      updated_at = now(),
      revision = revision + 1
  where id = req.id
  returning * into req;

  update public.employee_leave_days
  set status = req.status,
      is_paid = req.is_paid
  where request_id = req.id;

  -- Notify employee via message queue if they have a mobile number on file.
  select * into emp from public.profiles where id = req.profile_id;
  if found and nullif(btrim(coalesce(emp.mobilenumber, '')), '') is not null then
    if req.start_date = req.end_date then
      date_label := to_char(req.start_date, 'DD Mon YYYY');
    else
      date_label := to_char(req.start_date, 'DD Mon YYYY') || ' to ' || to_char(req.end_date, 'DD Mon YYYY');
    end if;

    msg_text := format(
      E'*Staff leave %s*\n\nDear %s,\n\nType: %s\nDates: %s (%s day(s))\nStatus: %s%s\n\nDar-e-Arqam School',
      upper(req.status),
      coalesce(nullif(btrim(emp.name), ''), emp.email, 'Staff Member'),
      public.employee_leave_type_label(req.leave_type),
      date_label,
      req.total_days,
      initcap(req.status),
      case when length(req.review_notes) > 0 then E'\nRemarks: ' || req.review_notes else '' end
    );

    insert into public.messages(number, text, sent, type, notice_template, notice_queued_at)
    values (emp.mobilenumber, msg_text, false, 'notice', msg_text, now());
  end if;

  return jsonb_build_object(
    'id', req.id,
    'status', req.status,
    'reviewed_at', req.reviewed_at,
    'revision', req.revision
  );
end $$;

create or replace function public.cancel_employee_leave_request(
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text := coalesce(public.daily_rounds_role(), '');
  req public.employee_leave_requests;
begin
  if actor is null or actor_role not in ('teacher', 'admin', 'superadmin') then
    raise exception 'Active staff account required';
  end if;

  select * into req
  from public.employee_leave_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Leave request was not found';
  end if;

  if req.profile_id <> actor and actor_role <> 'superadmin' then
    raise exception 'You can only cancel your own leave requests';
  end if;

  if req.status <> 'pending' and actor_role <> 'superadmin' then
    raise exception 'Only pending requests can be cancelled by employees. Contact a superadmin for approved leaves.';
  end if;

  update public.employee_leave_requests
  set status = 'cancelled',
      updated_by = actor,
      updated_at = now(),
      revision = revision + 1
  where id = req.id
  returning * into req;

  update public.employee_leave_days
  set status = 'cancelled'
  where request_id = req.id;

  return jsonb_build_object('id', req.id, 'status', req.status, 'revision', req.revision);
end $$;

create or replace function public.delete_employee_leave_request(
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role text := coalesce(public.daily_rounds_role(), '');
  req public.employee_leave_requests;
begin
  if actor is null or actor_role not in ('teacher', 'admin', 'superadmin') then
    raise exception 'Active staff account required';
  end if;

  select * into req
  from public.employee_leave_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Leave request was not found';
  end if;

  if actor_role <> 'superadmin' then
    if req.profile_id <> actor then
      raise exception 'You can only delete your own leave requests';
    end if;
    if req.status not in ('pending', 'cancelled') then
      raise exception 'Only pending or cancelled leave requests can be deleted';
    end if;
  end if;

  delete from public.employee_leave_requests where id = req.id;
  return jsonb_build_object('deleted', true, 'id', req.id);
end $$;

revoke all on function
  public.submit_employee_leave_request(text, date, date, text, text, time, time, uuid, uuid, boolean, boolean),
  public.review_employee_leave_request(uuid, text, text, boolean),
  public.cancel_employee_leave_request(uuid),
  public.delete_employee_leave_request(uuid)
  from public, anon;

grant execute on function
  public.submit_employee_leave_request(text, date, date, text, text, time, time, uuid, uuid, boolean, boolean),
  public.review_employee_leave_request(uuid, text, text, boolean),
  public.cancel_employee_leave_request(uuid),
  public.delete_employee_leave_request(uuid)
  to authenticated;
