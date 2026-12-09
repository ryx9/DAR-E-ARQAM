import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Printer,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  FORM_METRIC_FIELDS,
  MATERIAL_LABELS,
  QUALITY_FIELDS,
  buildDailyActivitySeries,
  formatDayHeading,
  formatPktTime,
  groupLogsByDay,
  pktDate,
  shiftIsoDate,
  summarizeDutyProgress,
} from '../utils/recheckingProgress.mjs';

const ENTRY_STYLE = {
  progress: {
    label: 'Partial progress',
    pill: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200',
  },
  completed: {
    label: 'Completed',
    pill: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  },
  returned: {
    label: 'Returned',
    pill: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
  },
};

const RANGE_OPTIONS = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['7d', 'Last 7 days'],
  ['14d', 'Last 14 days'],
  ['30d', 'Last 30 days'],
  ['all', 'All time'],
];

export default function RecheckingDailyLog({
  progressLogs,
  studentEntries = [],
  duties,
  classes,
  staff,
  canManage,
  onSelectDuty,
}) {
  const today = pktDate();
  const yesterday = shiftIsoDate(today, -1);

  const [range, setRange] = useState('14d');
  const [exactDate, setExactDate] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const dutiesById = useMemo(() => new Map(duties.map(d => [d.id, d])), [duties]);

  const progressByDuty = useMemo(() => {
    const map = new Map();
    for (const d of duties) {
      map.set(d.id, summarizeDutyProgress(d, progressLogs, studentEntries));
    }
    return map;
  }, [duties, progressLogs, studentEntries]);

  // Base logs filtered by actor/class/type (used for the 14-day chart so clicking a day bar stays contextual)
  const scopedLogs = useMemo(() => {
    return progressLogs.filter(log => {
      const duty = dutiesById.get(log.duty_id);
      if (actorFilter && String(log.actor_id) !== actorFilter) return false;
      if (classFilter && (!duty || String(duty.class_id) !== classFilter)) return false;
      if (typeFilter !== 'all' && (!duty || duty.duty_type !== typeFilter)) return false;
      return true;
    });
  }, [progressLogs, dutiesById, actorFilter, classFilter, typeFilter]);

  const activitySeries = useMemo(
    () => buildDailyActivitySeries(scopedLogs, today, 14),
    [scopedLogs, today]
  );

  const maxSeriesItems = useMemo(
    () => Math.max(1, ...activitySeries.map(d => d.totalItems)),
    [activitySeries]
  );

  const filteredLogs = useMemo(() => {
    return scopedLogs.filter(log => {
      const d = log.worked_on || '';
      if (exactDate) return d === exactDate;
      if (range === 'today') return d === today;
      if (range === 'yesterday') return d === yesterday;
      if (range === '7d') return d >= shiftIsoDate(today, -6) && d <= today;
      if (range === '14d') return d >= shiftIsoDate(today, -13) && d <= today;
      if (range === '30d') return d >= shiftIsoDate(today, -29) && d <= today;
      return true;
    });
  }, [scopedLogs, exactDate, range, today, yesterday]);

  const days = useMemo(
    () => groupLogsByDay(filteredLogs, dutiesById, staff),
    [filteredLogs, dutiesById, staff]
  );

  const summary = useMemo(() => {
    let totalItems = 0;
    let partialEntries = 0;
    let completedEntries = 0;
    let returnedEntries = 0;
    const actors = new Set();
    for (const day of days) {
      totalItems += day.totalItems;
      partialEntries += day.partialEntries;
      completedEntries += day.completedEntries;
      returnedEntries += day.returnedEntries;
      for (const r of day.recheckers) actors.add(r.id);
    }
    return {
      totalItems,
      totalEntries: filteredLogs.length,
      partialEntries,
      completedEntries,
      returnedEntries,
      activeDays: days.length,
      activeRecheckers: actors.size,
    };
  }, [days, filteredLogs.length]);

  const actorOptions = useMemo(() => {
    const ids = new Set(progressLogs.map(l => String(l.actor_id)));
    return [...ids]
      .map(id => ({ id, name: staff.get(id) || 'Staff member' }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [progressLogs, staff]);

  const classOptions = useMemo(() => {
    return [...classes.entries()].map(([id, name]) => ({ id, name }));
  }, [classes]);

  return (
    <div className="space-y-5">
      {/* Header & Filters Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-indigo-600 dark:text-indigo-400">
              Daily activity tracker
            </p>
            <h2 className="mt-1 text-xl font-bold">Work done each day</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Track partial progress updates, completions, and exact item counts logged by
              recheckers day by day.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Printer className="h-3.5 w-3.5" />
            Print log
          </button>
        </div>

        {/* Filter Controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {RANGE_OPTIONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setExactDate('');
                setRange(id);
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                !exactDate && range === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}

          <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-900">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="date"
              aria-label="Jump to specific date"
              value={exactDate}
              max={today}
              onChange={e => setExactDate(e.target.value)}
              className="bg-transparent text-xs font-medium outline-none"
            />
            {exactDate && (
              <button
                type="button"
                aria-label="Clear exact date"
                onClick={() => setExactDate('')}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canManage && (
            <select
              aria-label="Filter by rechecker"
              value={actorFilter}
              onChange={e => setActorFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">All recheckers</option>
              {actorOptions.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Filter by class"
            value={classFilter}
            onChange={e => setClassFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="">All classes</option>
            {classOptions.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {[
              ['all', 'All types'],
              ['exam', 'Exam'],
              ['routine', 'Routine'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTypeFilter(id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  typeFilter === id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {(actorFilter || classFilter || typeFilter !== 'all' || exactDate) && (
            <button
              type="button"
              onClick={() => {
                setActorFilter('');
                setClassFilter('');
                setTypeFilter('all');
                setExactDate('');
              }}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* 14-Day Daily Activity Chart */}
        <div className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Last 14 days — items rechecked per day
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Click any day bar to inspect that day
            </span>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1.5 sm:grid-cols-[repeat(14,minmax(0,1fr))]">
            {activitySeries.map(day => {
              const heightPct =
                day.totalItems > 0
                  ? Math.max(12, Math.round((day.totalItems / maxSeriesItems) * 100))
                  : 4;
              const isSelected = exactDate === day.date;
              const isToday = day.date === today;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setExactDate(prev => (prev === day.date ? '' : day.date))}
                  title={`${day.shortLabel}: ${day.totalItems} items (${day.entriesCount} updates)`}
                  className={`group flex flex-col items-center rounded-lg p-1.5 transition ${
                    isSelected
                      ? 'bg-indigo-100 ring-2 ring-indigo-500 dark:bg-indigo-950/70'
                      : 'hover:bg-white dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span
                    className={`mb-1 text-[10px] font-bold ${
                      day.totalItems > 0
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {day.totalItems}
                  </span>
                  <div className="flex h-16 w-full items-end justify-center">
                    <div
                      className={`w-full max-w-[22px] rounded-t-md transition-all ${
                        isSelected
                          ? 'bg-indigo-600 dark:bg-indigo-400'
                          : day.totalItems > 0
                            ? 'bg-indigo-500/80 group-hover:bg-indigo-600 dark:bg-indigo-500/70'
                            : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-[10px] font-semibold ${
                      isToday
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {day.shortLabel.split(' ')[0]}
                  </span>
                  <span className="text-[9px] text-slate-400">{day.weekday}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Period Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Items rechecked</span>
            <TrendingUp className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">{summary.totalItems}</p>
          <p className="mt-0.5 text-xs text-slate-500">Across selected period</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Updates logged</span>
            <ClipboardList className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">{summary.totalEntries}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary.partialEntries} partial · {summary.completedEntries} done ·{' '}
            {summary.returnedEntries} returned
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Active days</span>
            <Calendar className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">{summary.activeDays}</p>
          <p className="mt-0.5 text-xs text-slate-500">Days with work recorded</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Active recheckers</span>
            <Users className="h-4 w-4 text-violet-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">{summary.activeRecheckers}</p>
          <p className="mt-0.5 text-xs text-slate-500">Staff who logged updates</p>
        </div>
      </div>

      {/* Day-by-Day Feed */}
      <div className="space-y-4">
        {days.map(day => (
          <section
            key={day.date}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950"
          >
            {/* Day Header */}
            <div className="border-b border-slate-200 bg-slate-50/90 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900/70 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {formatDayHeading(day.date, today)}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 font-bold text-white">
                    {day.totalItems} item{day.totalItems === 1 ? '' : 's'}
                  </span>
                  <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {day.totalEntries} update{day.totalEntries === 1 ? '' : 's'}
                  </span>
                  {day.completedEntries > 0 && (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                      {day.completedEntries} completed
                    </span>
                  )}
                  {day.partialEntries > 0 && (
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                      {day.partialEntries} partial
                    </span>
                  )}
                </div>
              </div>

              {/* Per-rechecker Day Breakdown */}
              {day.recheckers.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {day.recheckers.map(r => (
                    <button
                      key={r.id}
                      type="button"
                      disabled={!canManage}
                      onClick={() =>
                        canManage && setActorFilter(prev => (prev === r.id ? '' : r.id))
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                        actorFilter === r.id
                          ? 'border-indigo-500 bg-indigo-50 font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">
                        {r.items} items
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({r.dutiesCount} dut{r.dutiesCount === 1 ? 'y' : 'ies'})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Day Entries */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {day.entries.map(entry => {
                const style = ENTRY_STYLE[entry.entry_type] || ENTRY_STYLE.progress;
                const duty = entry.duty;
                const className = duty
                  ? classes.get(String(duty.class_id)) || `Class ${duty.class_id}`
                  : 'Class';
                const dutyProgress = duty ? progressByDuty.get(duty.id) : null;

                return (
                  <div
                    key={entry.id}
                    className="flex flex-col gap-3 p-4 transition hover:bg-slate-50/70 dark:hover:bg-slate-900/40 sm:flex-row sm:items-start sm:justify-between sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {entry.actorName}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${style.pill}`}
                        >
                          {style.label}
                        </span>
                        <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                          {Number(entry.students_checked_count || 0) > 0
                            ? `+${entry.students_checked_count} student${Number(entry.students_checked_count) === 1 ? '' : 's'}`
                            : Number(entry.students_not_present_count || 0) > 0
                              ? `${entry.students_not_present_count} book${Number(entry.students_not_present_count) === 1 ? '' : 's'} not present`
                              : entry.items > 0
                                ? `+${entry.items} items`
                                : 'Finalized'}
                        </span>
                        {Number(entry.students_not_present_count || 0) > 0 &&
                          Number(entry.students_checked_count || 0) > 0 && (
                            <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[11px] font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-200">
                              +{entry.students_not_present_count} not present
                            </span>
                          )}
                        {entry.syllabus_week && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            Through Week {entry.syllabus_week}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {formatPktTime(entry.created_at)}
                        </span>
                      </div>

                      {duty && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                            {className}
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {duty.subject}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="capitalize">{duty.duty_type}</span>
                          {duty.duty_type === 'routine' && duty.materials?.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-slate-500">
                              <BookOpen className="h-3 w-3" />
                              {duty.materials.map(m => MATERIAL_LABELS[m] || m).join(', ')}
                            </span>
                          )}
                          <span className="text-slate-400">·</span>
                          <span>Checker: {staff.get(String(duty.checker_id)) || 'Staff'}</span>
                        </div>
                      )}

                      {(entry.items > 0 || Number(entry.students_not_present_count || 0) > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {Number(entry.students_checked_count || 0) > 0 ||
                          Number(entry.students_not_present_count || 0) > 0 ||
                          FORM_METRIC_FIELDS.some(f => Number(entry[f.key] || 0) > 0) ? (
                            <>
                              {Number(entry.satisfactory_count || 0) > 0 && (
                                <span className="rounded bg-emerald-100/80 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                                  Clean: <b>{entry.satisfactory_count}</b>
                                </span>
                              )}
                              {Number(entry.students_not_present_count || 0) > 0 && (
                                <span className="rounded bg-orange-100/80 px-2 py-0.5 text-[11px] font-medium text-orange-800 dark:bg-orange-950 dark:text-orange-200">
                                  Not present: <b>{entry.students_not_present_count}</b>
                                </span>
                              )}
                              {FORM_METRIC_FIELDS.map(f => {
                                const count = Number(entry[f.key] || 0);
                                if (!count) return null;
                                return (
                                  <span
                                    key={f.key}
                                    className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                  >
                                    {f.shortLabel}: <b>{count}</b>
                                  </span>
                                );
                              })}
                            </>
                          ) : (
                            QUALITY_FIELDS.map(f => {
                              const count = Number(entry[f.key] || 0);
                              if (!count) return null;
                              return (
                                <span
                                  key={f.key}
                                  className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {f.shortLabel}: <b>{count}</b>
                                </span>
                              );
                            })
                          )}
                        </div>
                      )}

                      {entry.notes && (
                        <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                          {entry.notes}
                        </p>
                      )}
                    </div>

                    {duty && (
                      <div className="flex shrink-0 items-center gap-2 sm:flex-col sm:items-end">
                        {dutyProgress && duty.total_items > 0 && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Total: {dutyProgress.loggedItems}/{duty.total_items}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectDuty(duty.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Open duty
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}

        {!days.length && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-950">
            <CheckCircle2 className="h-9 w-9 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              No daily rechecking work recorded for this filter
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Whenever a rechecker saves partial progress or completes a bundle, every day&apos;s
              work automatically appears here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
