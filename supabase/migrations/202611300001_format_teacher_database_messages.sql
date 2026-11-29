create or replace function public.normalize_queued_message_text()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  first_line text;
  newline_pos integer;
begin
  new.text := replace(coalesce(new.text, ''), E'\r\n', E'\n');
  new.text := replace(new.text, E'\\r\\n', E'\n');
  new.text := replace(new.text, E'\\n', E'\n');
  new.text := replace(new.text, E'\\r', E'\n');
  new.text := replace(
    new.text,
    E'Rechecking duty assigned\n',
    E'*RECHECKING DUTY ASSIGNED*\n'
  );
  new.text := replace(
    new.text,
    E'\nPlease record completion and handover in Rechecking.',
    E'\n\nPlease record completion and handover in Rechecking.'
  );
  new.text := replace(
    new.text,
    E'\nThis routine sample is ready for your rechecking now.',
    E'\n\nThis routine sample is ready for your rechecking now.'
  );
  new.text := replace(
    new.text,
    E'\nOpen Rechecking for the current status.',
    E'\n\nOpen Rechecking for the current status.'
  );
  new.text := replace(
    new.text,
    E'\nYou will be notified when the bundle is handed over.',
    E'\n\nYou will be notified when the bundle is handed over.'
  );

  if left(new.text, 1) = '*' then
    newline_pos := position(E'\n' in new.text);
    if newline_pos > 1 then
      first_line := substring(new.text from 1 for newline_pos - 1);
      if right(first_line, 1) = '*'
        and substring(new.text from newline_pos for 2) <> E'\n\n' then
        new.text := substring(new.text from 1 for newline_pos)
          || E'\n'
          || substring(new.text from newline_pos + 1);
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.save_school_timetable(p_plan jsonb, p_revision integer, p_publish boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  current_row school_timetable;
  actor text;
  queued integer := 0;
  affected integer := 0;
  reachable integer := 0;
begin
  select lower(role) into actor from profiles where id=auth.uid() and is_active is not false;
  if actor is null or actor not in ('admin','superadmin') then raise exception 'Administrator access required'; end if;
  select * into current_row from school_timetable where id=1 for update;
  if current_row.revision<>p_revision then raise exception 'Another editor saved changes. Reload before saving.'; end if;
  if jsonb_typeof(p_plan->'days') is distinct from 'object' then raise exception 'Invalid timetable'; end if;
  if exists (
    select 1 from jsonb_each(p_plan->'days') d cross join lateral jsonb_array_elements(d.value) s
    where coalesce(s->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(s->>'end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or s->>'start'>=s->>'end'
       or (s->>'kind'='break' and coalesce(s->'lessons','{}')<>'{}'::jsonb)
  ) then raise exception 'Invalid slot times or break assignments'; end if;
  if exists (
    select 1 from jsonb_each(p_plan->'days') d cross join lateral jsonb_array_elements(d.value) s
    cross join lateral jsonb_each(coalesce(s->'lessons','{}')) l
    where not exists(select 1 from class_subjects cs where cs.class_id::text=l.key and cs.subject_id::text=l.value->>'subjectId')
      or jsonb_array_length(coalesce(l.value->'teacherIds','[]'))=0
      or exists(select 1 from jsonb_array_elements_text(l.value->'teacherIds') staff where not exists (
        select 1 from profiles p where p.id::text=staff and lower(p.role) in ('teacher','admin','superadmin') and p.is_active is not false
      ))
  ) then raise exception 'Each lecture must have a class subject and active staff'; end if;
  if actor='admin' and (
    (select coalesce(jsonb_object_agg(d.key, (select coalesce(jsonb_agg(s - 'lessons' order by ord),'[]') from jsonb_array_elements(d.value) with ordinality a(s,ord))),'{}') from jsonb_each(p_plan->'days') d)
    is distinct from
    (select coalesce(jsonb_object_agg(d.key, (select coalesce(jsonb_agg(s - 'lessons' order by ord),'[]') from jsonb_array_elements(d.value) with ordinality a(s,ord))),'{}') from jsonb_each(current_row.draft->'days') d)
  ) then raise exception 'Only superadmins may change day slots or timings'; end if;
  if p_publish then
    with old_schedule as (
      select teacher_id,jsonb_agg(detail order by detail::text) details from timetable_lessons(current_row.published) group by teacher_id
    ), new_schedule as (
      select teacher_id,jsonb_agg(detail order by detail::text) details from timetable_lessons(p_plan) group by teacher_id
    ), changed as (
      select coalesce(o.teacher_id,n.teacher_id) id from old_schedule o full join new_schedule n using(teacher_id) where o.details is distinct from n.details
    ), recipients as (
      select p.* from profiles p join changed c on c.id=p.id::text where p.is_active is not false
    ), inserted as (
      insert into messages(number,sent,text)
      select mobilenumber,false,format(
        E'*TEACHING TIMETABLE UPDATED*\n\nDear %s,\n\nYour teaching timetable has changed.\n\nPlease review the published weekly timetable at /timetable and download your updated teacher timetable.\n\nSchedule revision: %s\n\nDAR-E-ARQAM School',
        coalesce(name,'Teacher'),
        p_revision+1
      )
      from recipients where nullif(trim(mobilenumber),'') is not null returning 1
    ) select (select count(*) from inserted),(select count(*) from recipients),(select count(*) from recipients where nullif(trim(mobilenumber),'') is not null) into queued,affected,reachable;
  end if;
  update school_timetable set draft=p_plan, published=case when p_publish then p_plan else published end,
    published_at=case when p_publish then now() else published_at end,revision=revision+1,updated_at=now() where id=1;
  return jsonb_build_object('revision',p_revision+1,'queued',queued,'affected',affected,'reachable',reachable);
end $$;

with queued_timetable_messages as (
  select id, regexp_match(
    text,
    '^Dear (.*), your teaching timetable has changed[.] Please review the published weekly timetable at /timetable and download your updated teacher timetable[.] DAR-E-ARQAM School[.]( Schedule revision: [0-9]+)?$'
  ) as parts
  from public.messages
  where sent is not true
)
update public.messages as message
set text = format(
  E'*TEACHING TIMETABLE UPDATED*\n\nDear %s,\n\nYour teaching timetable has changed.\n\nPlease review the published weekly timetable at /timetable and download your updated teacher timetable.%s\n\nDAR-E-ARQAM School',
  queued.parts[1],
  case when queued.parts[2] is null then '' else E'\n\n' || ltrim(queued.parts[2]) end
)
from queued_timetable_messages as queued
where message.id = queued.id
  and queued.parts is not null;

update public.messages as message
set text = message.text
where message.sent is not true
  and exists (
    select 1
    from public.profiles as profile
    where profile.mobilenumber = message.number
      and lower(profile.role) in ('teacher', 'admin', 'superadmin')
      and profile.is_active is not false
  )
  and (
    message.text like 'Rechecking duty assigned%'
    or (
      left(message.text, 1) = '*'
      and position(E'\n' in message.text) > 0
      and substring(message.text from position(E'\n' in message.text) for 2) <> E'\n\n'
    )
  );
