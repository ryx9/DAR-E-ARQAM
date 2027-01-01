-- Companion view to public.staff_advances_with_emails used by AdvanceManagement
-- to list repayment history along with the email of the staff member who recorded it.

create or replace view public.staff_advance_payments_with_emails as
select
  p.id,
  p.advance_id,
  p.amount,
  p.paid_at,
  p.added_by,
  u.email as added_by_email
from public.staff_advance_payments p
left join auth.users u on u.id = p.added_by;

revoke all on public.staff_advance_payments_with_emails from public, anon;
grant select on public.staff_advance_payments_with_emails to authenticated, service_role;

notify pgrst, 'reload schema';
