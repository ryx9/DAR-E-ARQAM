import { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import Breadcrumbs from '../../components/Breadcrumbs';
import { useSchoolSession } from '../../utils/schoolSession';
import { getClassAccess } from '../../utils/classAccess';
import { supabase } from '../../utils/supabaseClient';
import { loadClassSubjects } from '../../utils/subjects';
import { timetableRows } from '../../utils/timetable.mjs';
import {
  buildAdminDailyRoundSheets,
  DAILY_ROUND_FORM_ROWS,
  DAILY_ROUND_MONTHLY_MARKS,
  DAILY_ROUND_TOTAL_MARKS,
  defaultAcademicSession,
  formatDisplayDate,
  isExcludedSubject,
  recalculateSheetTotals,
} from '../../utils/adminDailyRoundReport.mjs';
import { generateAdminDailyRoundPDF } from '../../utils/adminDailyRoundReportPDF';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Loader2,
  Sparkles,
} from 'lucide-react';

const panel =
  'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900/70 sm:p-5';
const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-foreground dark:border-slate-700 dark:bg-slate-950 [color-scheme:light] dark:[color-scheme:dark]';
const labelCls = 'grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300';

const dateInKarachi = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

function shiftMonthRange(todayIso, deltaMonths) {
  const [y, m] = todayIso.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const last = new Date(Date.UTC(y, m + deltaMonths, 0));
  return {
    start: first.toISOString().slice(0, 10),
    end: last.toISOString().slice(0, 10),
  };
}

async function fetchAllDailyRounds(start, end) {
  const rows = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    let query = supabase
      .from('daily_rounds')
      .select('*')
      .order('visit_date', { ascending: true })
      .order('created_at', { ascending: false })
      .order('id')
      .range(offset, offset + size - 1);
    if (start) query = query.gte('visit_date', start);
    if (end) query = query.lte('visit_date', end);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return rows;
}

export default function AdminAcademicReports() {
  const today = dateInKarachi();
  const monthStart = `${today.slice(0, 7)}-01`;
  const { access } = useSchoolSession();

  const [role, setRole] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [catalogue, setCatalogue] = useState({
    classes: [],
    classSubjects: {},
    subjects: [],
    lessons: [],
    priorVisits: [],
  });
  const [rangeVisits, setRangeVisits] = useState([]);
  const [filters, setFilters] = useState({
    startDate: monthStart,
    endDate: today,
    classId: '',
    session: defaultAcademicSession(today),
    observerName: '',
    defaultSection: '',
  });
  const [edits, setEdits] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [loadingVisits, setLoadingVisits] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const isAdmin = role === 'admin' || role === 'superadmin';

  useEffect(() => {
    if (access?.name && !filters.observerName) {
      setFilters(curr => (curr.observerName ? curr : { ...curr, observerName: access.name }));
    }
  }, [access?.name, filters.observerName]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const classAccess = await getClassAccess();
        if (!active) return;
        setRole(classAccess.role);
        if (!['admin', 'superadmin'].includes(classAccess.role || '')) {
          setAuthLoading(false);
          return;
        }

        const priorStartDate = new Date(`${today}T12:00:00Z`);
        priorStartDate.setUTCDate(priorStartDate.getUTCDate() - 120);
        const priorStart = priorStartDate.toISOString().slice(0, 10);

        const [classesRes, classSubjectsMap, subjectsRes, timetableRes, priorRes] =
          await Promise.all([
            supabase.from('classes').select('id, name').order('id'),
            loadClassSubjects(),
            supabase.from('subjects').select('id, name').order('name'),
            supabase.from('school_timetable').select('published').eq('id', 1).maybeSingle(),
            supabase
              .from('daily_rounds')
              .select('id, class_id, visit_date, subject, score, ratings')
              .gte('visit_date', priorStart)
              .order('visit_date', { ascending: false })
              .limit(600),
          ]);

        if (classesRes.error) throw classesRes.error;
        if (subjectsRes.error) throw subjectsRes.error;
        if (timetableRes.error) throw timetableRes.error;
        if (priorRes.error) throw priorRes.error;
        if (!active) return;

        setCatalogue({
          classes: classesRes.data || [],
          classSubjects: classSubjectsMap || {},
          subjects: (subjectsRes.data || []).filter(s => !isExcludedSubject(s.name)),
          lessons: timetableRows(timetableRes.data?.published),
          priorVisits: priorRes.data || [],
        });
      } catch (issue) {
        if (active) setError(issue.message || 'Failed to load academic report catalogue.');
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [today]);

  useEffect(() => {
    if (!isAdmin) return;
    if (!filters.startDate || !filters.endDate || filters.startDate > filters.endDate) {
      setRangeVisits([]);
      return;
    }
    let active = true;
    setLoadingVisits(true);
    setError('');
    void (async () => {
      try {
        const data = await fetchAllDailyRounds(filters.startDate, filters.endDate);
        if (!active) return;
        setRangeVisits(data);
        setEdits({});
      } catch (issue) {
        if (active) setError(issue.message || 'Failed to load daily rounds for date range.');
      } finally {
        if (active) setLoadingVisits(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isAdmin, filters.startDate, filters.endDate]);

  const invalidRange =
    !filters.startDate || !filters.endDate || filters.startDate > filters.endDate;

  const baseSheets = useMemo(() => {
    if (invalidRange || !catalogue.classes.length) return [];
    const targetClasses = filters.classId
      ? catalogue.classes.filter(c => String(c.id) === String(filters.classId))
      : catalogue.classes;
    return buildAdminDailyRoundSheets({
      classes: targetClasses,
      visits: rangeVisits,
      priorVisits: catalogue.priorVisits,
      classSubjects: catalogue.classSubjects,
      timetableLessons: catalogue.lessons,
      subjectsCatalog: catalogue.subjects,
      startDate: filters.startDate,
      endDate: filters.endDate,
      session: filters.session,
      observerName: filters.observerName,
      defaultSection: filters.defaultSection,
    });
  }, [
    invalidRange,
    catalogue,
    filters.classId,
    filters.startDate,
    filters.endDate,
    filters.session,
    filters.observerName,
    filters.defaultSection,
    rangeVisits,
  ]);

  const sheets = useMemo(
    () =>
      baseSheets.map(sheet => {
        const override = edits[sheet.id];
        return override ? recalculateSheetTotals(override) : sheet;
      }),
    [baseSheets, edits]
  );

  const summary = useMemo(() => {
    let recorded = 0;
    let extrapolated = 0;
    let totalScore = 0;
    let totalWeeks = 0;
    for (const s of sheets) {
      for (const w of s.weeks) {
        if (!w) continue;
        totalWeeks += 1;
        totalScore += w.weekTotal;
        if (w.source === 'recorded') recorded += 1;
        else extrapolated += 1;
      }
    }
    return {
      sheetsCount: sheets.length,
      classesCount: new Set(sheets.map(s => String(s.classId))).size,
      totalWeeks,
      recorded,
      extrapolated,
      avgWeekScore: totalWeeks ? (totalScore / totalWeeks).toFixed(1) : '—',
    };
  }, [sheets]);

  function updateWeekField(sheetId, weekIndex, updater) {
    setEdits(prev => {
      const base = prev[sheetId] || baseSheets.find(s => s.id === sheetId);
      if (!base) return prev;
      const next = {
        ...base,
        weeks: base.weeks.map((w, idx) => (idx === weekIndex && w ? updater(w) : w)),
      };
      return { ...prev, [sheetId]: recalculateSheetTotals(next) };
    });
  }

  async function handleExportPDF(targetSheets, filenameSuffix = '') {
    if (!targetSheets.length || exporting) return;
    setExporting(true);
    setError('');
    try {
      const suffix = filenameSuffix ? `-${filenameSuffix}` : '';
      await generateAdminDailyRoundPDF(targetSheets, {
        filename: `daily-round-report${suffix}-${filters.startDate}-to-${filters.endDate}.pdf`,
      });
    } catch (issue) {
      setError(issue.message || 'Unable to generate PDF.');
    } finally {
      setExporting(false);
    }
  }

  const applyPreset = preset => {
    if (preset === 'this-month') {
      setFilters(c => ({ ...c, startDate: monthStart, endDate: today }));
    } else if (preset === 'week-1') {
      setFilters(c => ({
        ...c,
        startDate: monthStart,
        endDate: `${today.slice(0, 7)}-07`,
      }));
    } else if (preset === 'full-month') {
      const { start, end } = shiftMonthRange(today, 0);
      setFilters(c => ({ ...c, startDate: start, endDate: end }));
    } else if (preset === 'last-month') {
      const { start, end } = shiftMonthRange(today, -1);
      setFilters(c => ({ ...c, startDate: start, endDate: end }));
    }
  };

  return (
    <>
      <Head>
        <title>Admin Academic Reports | DAR-E-ARQAM</title>
      </Head>
      <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 text-foreground dark:from-slate-900 dark:to-slate-950">
        <Navbar />
        <main className="mx-auto max-w-7xl space-y-5 px-4 pb-14 pt-6 sm:px-6">
          <Breadcrumbs
            items={[
              { label: 'Admin Dashboard', href: '/admin' },
              { label: 'Admin Academic Reports', href: '/admin/academic-reports' },
            ]}
          />

          <header className={`${panel} flex flex-wrap items-center justify-between gap-4`}>
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/20">
                <FileSpreadsheet className="h-6 w-6" />
              </span>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">Admin Academic Reports</h1>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  HR Daily Round Report generator — one weekly visit per class across all classes,
                  formatted to the official HR sheet.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/daily-rounds"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Open Daily Rounds log
              </Link>
              {isAdmin && (
                <button
                  type="button"
                  disabled={exporting || loadingVisits || !sheets.length}
                  onClick={() => handleExportPDF(sheets)}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Download HR Daily Round PDF ({sheets.length}{' '}
                  {sheets.length === 1 ? 'page' : 'pages'})
                </button>
              )}
            </div>
          </header>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </p>
          )}

          {authLoading ? (
            <div className={panel}>
              <p role="status" className="text-sm text-muted-foreground">
                Loading Admin Academic Reports…
              </p>
            </div>
          ) : !isAdmin ? (
            <div className={panel}>
              <p className="text-sm text-muted-foreground">
                Admin Academic Reports is restricted to school administrators.
              </p>
            </div>
          ) : (
            <>
              {/* Configuration & Date Range Section */}
              <section className={panel + ' space-y-4'} aria-label="Daily Round Report settings">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                    <h2 className="text-base font-bold">
                      HR Daily Round Report (Weekly Extrapolated)
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      ['this-month', 'This month (to date)'],
                      ['week-1', 'Week 1 only'],
                      ['full-month', 'Full month'],
                      ['last-month', 'Last month'],
                    ].map(([id, text]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => applyPreset(id)}
                        className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-indigo-500 hover:text-indigo-600 dark:border-slate-700 dark:text-slate-300"
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <label className={labelCls}>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> From
                    </span>
                    <input
                      type="date"
                      className={field}
                      value={filters.startDate}
                      onChange={e => setFilters(curr => ({ ...curr, startDate: e.target.value }))}
                    />
                  </label>
                  <label className={labelCls}>
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> To
                    </span>
                    <input
                      type="date"
                      className={field}
                      value={filters.endDate}
                      onChange={e =>
                        setFilters(curr => ({
                          ...curr,
                          endDate: e.target.value,
                          session: defaultAcademicSession(e.target.value),
                        }))
                      }
                    />
                  </label>
                  <label className={labelCls}>
                    Class
                    <select
                      className={field}
                      value={filters.classId}
                      onChange={e => setFilters(curr => ({ ...curr, classId: e.target.value }))}
                    >
                      <option value="">All classes ({catalogue.classes.length})</option>
                      {catalogue.classes.map(cls => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={labelCls}>
                    Session
                    <input
                      type="text"
                      className={field}
                      value={filters.session}
                      placeholder="2026-2027"
                      onChange={e => setFilters(curr => ({ ...curr, session: e.target.value }))}
                    />
                  </label>
                  <label className={labelCls}>
                    Observer Name
                    <input
                      type="text"
                      className={field}
                      value={filters.observerName}
                      placeholder="Visitor / Principal name"
                      onChange={e =>
                        setFilters(curr => ({ ...curr, observerName: e.target.value }))
                      }
                    />
                  </label>
                  <label className={labelCls}>
                    Default Section
                    <input
                      type="text"
                      className={field}
                      value={filters.defaultSection}
                      placeholder="Optional (e.g. A)"
                      onChange={e =>
                        setFilters(curr => ({ ...curr, defaultSection: e.target.value }))
                      }
                    />
                  </label>
                </div>

                {invalidRange && (
                  <p className="text-sm font-medium text-red-600 dark:text-red-400">
                    Choose a valid date range where From is on or before To.
                  </p>
                )}

                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  Records one visit per week per class inside the selected range. Existing Daily
                  Rounds are mapped optimistically; missing weeks are extrapolated optimistically
                  using assigned class subjects (excluding SVT).
                </p>
              </section>

              {/* Summary Strip */}
              {!invalidRange && (
                <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
                  {[
                    ['Classes Covered', summary.classesCount],
                    ['PDF Pages / Sheets', summary.sheetsCount],
                    ['Recorded Weeks', summary.recorded],
                    ['Extrapolated Weeks', summary.extrapolated],
                    ['Avg Weekly Score', `${summary.avgWeekScore} / ${DAILY_ROUND_TOTAL_MARKS}`],
                  ].map(([title, val]) => (
                    <div key={title} className={panel + ' py-3'}>
                      <div className="text-xs font-semibold text-muted-foreground">{title}</div>
                      <div className="mt-1 text-xl font-extrabold">{val}</div>
                    </div>
                  ))}
                </section>
              )}

              {/* Class Sheets List */}
              {loadingVisits ? (
                <div className={panel}>
                  <p role="status" className="text-sm text-muted-foreground">
                    Fetching daily round records and building class sheets…
                  </p>
                </div>
              ) : sheets.length === 0 ? (
                <div className={panel}>
                  <p className="text-sm text-muted-foreground">
                    No classes or valid weeks found for the selected date range.
                  </p>
                </div>
              ) : (
                <section className="space-y-3" aria-label="Generated class round sheets">
                  {sheets.map(sheet => {
                    const isOpen = expandedId === sheet.id;
                    return (
                      <article key={sheet.id} className={panel + ' space-y-3'}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-bold">{sheet.className}</h3>
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {sheet.fullMonthLabel}
                              </span>
                              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                Obtained: {sheet.obtainedMarksTotal} /{' '}
                                {sheet.activeWeeksCount < 4
                                  ? sheet.activeMarksPossible
                                  : DAILY_ROUND_MONTHLY_MARKS}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {sheet.activeWeeksCount}{' '}
                              {sheet.activeWeeksCount === 1 ? 'weekly entry' : 'weekly entries'} ·
                              Subjects pool: {sheet.availableSubjects.join(', ')}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isOpen ? null : sheet.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                            >
                              {isOpen ? (
                                <>
                                  Hide details <ChevronUp className="h-3.5 w-3.5" />
                                </>
                              ) : (
                                <>
                                  Preview & edit 27 criteria <ChevronDown className="h-3.5 w-3.5" />
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={exporting}
                              onClick={() =>
                                handleExportPDF([sheet], `class-${sheet.classId}-${sheet.monthKey}`)
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </button>
                          </div>
                        </div>

                        {/* Weekly summary pills */}
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          {sheet.weeks.map((wk, idx) =>
                            wk ? (
                              <div
                                key={idx}
                                className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold">Week {idx + 1}</span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      wk.source === 'recorded'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                    }`}
                                  >
                                    {wk.source === 'recorded' ? 'Recorded' : 'Extrapolated'}
                                  </span>
                                </div>
                                <div className="mt-1.5 space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Date</span>
                                    <input
                                      type="date"
                                      value={wk.visitDate}
                                      onChange={e => {
                                        const val = e.target.value;
                                        updateWeekField(sheet.id, idx, cur => ({
                                          ...cur,
                                          visitDate: val,
                                          visitDateDisplay: formatDisplayDate(val),
                                        }));
                                      }}
                                      className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                    />
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-muted-foreground">Subject</span>
                                    <select
                                      value={wk.subject}
                                      onChange={e => {
                                        const val = e.target.value;
                                        updateWeekField(sheet.id, idx, cur => ({
                                          ...cur,
                                          subject: val,
                                        }));
                                      }}
                                      className="max-w-[140px] rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                    >
                                      {!sheet.availableSubjects.includes(wk.subject) &&
                                        !isExcludedSubject(wk.subject) && (
                                          <option value={wk.subject}>{wk.subject}</option>
                                        )}
                                      {sheet.availableSubjects.map(sub => (
                                        <option key={sub} value={sub}>
                                          {sub}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateWeekField(sheet.id, idx, cur => ({
                                          ...cur,
                                          modelLecture: !cur.modelLecture,
                                        }))
                                      }
                                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                        wk.modelLecture
                                          ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200'
                                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                      }`}
                                    >
                                      {wk.modelLecture && <Check className="h-3 w-3" />}
                                      Model lecture: {wk.modelLecture ? 'Yes' : 'No'}
                                    </button>
                                    <span className="font-bold">
                                      {wk.weekTotal} / {DAILY_ROUND_TOTAL_MARKS}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div
                                key={idx}
                                className="flex items-center justify-center rounded-xl border border-dashed border-slate-200 p-2.5 text-xs text-muted-foreground dark:border-slate-800"
                              >
                                Week {idx + 1} · Blank (outside range)
                              </div>
                            )
                          )}
                        </div>

                        {/* Expandable 27-field grid */}
                        {isOpen && (
                          <div className="overflow-x-auto pt-2">
                            <table className="w-full border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-900 text-white dark:bg-slate-800">
                                  <th className="border border-slate-700 px-2 py-1.5 text-left">
                                    Category
                                  </th>
                                  <th className="border border-slate-700 px-2 py-1.5 text-left">
                                    Objectives
                                  </th>
                                  <th className="border border-slate-700 px-2 py-1.5 text-center">
                                    Marks
                                  </th>
                                  {[0, 1, 2, 3].map(wIdx => (
                                    <th
                                      key={wIdx}
                                      className="border border-slate-700 px-2 py-1.5 text-center"
                                    >
                                      O.M (W{wIdx + 1})
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {DAILY_ROUND_FORM_ROWS.map(row => (
                                  <tr
                                    key={row.key}
                                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                                  >
                                    <td className="border border-slate-200 px-2 py-1 font-semibold text-muted-foreground dark:border-slate-800">
                                      {row.category}
                                    </td>
                                    <td className="border border-slate-200 px-2 py-1 dark:border-slate-800">
                                      {row.label}
                                    </td>
                                    <td className="border border-slate-200 px-2 py-1 text-center font-semibold dark:border-slate-800">
                                      {row.maxMarks}
                                    </td>
                                    {sheet.weeks.map((wk, wIdx) => (
                                      <td
                                        key={wIdx}
                                        className="border border-slate-200 px-1.5 py-1 text-center dark:border-slate-800"
                                      >
                                        {wk ? (
                                          <select
                                            aria-label={`${row.label} week ${wIdx + 1}`}
                                            value={wk.marksByKey[row.key]}
                                            onChange={e => {
                                              const val = Number(e.target.value);
                                              updateWeekField(sheet.id, wIdx, cur => ({
                                                ...cur,
                                                marksByKey: {
                                                  ...cur.marksByKey,
                                                  [row.key]: val,
                                                },
                                              }));
                                            }}
                                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-center text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                                          >
                                            {Array.from(
                                              { length: row.maxMarks + 1 },
                                              (_, n) => n
                                            ).map(n => (
                                              <option key={n} value={n}>
                                                {n}
                                              </option>
                                            ))}
                                          </select>
                                        ) : (
                                          <span className="text-muted-foreground">—</span>
                                        )}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                                <tr className="bg-slate-100 font-bold dark:bg-slate-800">
                                  <td
                                    colSpan={2}
                                    className="border border-slate-200 px-2 py-1.5 text-center dark:border-slate-700"
                                  >
                                    Total
                                  </td>
                                  <td className="border border-slate-200 px-2 py-1.5 text-center dark:border-slate-700">
                                    {DAILY_ROUND_TOTAL_MARKS}
                                  </td>
                                  {sheet.weeks.map((wk, wIdx) => (
                                    <td
                                      key={wIdx}
                                      className="border border-slate-200 px-2 py-1.5 text-center dark:border-slate-700"
                                    >
                                      {wk ? wk.weekTotal : '—'}
                                    </td>
                                  ))}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </>
  );
}
