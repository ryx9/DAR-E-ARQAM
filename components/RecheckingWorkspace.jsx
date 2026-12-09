import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  FileCheck2,
  History,
  Layers,
  Search,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  DUTY_STATUS_META,
  MATERIAL_LABELS,
  formatShortDate,
  getDutyActionState,
  getDutyUrgency,
  logItemsCount,
  pktDate,
  sortDutiesForWorkspace,
  summarizeDutyProgress,
} from '../utils/recheckingProgress.mjs';

export default function RecheckingWorkspace({
  duties,
  progressLogs,
  studentEntries = [],
  classes,
  staff,
  userId,
  canManage,
  onSelectDuty,
  onOpenDailyLog,
}) {
  const today = pktDate();
  const hasPersonalDuties = useMemo(
    () =>
      duties.some(
        d =>
          d.status !== 'cancelled' &&
          userId &&
          (String(d.rechecker_id) === String(userId) || String(d.checker_id) === String(userId))
      ),
    [duties, userId]
  );

  const [scope, setScope] = useState(() => (canManage && !hasPersonalDuties ? 'all' : 'mine'));
  const [scopeTouched, setScopeTouched] = useState(false);
  const [filter, setFilter] = useState('action');
  const [typeFilter, setTypeFilter] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!scopeTouched) {
      setScope(canManage && !hasPersonalDuties ? 'all' : 'mine');
    }
  }, [canManage, hasPersonalDuties, scopeTouched]);

  const activeDuties = useMemo(() => duties.filter(d => d.status !== 'cancelled'), [duties]);

  const scopedDuties = useMemo(() => {
    if (!canManage || scope === 'mine') {
      if (!userId) return activeDuties;
      return activeDuties.filter(
        d => String(d.rechecker_id) === String(userId) || String(d.checker_id) === String(userId)
      );
    }
    return activeDuties;
  }, [activeDuties, canManage, scope, userId]);

  const progressByDuty = useMemo(() => {
    const map = new Map();
    for (const duty of activeDuties) {
      map.set(duty.id, summarizeDutyProgress(duty, progressLogs, studentEntries));
    }
    return map;
  }, [activeDuties, progressLogs, studentEntries]);

  const todayStats = useMemo(() => {
    const relevantLogs = progressLogs.filter(log => {
      if (log.worked_on !== today) return false;
      if (!canManage || scope === 'mine') {
        return userId ? String(log.actor_id) === String(userId) : true;
      }
      return true;
    });
    const items = relevantLogs.reduce((sum, l) => sum + logItemsCount(l), 0);
    const dutyIds = new Set(relevantLogs.map(l => l.duty_id));
    return {
      items,
      entries: relevantLogs.length,
      dutiesCount: dutyIds.size,
    };
  }, [progressLogs, today, canManage, scope, userId]);

  const counts = useMemo(() => {
    let action = 0;
    let inProgress = 0;
    let ready = 0;
    let waiting = 0;
    let completed = 0;
    let urgent = 0;
    let overdueCount = 0;

    for (const d of scopedDuties) {
      const state = getDutyActionState(d, userId, canManage && scope === 'all');
      const urgency = getDutyUrgency(d, today);
      if (d.status === 'completed') {
        completed += 1;
        continue;
      }
      if (urgency.isOverdue) {
        overdueCount += 1;
        urgent += 1;
      } else if (urgency.tone === 'soon') {
        urgent += 1;
      }
      if (state.kind === 'recheck' || state.kind === 'checker_handover') {
        action += 1;
        if (d.status === 'in_progress') inProgress += 1;
        if (d.status === 'awaiting_recheck') ready += 1;
      } else {
        waiting += 1;
      }
    }
    return {
      action,
      inProgress,
      ready,
      waiting,
      completed,
      urgent,
      overdueCount,
      all: scopedDuties.length,
    };
  }, [scopedDuties, userId, canManage, scope, today]);

  const filteredDuties = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = scopedDuties.filter(d => {
      if (typeFilter !== 'all' && d.duty_type !== typeFilter) return false;

      const state = getDutyActionState(d, userId, canManage && scope === 'all');
      const urgency = getDutyUrgency(d, today);

      if (filter === 'action') {
        if (state.kind !== 'recheck' && state.kind !== 'checker_handover') return false;
      } else if (filter === 'in_progress') {
        if (d.status !== 'in_progress') return false;
      } else if (filter === 'urgent') {
        if (d.status === 'completed' || (!urgency.isOverdue && urgency.tone !== 'soon'))
          return false;
      } else if (filter === 'waiting') {
        if (state.kind !== 'waiting_handover' && state.kind !== 'waiting_recheck') return false;
      } else if (filter === 'completed') {
        if (d.status !== 'completed') return false;
      }

      if (q) {
        const className = String(classes.get(String(d.class_id)) || '').toLowerCase();
        const checkerName = String(staff.get(String(d.checker_id)) || '').toLowerCase();
        const recheckerName = String(staff.get(String(d.rechecker_id)) || '').toLowerCase();
        const hay =
          `${className} ${d.subject} ${d.title} ${checkerName} ${recheckerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return sortDutiesForWorkspace(list, userId, canManage && scope === 'all', today);
  }, [scopedDuties, typeFilter, filter, query, userId, canManage, scope, today, classes, staff]);

  return (
    <div className="space-y-5">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilter('action')}
          className={`group rounded-2xl border p-4 text-left transition ${
            filter === 'action'
              ? 'border-indigo-500 bg-indigo-50/70 shadow-sm dark:border-indigo-500/70 dark:bg-indigo-950/30'
              : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Needs action
            </span>
            <ClipboardCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight">{counts.action}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {counts.inProgress} in progress · {counts.ready} ready
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('urgent')}
          className={`group rounded-2xl border p-4 text-left transition ${
            filter === 'urgent'
              ? 'border-rose-500 bg-rose-50/70 shadow-sm dark:border-rose-500/70 dark:bg-rose-950/30'
              : counts.overdueCount > 0
                ? 'border-rose-200 bg-rose-50/40 hover:border-rose-400 dark:border-rose-900/70 dark:bg-rose-950/20'
                : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Overdue / due soon
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                counts.overdueCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-500'
              }`}
            />
          </div>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight ${
              counts.overdueCount > 0 ? 'text-rose-600 dark:text-rose-400' : ''
            }`}
          >
            {counts.urgent}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {counts.overdueCount > 0
              ? `${counts.overdueCount} overdue right now`
              : 'All deadlines on track'}
          </p>
        </button>

        <button
          type="button"
          onClick={onOpenDailyLog}
          className="group rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 p-4 text-left transition hover:border-emerald-400 hover:shadow-sm dark:border-emerald-900/60 dark:from-emerald-950/30 dark:to-teal-950/20"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Rechecked today
            </span>
            <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-700 dark:text-emerald-300">
            {todayStats.items}
            <span className="ml-1 text-sm font-semibold text-emerald-600/80 dark:text-emerald-400/80">
              items
            </span>
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-emerald-700/80 dark:text-emerald-300/80">
            {todayStats.entries > 0
              ? `${todayStats.entries} update${todayStats.entries === 1 ? '' : 's'} across ${todayStats.dutiesCount} dut${todayStats.dutiesCount === 1 ? 'y' : 'ies'}`
              : 'View daily work log'}
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('completed')}
          className={`group rounded-2xl border p-4 text-left transition ${
            filter === 'completed'
              ? 'border-emerald-500 bg-emerald-50/70 shadow-sm dark:border-emerald-500/70 dark:bg-emerald-950/30'
              : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Completed
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight">{counts.completed}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Finished & archived duties
          </p>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <div className="mr-1 inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-800 dark:bg-slate-900">
                {[
                  ['mine', 'My duties'],
                  ['all', 'All school'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setScopeTouched(true);
                      setScope(value);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      scope === value
                        ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-800 dark:text-indigo-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {[
              ['action', 'Action needed', counts.action],
              ['in_progress', 'In progress', counts.inProgress],
              ['waiting', 'Waiting', counts.waiting],
              ['completed', 'Completed', counts.completed],
              ['all', 'All', counts.all],
            ].map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  filter === id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                    filter === id
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              {[
                ['all', 'All'],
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
            <div className="relative flex-1 sm:w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Class, subject, teacher…"
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-900 dark:focus:ring-indigo-950"
              />
            </div>
          </div>
        </div>

        {/* Duty Cards Grid */}
        <div className="mt-4 grid gap-3.5 md:grid-cols-2">
          {filteredDuties.map(duty => {
            const progress = progressByDuty.get(duty.id);
            const urgency = getDutyUrgency(duty, today);
            const action = getDutyActionState(duty, userId, canManage);
            const statusMeta = DUTY_STATUS_META[duty.status] || DUTY_STATUS_META.checking;
            const className = classes.get(String(duty.class_id)) || `Class ${duty.class_id}`;
            const checkerName = staff.get(String(duty.checker_id)) || 'Staff';
            const recheckerName = staff.get(String(duty.rechecker_id)) || 'Staff';

            const borderAccent = urgency.isOverdue ? 'border-l-rose-500' : statusMeta.border;

            const showProgress =
              ['awaiting_recheck', 'in_progress', 'completed'].includes(duty.status) &&
              (progress.loggedItems > 0 ||
                progress.studentsNotPresent > 0 ||
                duty.total_items > 0 ||
                progress.entriesCount > 0);

            const ctaLabel =
              action.kind === 'recheck'
                ? duty.status === 'in_progress'
                  ? 'Continue · Log progress'
                  : 'Start rechecking'
                : action.kind === 'checker_handover'
                  ? duty.status === 'returned'
                    ? 'Resubmit handover'
                    : 'Record handover'
                  : action.kind === 'waiting_handover'
                    ? 'Waiting for handover'
                    : action.kind === 'completed'
                      ? 'View summary'
                      : 'View details';

            const ctaPrimary = action.kind === 'recheck' || action.kind === 'checker_handover';

            return (
              <article
                key={duty.id}
                onClick={() => onSelectDuty(duty.id)}
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDuty(duty.id);
                  }
                }}
                className={`group flex cursor-pointer flex-col justify-between rounded-xl border border-l-4 border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-indigo-700 ${borderAccent}`}
              >
                <div>
                  {/* Top Meta Row */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {className}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            duty.duty_type === 'exam'
                              ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                              : 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                          }`}
                        >
                          {duty.duty_type === 'exam' ? 'Exam bundle' : 'Routine sample'}
                        </span>
                        {duty.checking_round > 1 && (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Round {duty.checking_round}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 truncate text-base font-bold text-slate-900 group-hover:text-indigo-700 dark:text-slate-100 dark:group-hover:text-indigo-300">
                        {duty.subject}
                        {duty.title &&
                          duty.title.toLowerCase() !==
                            `${duty.subject} routine rechecking`.toLowerCase() && (
                            <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                              · {duty.title}
                            </span>
                          )}
                      </h3>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusMeta.badge}`}
                      >
                        {statusMeta.label}
                      </span>
                      {urgency.label && duty.status !== 'completed' && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            urgency.tone === 'overdue'
                              ? 'text-rose-600 dark:text-rose-400'
                              : urgency.tone === 'soon'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {urgency.label}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Materials for Routine */}
                  {duty.duty_type === 'routine' && duty.materials?.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                      {duty.materials.map(m => (
                        <span
                          key={m}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          {MATERIAL_LABELS[m] || m}
                        </span>
                      ))}
                      {progress.latestSyllabusWeek && (
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          Week {progress.latestSyllabusWeek}
                        </span>
                      )}
                    </div>
                  )}

                  {/* People Row */}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                      Checker:{' '}
                      <b className="font-semibold text-slate-800 dark:text-slate-200">
                        {checkerName}
                      </b>
                      {action.isChecker && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          You
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5 text-slate-400" />
                      Rechecker:{' '}
                      <b className="font-semibold text-slate-800 dark:text-slate-200">
                        {recheckerName}
                      </b>
                      {action.isRechecker && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                          You
                        </span>
                      )}
                    </span>
                  </div>

                  {/* Returned Reason Preview */}
                  {duty.status === 'returned' && duty.return_reason && (
                    <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                      <span className="font-bold">Returned note: </span>
                      <span className="line-clamp-2">{duty.return_reason}</span>
                    </div>
                  )}

                  {/* Progress Section */}
                  {showProgress && (
                    <div className="mt-3.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800/80 dark:bg-slate-900/50">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {progress.roundStudentEntries.length > 0 ||
                          progress.studentsChecked > 0 ||
                          progress.studentsNotPresent > 0
                            ? `${
                                duty.total_items > 0
                                  ? `${progress.loggedItems} / ${duty.total_items} students checked`
                                  : `${progress.loggedItems} student${progress.loggedItems === 1 ? '' : 's'} checked`
                              }${
                                progress.studentsNotPresent > 0
                                  ? ` · ${progress.studentsNotPresent} not present`
                                  : ''
                              }`
                            : duty.total_items > 0
                              ? `${progress.loggedItems} / ${duty.total_items} items checked`
                              : `${progress.loggedItems} item${progress.loggedItems === 1 ? '' : 's'} logged`}
                        </span>
                        {progress.percent !== null ? (
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            {progress.percent}%
                          </span>
                        ) : (
                          progress.entriesCount > 0 && (
                            <span className="text-[11px] text-slate-500">
                              {progress.entriesCount} update{progress.entriesCount === 1 ? '' : 's'}
                            </span>
                          )
                        )}
                      </div>
                      {progress.percent !== null && (
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              duty.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-indigo-600 dark:bg-indigo-500'
                            }`}
                            style={{ width: `${progress.percent}%` }}
                          />
                        </div>
                      )}
                      {(progress.loggedItems > 0 || progress.studentsNotPresent > 0) && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap gap-1.5">
                            {progress.formCounts.clean_count > 0 && (
                              <span className="rounded bg-emerald-100/80 px-1.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                {progress.formCounts.clean_count} clean
                              </span>
                            )}
                            {progress.studentsNotPresent > 0 && (
                              <span className="rounded bg-orange-100/80 px-1.5 py-0.5 font-semibold text-orange-800 dark:bg-orange-950 dark:text-orange-300">
                                {progress.studentsNotPresent} not present
                              </span>
                            )}
                            {progress.formCounts.unchecked_count > 0 && (
                              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {progress.formCounts.unchecked_count} unchecked
                              </span>
                            )}
                            {progress.formCounts.no_correction_count > 0 && (
                              <span className="rounded bg-sky-100/80 px-1.5 py-0.5 font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-300">
                                {progress.formCounts.no_correction_count} no corr.
                              </span>
                            )}
                            {progress.formCounts.poor_checking_count > 0 && (
                              <span className="rounded bg-amber-100/80 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                {progress.formCounts.poor_checking_count} poor chk.
                              </span>
                            )}
                            {progress.formCounts.wrong_answer_count > 0 && (
                              <span className="rounded bg-rose-100/80 px-1.5 py-0.5 font-semibold text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                                {progress.formCounts.wrong_answer_count} wrong ans.
                              </span>
                            )}
                          </div>
                          {progress.lastWorkedOn && (
                            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                              <History className="h-3 w-3" />
                              {progress.lastWorkedOn === today
                                ? 'Updated today'
                                : formatShortDate(progress.lastWorkedOn)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Row */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {duty.duty_type === 'exam' && duty.checking_deadline && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Check due {formatShortDate(duty.checking_deadline)}
                      </span>
                    )}
                    {duty.rechecking_deadline && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Recheck due {formatShortDate(duty.rechecking_deadline)}
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      ctaPrimary
                        ? 'bg-indigo-600 text-white group-hover:bg-indigo-700'
                        : 'bg-slate-100 text-slate-700 group-hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {ctaLabel}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </article>
            );
          })}

          {!filteredDuties.length && (
            <div className="col-span-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-800 dark:bg-slate-900/30">
              <FileCheck2 className="h-9 w-9 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {filter === 'action'
                  ? 'All caught up — no duties waiting on your action'
                  : 'No duties match the current filter'}
              </p>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                {filter === 'action' && counts.all > 0
                  ? 'Switch to All or Completed above to inspect finished or waiting items.'
                  : 'Try clearing the search text or changing the status filter.'}
              </p>
              {filter !== 'all' && counts.all > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    setTypeFilter('all');
                    setQuery('');
                  }}
                  className="mt-4 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Show all {counts.all} duties
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
