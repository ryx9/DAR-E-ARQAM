create or replace function public.lookup_public_datesheet_fee_breakdown(p_das text, p_batch_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', invoice.id,
        'invoice_date', invoice.invoice_date,
        'total_amount', invoice.total_amount,
        'paid_amount', coalesce(payments.paid_amount, 0),
        'remaining', invoice.total_amount - coalesce(payments.paid_amount, 0),
        'items', coalesce(details.items, '[]'::jsonb)
      )
      order by invoice.invoice_date, invoice.id
    ),
    '[]'::jsonb
  )
  from public.fee_invoices invoice
  join public.students student
    on student.studentid = invoice.student_id
    and student.status = 'active'
  join public.datesheet_batches batch
    on batch.id = p_batch_id
    and batch.is_active
  join public.datesheet_batch_classes batch_class
    on batch_class.batch_id = batch.id
    and batch_class.class_id = student.class_id
  left join lateral (
    select jsonb_agg(
      jsonb_build_object('fee_type', detail.fee_type, 'amount', detail.amount)
      order by detail.id
    ) as items
    from public.fee_invoice_details detail
    where detail.invoice_id = invoice.id
  ) details on true
  left join lateral (
    select sum(payment.amount) as paid_amount
    from public.fee_payments payment
    where payment.invoice_id = invoice.id
  ) payments on true
  where student.studentid = btrim(p_das)
    and invoice.invoice_date between batch.invoice_start_date and batch.invoice_end_date
    and invoice.status <> 'expired'
    and (
      auth.uid() is null
      or (
        public.school_data_allowed('students')
        and public.school_data_allowed('fees')
      )
    )
$$;

revoke all on function public.lookup_public_datesheet_fee_breakdown(text, bigint) from public;
grant execute on function public.lookup_public_datesheet_fee_breakdown(text, bigint) to anon, authenticated;
