import { useState } from 'react';
import Head from 'next/head';
import {
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock3,
  FileText,
  Loader2,
  LockKeyhole,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { accessMigrationPending } from '../utils/adminDataAccess';
import { PAGE_SHELL, SURFACE_FIELD, SURFACE_PANEL } from '../components/PageHeader';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';

const fmt = value =>
  new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const day = value =>
  new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
  });

const money = value =>
  `PKR ${new Intl.NumberFormat('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)}`;

export default function Datesheets() {
  const [das, setDas] = useState(''),
    [student, setStudent] = useState(null),
    [batches, setBatches] = useState([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  async function search() {
    if (!das.trim()) return setError('Enter your DAS number to view published datesheets.');
    setLoading(true);
    setError('');
    setStudent(null);
    setBatches([]);
    try {
      let { data: profile, error: studentError } = await supabase.rpc('lookup_public_student', {
        p_das: das.trim(),
        p_page: 'datesheets',
      });
      if (accessMigrationPending(studentError)) {
        ({ data: profile, error: studentError } = await supabase
          .from('active_students')
          .select('studentid,name,fathername,class_id,classes(name)')
          .eq('studentid', das.trim())
          .maybeSingle());
      }
      if (studentError) throw studentError;
      if (!profile) throw new Error('No active student was found with this DAS number.');
      const { data: active, error: batchError } = await supabase
        .from('datesheet_batches')
        .select(
          'id,title,exam_start_date,exam_end_date,invoice_start_date,invoice_end_date,datesheet_batch_classes!inner(class_id),datesheet_batch_tests(tests(id,class_id,subject,test_name,date))'
        )
        .eq('is_active', true)
        .eq('datesheet_batch_classes.class_id', profile.class_id)
        .order('exam_start_date');
      if (batchError) throw batchError;
      setStudent(profile);
      setBatches(
        (active || []).map(batch => ({
          ...batch,
          feeLoading: true,
          feeBreakdown: [],
          feeError: false,
          tests: (batch.datesheet_batch_tests || [])
            .map(row => row.tests)
            .filter(test => test && String(test.class_id) === String(profile.class_id))
            .sort((a, b) => a.date.localeCompare(b.date)),
        }))
      );
      await Promise.all(
        (active || []).map(async batch => {
          try {
            const { data: feeBreakdown, error: feeError } = await supabase.rpc(
              'lookup_public_datesheet_fee_breakdown',
              { p_das: das.trim(), p_batch_id: batch.id }
            );
            setBatches(previous =>
              previous.map(item =>
                item.id === batch.id
                  ? {
                      ...item,
                      feeLoading: false,
                      feeBreakdown: feeError ? [] : feeBreakdown || [],
                      feeError: Boolean(feeError),
                    }
                  : item
              )
            );
          } catch {
            setBatches(previous =>
              previous.map(item =>
                item.id === batch.id ? { ...item, feeLoading: false, feeError: true } : item
              )
            );
          }
        })
      );
    } catch (caught) {
      setError(caught.message || 'Unable to load datesheets.');
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <Head>
        <title>Datesheets | DAR-E-ARQAM</title>
      </Head>
      <main className={`${PAGE_SHELL} overflow-hidden px-4 py-8 font-sans sm:py-12`}>
        <div className="relative mx-auto max-w-5xl">
          <header className="mb-7 text-center sm:mb-10">
            <div
              className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl text-brand-foreground shadow-[0_12px_26px_-10px_hsl(var(--brand)/0.7)] ring-1 ring-inset ring-white/25"
              style={{
                backgroundImage:
                  'linear-gradient(145deg, hsl(var(--brand)), hsl(var(--brand-deep)))',
              }}
            >
              <CalendarDays className="h-8 w-8" />
            </div>
            <p className="text-xs font-bold uppercase tracking-[.26em] text-brand">
              DAR-E-ARQAM School
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-5xl">
              Exam datesheets
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
              Your child’s verified examination timetable, available as soon as the school publishes
              it.
            </p>
          </header>
          <section className={`${SURFACE_PANEL} overflow-hidden`}>
            <div className="border-b border-border/75 bg-muted/35 p-5 sm:p-7">
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-brand">
                <ShieldCheck className="h-4 w-4" /> Secure student lookup
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={das}
                    onChange={e => setDas(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && search()}
                    placeholder="Enter student DAS number"
                    className={`${SURFACE_FIELD} h-12 pl-11 pr-4 font-medium`}
                  />
                </div>
                <Button onClick={search} disabled={loading} size="lg" className="h-12 px-6">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'View timetable'}
                </Button>
              </div>
              {error && (
                <Alert variant="destructive" className="mt-4">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            </div>
            {student && (
              <div className="p-5 sm:p-7">
                <div className="relative overflow-hidden rounded-2xl border border-brand/25 bg-brand/[0.06] p-5 sm:p-6">
                  <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-lg font-bold text-brand-foreground shadow-sm">
                        {student.name?.slice(0, 1)?.toUpperCase()}
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[.18em] text-brand">
                          Verified student
                        </p>
                        <h2 className="mt-1 text-xl font-semibold text-foreground">
                          {student.name}
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {student.classes?.name || 'Class'}{' '}
                          <span className="mx-1.5 opacity-60">•</span> DAS {student.studentid}
                        </p>
                      </div>
                    </div>
                    <Badge variant="success" className="w-fit px-3 py-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Active record
                    </Badge>
                  </div>
                </div>
                {batches.length ? (
                  <div className="mt-7 space-y-6">
                    {batches.map(batch => (
                      <article
                        key={batch.id}
                        className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-surface"
                      >
                        <div
                          className="border-b border-white/10 px-5 py-5 text-brand-foreground sm:px-6"
                          style={{
                            backgroundImage:
                              'linear-gradient(135deg, hsl(var(--brand)) 0%, hsl(var(--brand-deep)) 100%)',
                          }}
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-xs font-bold uppercase tracking-[.18em] text-white/80">
                                Published examination
                              </p>
                              <h3 className="mt-1 text-xl font-semibold">{batch.title}</h3>
                            </div>
                            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm backdrop-blur-sm">
                              <div className="flex items-center gap-1.5 font-semibold">
                                <CalendarRange className="h-4 w-4" /> {fmt(batch.exam_start_date)} –{' '}
                                {fmt(batch.exam_end_date)}
                              </div>
                              <p className="mt-0.5 text-xs text-white/80">
                                {batch.tests.length} paper{batch.tests.length === 1 ? '' : 's'}{' '}
                                scheduled
                              </p>
                            </div>
                          </div>
                        </div>
                        {batch.tests.length ? (
                          <div className="overflow-x-auto">
                            <table className="data-table table-fixed text-xs">
                              <thead>
                                <tr>
                                  <th className="w-10 sm:w-14">#</th>
                                  <th>Subject / paper</th>
                                  <th className="w-28 text-right sm:w-32">Date</th>
                                  <th className="hidden w-32 text-right sm:table-cell">Day</th>
                                </tr>
                              </thead>
                              <tbody>
                                {batch.tests.map((test, index) => (
                                  <tr key={test.id}>
                                    <td className="font-bold tabular-nums text-brand">
                                      {String(index + 1).padStart(2, '0')}
                                    </td>
                                    <td>
                                      <p className="font-semibold text-foreground">
                                        {test.test_name || test.subject}
                                      </p>
                                      {test.test_name && test.subject && (
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                          {test.subject}
                                        </p>
                                      )}
                                    </td>
                                    <td className="text-right font-semibold text-foreground">
                                      <p>{fmt(test.date)}</p>
                                      <p className="mt-0.5 text-[10px] font-medium text-brand sm:hidden">
                                        {day(test.date)}
                                      </p>
                                    </td>
                                    <td className="hidden text-right font-medium text-brand sm:table-cell">
                                      {day(test.date)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="p-7 text-center text-sm text-muted-foreground">
                            The timetable is being finalised. Please check again shortly.
                          </div>
                        )}
                        <section className="border-t border-border bg-muted/35 px-5 py-5 sm:px-6">
                          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="text-sm font-semibold text-foreground">
                              Fee invoice breakdown
                            </h4>
                            <p className="text-xs text-muted-foreground">
                              Invoice period: {fmt(batch.invoice_start_date)} –{' '}
                              {fmt(batch.invoice_end_date)}
                            </p>
                          </div>
                          {batch.feeLoading ? (
                            <p className="text-xs text-muted-foreground">Loading fee details…</p>
                          ) : batch.feeError ? (
                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200">
                              Fee details could not be loaded. Please contact the school office.
                            </p>
                          ) : batch.feeBreakdown.length ? (
                            <div className="space-y-3">
                              {batch.feeBreakdown.map(invoice => (
                                <div
                                  key={invoice.id}
                                  className="overflow-hidden rounded-xl border border-border bg-card"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2.5">
                                    <p className="text-xs font-semibold text-foreground">
                                      Invoice · {fmt(invoice.invoice_date)}
                                    </p>
                                    <p className="text-xs font-bold tabular-nums text-foreground">
                                      {money(invoice.total_amount)}
                                    </p>
                                  </div>
                                  <div className="divide-y divide-border/70 px-3">
                                    {(invoice.items || []).length ? (
                                      invoice.items.map((item, index) => (
                                        <div
                                          key={`${invoice.id}-${item.fee_type}-${index}`}
                                          className="flex items-start justify-between gap-4 py-2 text-xs"
                                        >
                                          <span className="text-muted-foreground">
                                            {item.fee_type || 'Fee'}
                                          </span>
                                          <span className="shrink-0 tabular-nums text-foreground">
                                            {money(item.amount)}
                                          </span>
                                        </div>
                                      ))
                                    ) : (
                                      <p className="py-2 text-xs text-muted-foreground">
                                        No fee items recorded
                                      </p>
                                    )}
                                    <div className="flex justify-between gap-4 py-2 text-xs font-bold text-foreground">
                                      <span>Invoice total</span>
                                      <span className="tabular-nums">
                                        {money(invoice.total_amount)}
                                      </span>
                                    </div>
                                    {Number(invoice.paid_amount) !== 0 && (
                                      <>
                                        <div className="flex justify-between gap-4 py-2 text-xs text-emerald-700 dark:text-emerald-400">
                                          <span>Payments made against this invoice</span>
                                          <span className="shrink-0 tabular-nums">
                                            − {money(invoice.paid_amount)}
                                          </span>
                                        </div>
                                        <div className="flex justify-between gap-4 py-2 text-xs font-bold text-foreground">
                                          <span>
                                            {Number(invoice.remaining) < 0
                                              ? 'Credit on this invoice'
                                              : 'Amount remaining'}
                                          </span>
                                          <span className="tabular-nums">
                                            {money(Math.abs(Number(invoice.remaining)))}
                                          </span>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground">
                              No fee invoices were issued during this period.
                            </p>
                          )}
                        </section>
                        <div className="flex items-center gap-2 border-t border-border/70 bg-muted/40 px-5 py-3 text-xs text-muted-foreground sm:px-6">
                          <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Please arrive before
                          the reporting time with required stationery.
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="mt-7 rounded-2xl border border-dashed border-border bg-muted/30 p-10 text-center">
                    <LockKeyhole className="mx-auto h-8 w-8 text-muted-foreground" />
                    <h3 className="mt-4 font-semibold text-foreground">
                      No published datesheets yet
                    </h3>
                    <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                      The school has not activated an examination timetable for this class. It will
                      appear here as soon as it is published.
                    </p>
                  </div>
                )}
              </div>
            )}
            {!student && !loading && !error && (
              <div className="p-10 text-center text-muted-foreground">
                <FileText className="mx-auto h-9 w-9 opacity-70" />
                <p className="mt-3 text-sm">Enter a DAS number to view a published timetable.</p>
              </div>
            )}
          </section>
          <p className="mt-5 text-center text-xs text-muted-foreground">
            For examination queries, please contact the school office.
          </p>
        </div>
      </main>
    </>
  );
}
