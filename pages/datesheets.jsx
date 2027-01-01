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
      <main className="min-h-screen overflow-hidden px-4 py-8 text-foreground sm:py-12">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_12%_0%,rgba(199,210,254,.72),transparent_30%),radial-gradient(circle_at_88%_8%,rgba(204,251,241,.62),transparent_25%),linear-gradient(180deg,#fbfcff,#f4f6ff_55%,#eef2ff)] dark:hidden" />
        <div className="relative mx-auto max-w-5xl">
          <header className="mb-7 text-center sm:mb-10">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-[1.35rem] bg-indigo-600 text-white shadow-xl shadow-indigo-500/25">
              <CalendarDays className="h-8 w-8" />
            </div>
            <p className="text-xs font-bold uppercase tracking-[.28em] text-indigo-600 dark:text-indigo-400">
              DAR-E-ARQAM School
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-5xl">Exam datesheets</h1>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground sm:text-base">
              Your child’s verified examination timetable, available as soon as the school publishes
              it.
            </p>
          </header>
          <section className="overflow-hidden rounded-[2rem] border border-border/80 bg-card/95 shadow-xl shadow-indigo-950/10 backdrop-blur dark:shadow-black/40">
            <div className="bg-gradient-to-r from-indigo-50 via-white to-teal-50 p-5 sm:p-7 dark:from-indigo-950/40 dark:via-slate-900/60 dark:to-teal-950/30">
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-indigo-700 dark:text-indigo-300">
                <ShieldCheck className="h-4 w-4" /> Secure student lookup
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-4 top-3.5 h-5 w-5 text-muted-foreground" />
                  <input
                    value={das}
                    onChange={e => setDas(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && search()}
                    placeholder="Enter student DAS number"
                    className="h-12 w-full rounded-xl border border-input bg-background pl-11 pr-4 text-sm font-medium text-foreground outline-none transition placeholder:font-normal placeholder:text-muted-foreground focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/20"
                  />
                </div>
                <button
                  onClick={search}
                  disabled={loading}
                  className="inline-flex h-12 items-center justify-center rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:-translate-y-0.5 hover:bg-indigo-700 disabled:translate-y-0 disabled:opacity-60"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'View timetable'}
                </button>
              </div>
              {error && (
                <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200">
                  {error}
                </p>
              )}
            </div>
            {student && (
              <div className="p-5 sm:p-7">
                <div className="relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-white to-indigo-50 p-5 shadow-sm sm:p-6 dark:border-indigo-500/25 dark:from-slate-900/80 dark:to-indigo-950/40">
                  <div className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-indigo-200/60 blur-2xl dark:bg-indigo-500/20" />
                  <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white shadow-lg shadow-indigo-500/25">
                        {student.name?.slice(0, 1)?.toUpperCase()}
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[.18em] text-indigo-600 dark:text-indigo-400">
                          Verified student
                        </p>
                        <h2 className="mt-1 text-xl font-semibold text-foreground">{student.name}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {student.classes?.name || 'Class'}{' '}
                          <span className="mx-1.5 opacity-60">•</span> DAS {student.studentid}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Active record
                    </span>
                  </div>
                </div>
                {batches.length ? (
                  <div className="mt-7 space-y-6">
                    {batches.map(batch => (
                      <article
                        key={batch.id}
                        className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
                      >
                        <div className="border-b border-indigo-100 bg-gradient-to-r from-indigo-600 via-indigo-600 to-violet-600 px-5 py-5 text-white sm:px-6">
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-200">
                                Published examination
                              </p>
                              <h3 className="mt-1 text-xl font-semibold">{batch.title}</h3>
                            </div>
                            <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm">
                              <div className="flex items-center gap-1.5 font-semibold">
                                <CalendarRange className="h-4 w-4" /> {fmt(batch.exam_start_date)} –{' '}
                                {fmt(batch.exam_end_date)}
                              </div>
                              <p className="mt-0.5 text-xs text-indigo-100">
                                {batch.tests.length} paper{batch.tests.length === 1 ? '' : 's'}{' '}
                                scheduled
                              </p>
                            </div>
                          </div>
                        </div>
                        {batch.tests.length ? (
                          <div className="overflow-x-auto">
                            <table className="w-full table-fixed text-xs">
                              <thead className="bg-muted/60 text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">
                                <tr>
                                  <th className="w-10 px-3 py-3 text-left sm:w-14 sm:px-6">#</th>
                                  <th className="px-2.5 py-3 text-left sm:px-3">Subject / paper</th>
                                  <th className="w-28 px-2.5 py-3 text-right sm:w-32 sm:px-3">
                                    Date
                                  </th>
                                  <th className="hidden w-32 px-5 py-3 text-right sm:table-cell sm:px-6">
                                    Day
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/70">
                                {batch.tests.map((test, index) => (
                                  <tr
                                    key={test.id}
                                    className={
                                      index % 2 === 0
                                        ? 'bg-card hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10'
                                        : 'bg-muted/30 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10'
                                    }
                                  >
                                    <td className="px-3 py-3.5 font-bold tabular-nums text-indigo-600 dark:text-indigo-400 sm:px-6">
                                      {String(index + 1).padStart(2, '0')}
                                    </td>
                                    <td className="px-2.5 py-3.5 sm:px-3">
                                      <p className="font-semibold text-foreground">
                                        {test.test_name || test.subject}
                                      </p>
                                      {test.test_name && test.subject && (
                                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                                          {test.subject}
                                        </p>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-3.5 text-right font-semibold text-foreground sm:px-3">
                                      <p>{fmt(test.date)}</p>
                                      <p className="mt-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 sm:hidden">
                                        {day(test.date)}
                                      </p>
                                    </td>
                                    <td className="hidden px-5 py-3.5 text-right font-medium text-indigo-600 dark:text-indigo-400 sm:table-cell sm:px-6">
                                      {day(test.date)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="p-7 text-center text-sm text-slate-500">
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
