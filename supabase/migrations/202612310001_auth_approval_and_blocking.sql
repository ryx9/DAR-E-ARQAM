-- Standardize account approval (pending vs active vs blocked) and fail-closed
-- active-user enforcement for registration and user blocking.

-- 1. Ensure profiles.is_active is non-null and defaults to FALSE so newly
--    registered users cannot use the app until a superadmin approves them.
update public.profiles
set is_active = false
where is_active is null;

alter table public.profiles
  alter column is_active set not null,
  alter column is_active set default false;

-- 2. Add explicit account_status + approval audit columns.
alter table public.profiles
  add column if not exists account_status text,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

-- Backfill existing profiles: currently active -> 'active', inactive -> 'blocked'.
update public.profiles
set
  account_status = case when is_active then 'active' else 'blocked' end,
  approved_at = case when is_active then coalesce(approved_at, now()) else approved_at end
where account_status is null;

alter table public.profiles
  alter column account_status set not null,
  alter column account_status set default 'pending';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_account_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_account_status_check
      check (account_status in ('pending', 'active', 'blocked'));
  end if;
end $$;

-- 3. Keep is_active and account_status strictly synchronized on every write.
create or replace function public.sync_profile_account_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.account_status is not null and new.account_status in ('pending', 'active', 'blocked') then
      new.is_active := (new.account_status = 'active');
    elsif new.is_active is true then
      new.account_status := 'active';
    else
      new.is_active := false;
      new.account_status := 'pending';
    end if;

    if new.account_status = 'active' and new.approved_at is null then
      new.approved_at := now();
    end if;
    return new;
  end if;

  -- UPDATE
  if new.account_status is distinct from old.account_status then
    new.is_active := (new.account_status = 'active');
  elsif new.is_active is distinct from old.is_active then
    new.account_status := case when new.is_active is true then 'active' else 'blocked' end;
  else
    -- Keep invariant even if neither changed explicitly
    new.is_active := (new.account_status = 'active');
  end if;

  if new.account_status = 'active' and old.account_status is distinct from 'active' then
    new.approved_at := coalesce(new.approved_at, now());
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_profile_account_status on public.profiles;
create trigger trg_sync_profile_account_status
  before insert or update on public.profiles
  for each row execute function public.sync_profile_account_status();

-- 4. Update auth.users signup trigger so every new self-registered user starts
--    as a pending, inactive teacher awaiting superadmin approval.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'name', '')), '');
  v_mobile text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'mobilenumber', '')), '');
begin
  insert into public.profiles (id, email, role, name, mobilenumber, is_active, account_status)
  values (new.id, new.email, 'teacher', v_name, v_mobile, false, 'pending')
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 5. Fail-closed active-user helper (security definer avoids RLS recursion).
create or replace function public.is_active_school_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active is true
      and p.account_status = 'active'
  );
$$;
revoke execute on function public.is_active_school_user() from public, anon;
grant execute on function public.is_active_school_user() to authenticated;

-- 6. Tighten profiles SELECT policy: pending/blocked users can only see their own
--    row, while active staff can read profiles as required by existing screens.
drop policy if exists "Allow authenticated users to read profiles" on public.profiles;
create policy "Allow active users to read profiles" on public.profiles
  for select to authenticated
  using (id = auth.uid() or (select public.is_active_school_user()));

-- 7. Tighten core auth/access RPCs to be strictly fail-closed (is_active is true)
--    and expose account_status in current_school_access().
create or replace function public.daily_rounds_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(role)
  from public.profiles
  where id = auth.uid()
    and is_active is true
    and account_status = 'active';
$$;

create or replace function public.school_data_allowed(p_domain text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select p.is_active is true
      and p.account_status = 'active'
      and case p_domain
        when 'fees' then lower(p.role) is distinct from 'admin' or p.admin_fee_access
        when 'students' then lower(p.role) is distinct from 'admin' or p.admin_student_access
        else false
      end
    from public.profiles p
    where p.id = auth.uid()
  ), false);
$$;

create or replace function public.current_school_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'role', lower(p.role),
    'name', p.name,
    'is_active', p.is_active,
    'account_status', p.account_status,
    'admin_operations_access', p.admin_operations_access,
    'admin_fee_access', p.admin_fee_access,
    'admin_student_access', p.admin_student_access,
    'admin_academics_access', p.admin_academics_access,
    'admin_communication_access', p.admin_communication_access,
    'admin_staff_access', p.admin_staff_access,
    'admin_page_access', p.admin_page_access
  )
  from public.profiles p
  where p.id = auth.uid();
$$;
revoke execute on function public.current_school_access() from public, anon;
grant execute on function public.current_school_access() to authenticated;
