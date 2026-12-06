import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DUTY_STATUS_META,
  MATERIAL_LABELS,
  QUALITY_FIELDS,
  formatDayHeading,
  formatPktTime,
  formatShortDate,
  getDutyActionState,
  getDutyUrgency,
  logItemsCount,
  pktDate,
  shiftIsoDate,
  summarizeDutyProgress,
  validateRecheckingSubmission,
} from '../utils/recheckingProgress.mjs';

const fieldClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-900 dark:focus:ring-indigo-950';

const ACCENT_CARD = {
  emerald:
    'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20',
  sky: 'border-sky-200/80 bg-sky-50/40 dark:border-sky-900/60 dark:bg-sky-950/20',
  amber: 'border-amber-200/80 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20',
  rose: 'border-rose-200/80 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20',
  slate: 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40',
};

const ACCENT_LABEL = {
  emerald: 'text-emerald-800 dark:text-emerald-300',
  sky: 'text-sky-800 dark:text-sky-300',
  amber: 'text-amber-800 dark:text-amber-300',
  rose: 'text-rose-800 dark:text-rose-300',
  slate: 'text-slate-700 dark:text-slate-300',
};

const ENTRY_TYPE_META = {
  progress: {
    label: 'Partial update',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200',
  },
  completed: {
    label: 'Completed',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  },
  returned: {
    label: 'Returned',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
  },
};

function makeEmptyEntry(todayStr, defaultSyllabusWeek = '', defaultTotalItems = '') {
  return {
    worked_on: todayStr,
    very_poor_count: 0,
    poor_count: 0,
    slightly_poor_count: 0,
    satisfactory_count: 0,
    incomplete_or_absent_count: 0,
    syllabus_week: defaultSyllabusWeek ? String(defaultSyllabusWeek) : '',
    total_items: defaultTotalItems ? String(defaultTotalItems) : '',
    notes: '',
  };
}

export default function RecheckingDutyDrawer({
  duty,
  progressLogs,
  reviews,
  classes,
  staff,
  userId,
  canManage,
  busy,
  onClose,
  onHandover,
  onLogProgress,
  onDeleteProgressLog,
  onSubmitReview,
}) {
  const today = pktDate();
  const yesterday = shiftIsoDate(today, -1);
  const syllabusWeekRef = useRef(null);
  const totalItemsRef = useRef(null);

  const progress = useMemo(() => summarizeDutyProgress(duty, progressLogs), [duty, progressLogs]);

  const allDutyLogs = useMemo(
    () =>
      !duty
        ? []
        : progressLogs
            .filter(log => log.duty_id === duty.id)
            .sort((a, b) => {
              const d = String(b.worked_on || '').localeCompare(String(a.worked_on || ''));
              if (d !== 0) return d;
              return String(b.created_at || '').localeCompare(String(a.created_at || ''));
            }),
    [duty, progressLogs]
  );

  const dutyReviews = useMemo(
    () =>
      !duty
        ? []
        : reviews
            .filter(r => r.duty_id === duty.id)
            .sort((a, b) => Number(b.review_round || 0) - Number(a.review_round || 0)),
    [duty, reviews]
  );

  const [entry, setEntry] = useState(() =>
    makeEmptyEntry(today, progress.latestSyllabusWeek, duty?.total_items)
  );
  const [checking, setChecking] = useState({
    total_items: '',
    completed_on: today,
    handed_over_at: new Date().toISOString().slice(0, 16),
    notes: '',
  });
  const [drawerTab, setDrawerTab] = useState('action');
  const [formError, setFormError] = useState(null);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (!duty) return;
    setEntry(makeEmptyEntry(today, progress.latestSyllabusWeek, duty.total_items));
    setChecking({
      total_items: duty.total_items != null ? String(duty.total_items) : '',
      completed_on: today,
      handed_over_at: new Date().toISOString().slice(0, 16),
      notes: '',
    });
    setDrawerTab('action');
    setFormError(null);
    setSavedNotice('');
  }, [duty?.id, duty?.checking_round]);

  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!duty) return null;

  const action = getDutyActionState(duty, userId, canManage);
  const urgency = getDutyUrgency(duty, today);
  const statusMeta = DUTY_STATUS_META[duty.status] || DUTY_STATUS_META.checking;
  const className = classes.get(String(duty.class_id)) || `Class ${duty.class_id}`;
  const checkerName = staff.get(String(duty.checker_id)) || 'Staff';
  const recheckerName = staff.get(String(duty.rechecker_id)) || 'Staff';
  const isBusy = busy === duty.id || busy === 'log' || busy === 'delete-log';

  const currentBatchCount = QUALITY_FIELDS.reduce(
    (sum, f) => sum + Math.max(0, Number(entry[f.key] || 0)),
    0
  );
  const projectedTotal = progress.loggedItems + currentBatchCount;
  const effectiveTarget =
    duty.duty_type === 'routine' && entry.total_items !== ''
      ? Number(entry.total_items)
      : Number(duty.total_items || 0);
  const savedPercent =
    effectiveTarget > 0
      ? Math.min(100, Math.round((progress.loggedItems / effectiveTarget) * 100))
      : null;
  const projectedPercent =
    effectiveTarget > 0
      ? Math.min(100, Math.round((projectedTotal / effectiveTarget) * 100))
      : null;
  const addedPercent =
    savedPercent !== null && projectedPercent !== null
      ? Math.max(0, projectedPercent - savedPercent)
      : 0;

  const routineNeedsWeek =
    duty.duty_type === 'routine' &&
    !progress.latestSyllabusWeek &&
    !String(entry.syllabus_week || '').trim();

  const focusErrorField = field => {
    const targetRef =
      field === 'syllabus_week' ? syllabusWeekRef : field === 'total_items' ? totalItemsRef : null;
    if (targetRef?.current) {
      targetRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetRef.current.focus();
    }
  };

  const bumpCount = (key, delta) => {
    setFormError(null);
    setSavedNotice('');
    setEntry(prev => ({
      ...prev,
      [key]: Math.max(0, Number(prev[key] || 0) + delta),
    }));
  };

  const setExactCount = (key, raw) => {
    setFormError(null);
    setSavedNotice('');
    if (raw === '') {
      setEntry(prev => ({ ...prev, [key]: '' }));
      return;
    }
    const parsed = Math.max(0, parseInt(raw, 10) || 0);
    setEntry(prev => ({ ...prev, [key]: parsed }));
  };

  const handleHandoverSubmit = async () => {
    setFormError(null);
    const result = await onHandover(duty, checking);
    if (result && !result.ok && result.error) {
      setFormError({ field: 'handover', message: result.error });
    }
  };

  const handleSavePartial = async () => {
    setFormError(null);
    setSavedNotice('');
    const validationError = validateRecheckingSubmission({
      duty,
      entry,
      progress,
      mode: 'partial',
    });
    if (validationError) {
      setFormError(validationError);
      focusErrorField(validationError.field);
      return;
    }
    const result = await onLogProgress(duty, {
      worked_on: entry.worked_on || today,
      very_poor_count: Number(entry.very_poor_count || 0),
      poor_count: Number(entry.poor_count || 0),
      slightly_poor_count: Number(entry.slightly_poor_count || 0),
      satisfactory_count: Number(entry.satisfactory_count || 0),
      incomplete_or_absent_count: Number(entry.incomplete_or_absent_count || 0),
      syllabus_week: duty.duty_type === 'routine' ? entry.syllabus_week : '',
      total_items: duty.duty_type === 'routine' ? entry.total_items : '',
      notes: entry.notes,
    });
    if (result?.ok) {
      setSavedNotice(result.message || 'Partial progress saved.');
      setEntry(prev => ({
        ...makeEmptyEntry(
          prev.worked_on || today,
          prev.syllabus_week || progress.latestSyllabusWeek,
          prev.total_items || duty.total_items
        ),
      }));
    } else if (result?.error) {
      setFormError({ field: 'general', message: result.error });
    }
  };

  const handleFinalize = async outcome => {
    setFormError(null);
    setSavedNotice('');
    const validationError = validateRecheckingSubmission({
      duty,
      entry,
      progress,
      mode: outcome,
    });
    if (validationError) {
      setFormError(validationError);
      focusErrorField(validationError.field);
      return;
    }
    if (
      outcome === 'returned' &&
      !String(entry.notes || '').trim() &&
      !window.confirm('Return this bundle without adding an explanation note for the checker?')
    ) {
      return;
    }
    const result = await onSubmitReview(duty, outcome, {
      reviewed_on: entry.worked_on || today,
      very_poor_count: Number(entry.very_poor_count || 0),
      poor_count: Number(entry.poor_count || 0),
      slightly_poor_count: Number(entry.slightly_poor_count || 0),
      satisfactory_count: Number(entry.satisfactory_count || 0),
      incomplete_or_absent_count: Number(entry.incomplete_or_absent_count || 0),
      syllabus_week: duty.duty_type === 'routine' ? entry.syllabus_week : '',
      total_items: duty.duty_type === 'routine' ? entry.total_items : '',
      notes_to_teacher: entry.notes,
    });
    if (result && !result.ok && result.error) {
      const isWeekErr = result.error.toLowerCase().includes('syllabus week');
      const field = isWeekErr ? 'syllabus_week' : 'general';
      setFormError({ field, message: result.error });
      focusErrorField(field);
    }
  };

  const latestReview = dutyReviews[0] || null;
  const completedCounts = latestReview || progress.counts;
  const completedTotal =
    Number(completedCounts.very_poor_count || 0) +
    Number(completedCounts.poor_count || 0) +
    Number(completedCounts.slightly_poor_count || 0) +
    Number(completedCounts.satisfactory_count || 0) +
    Number(completedCounts.incomplete_or_absent_count || 0);

  return (
    <div
      className="fixed inset-0 z-[120] flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${duty.subject} rechecking workspace`}
        className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-slate-950"
      >
        {/* Sticky Drawer Header */}
        <header className="border-b border-slate-200 bg-slate-50/90 px-5 py-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                  {className}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusMeta.badge}`}
                >
                  {statusMeta.label}
                </span>
                <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {duty.duty_type === 'exam' ? 'Exam bundle' : 'Routine sample'} · Round{' '}
                  {duty.checking_round}
                </span>
                {urgency.label && duty.status !== 'completed' && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      urgency.tone === 'overdue'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : urgency.tone === 'soon'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {urgency.label}
                  </span>
                )}
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
                {duty.subject}
              </h2>
              {duty.title && (
                <p className="text-xs text-slate-500 dark:text-slate-400">{duty.title}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Meta Details Strip */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <UserCheck className="h-3.5 w-3.5 text-slate-400" />
              Checker: <b>{checkerName}</b>
            </span>
            <span>
              Rechecker: <b>{recheckerName}</b>
            </span>
            {duty.duty_type === 'routine' && duty.materials?.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                {duty.materials.map(m => MATERIAL_LABELS[m] || m).join(' · ')}
              </span>
            )}
            {duty.rechecking_deadline && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Recheck due {formatShortDate(duty.rechecking_deadline)}
              </span>
            )}
          </div>

          {/* Drawer Sub-tabs */}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setDrawerTab('action')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                drawerTab === 'action'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {duty.status === 'completed'
                ? 'Summary'
                : action.kind === 'recheck'
                  ? 'Log work & review'
                  : action.kind === 'checker_handover'
                    ? 'Handover form'
                    : 'Status'}
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('timeline')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                drawerTab === 'timeline'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Daily timeline
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  drawerTab === 'timeline'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                }`}
              >
                {allDutyLogs.length}
              </span>
            </button>
          </div>
        </header>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Exam Handover Info Banner */}
          {duty.duty_type === 'exam' && duty.handed_over_at && (
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-3.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-blue-900 dark:text-blue-200">
                  Bundle handed over by {checkerName}
                </span>
                <span className="font-semibold text-blue-700 dark:text-blue-300">
                  {duty.total_items != null ? `${duty.total_items} scripts` : 'Scripts handed over'}{' '}
                  · {formatShortDate(duty.checking_completed_on)}{' '}
                  {formatPktTime(duty.handed_over_at)}
                </span>
              </div>
              {duty.checker_notes && (
                <p className="mt-1.5 text-blue-800/90 dark:text-blue-200/90">
                  Checker note: {duty.checker_notes}
                </p>
              )}
            </div>
          )}

          {/* Previous Return Banner */}
          {duty.return_reason && duty.checking_round > 1 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
              <p className="font-bold">Previous round returned for correction</p>
              <p className="mt-1">{duty.return_reason}</p>
            </div>
          )}

          {drawerTab === 'action' && (
            <>
              {/* CASE 1: Exam Checker Handover */}
              {action.kind === 'checker_handover' && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-bold">Record checker handover</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Enter the total scripts checked and hand the bundle over to {recheckerName}.
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Total scripts / items
                      <input
                        className={`${fieldClass} mt-1`}
                        type="number"
                        min="0"
                        placeholder="e.g. 38"
                        value={checking.total_items}
                        onChange={e => {
                          setFormError(null);
                          setChecking(x => ({ ...x, total_items: e.target.value }));
                        }}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Checking date
                      <input
                        className={`${fieldClass} mt-1`}
                        type="date"
                        value={checking.completed_on}
                        onChange={e => {
                          setFormError(null);
                          setChecking(x => ({ ...x, completed_on: e.target.value }));
                        }}
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Handed over at
                      <input
                        className={`${fieldClass} mt-1`}
                        type="datetime-local"
                        value={checking.handed_over_at}
                        onChange={e => {
                          setFormError(null);
                          setChecking(x => ({ ...x, handed_over_at: e.target.value }));
                        }}
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Notes for rechecker (optional)
                    <textarea
                      rows={3}
                      className={`${fieldClass} mt-1`}
                      placeholder="Any absent students, bundle splits, or remarks…"
                      value={checking.notes}
                      onChange={e => {
                        setFormError(null);
                        setChecking(x => ({ ...x, notes: e.target.value }));
                      }}
                    />
                  </label>
                  {formError?.field === 'handover' && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>{formError.message}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleHandoverSubmit}
                    disabled={isBusy}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {isBusy ? 'Saving handover…' : 'Mark checking complete & notify rechecker'}
                  </button>
                </div>
              )}

              {/* CASE 2: Rechecker Workspace (Partial Progress + Finalize) */}
              {action.kind === 'recheck' && (
                <div className="space-y-5">
                  {/* Live Round Progress Card */}
                  <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-4 dark:border-indigo-900/60 dark:from-indigo-950/30 dark:via-slate-950 dark:to-slate-900/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Round {duty.checking_round} progress
                        </p>
                        <div className="mt-1 flex flex-wrap items-baseline gap-2">
                          <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
                            {projectedTotal}
                            {effectiveTarget > 0 ? ` / ${effectiveTarget}` : ''}
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            items{' '}
                            {progress.loggedItems > 0 && currentBatchCount > 0
                              ? `(${progress.loggedItems} saved + ${currentBatchCount} now)`
                              : progress.loggedItems > 0
                                ? `saved across ${progress.entriesCount} update${progress.entriesCount === 1 ? '' : 's'}`
                                : 'in this update'}
                          </span>
                        </div>
                      </div>

                      {duty.duty_type === 'routine' && (
                        <label
                          className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                            formError?.field === 'total_items'
                              ? 'border-rose-400 bg-rose-50 dark:border-rose-700 dark:bg-rose-950/40'
                              : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                          }`}
                        >
                          <span className="text-slate-500 dark:text-slate-400">Bundle size</span>
                          <input
                            ref={totalItemsRef}
                            type="number"
                            min="0"
                            placeholder="Opt."
                            value={entry.total_items}
                            onChange={e => {
                              setFormError(null);
                              setSavedNotice('');
                              setEntry(prev => ({ ...prev, total_items: e.target.value }));
                            }}
                            className="w-16 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-right text-xs font-bold outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                          />
                        </label>
                      )}
                    </div>

                    {effectiveTarget > 0 && (
                      <div className="mt-3">
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full bg-indigo-600 transition-all duration-300 dark:bg-indigo-500"
                            style={{ width: `${savedPercent || 0}%` }}
                          />
                          {addedPercent > 0 && (
                            <div
                              className="h-full bg-emerald-400 transition-all duration-300 dark:bg-emerald-500"
                              style={{ width: `${addedPercent}%` }}
                            />
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>
                            {projectedPercent}% of {effectiveTarget} items
                          </span>
                          <span>{Math.max(0, effectiveTarget - projectedTotal)} remaining</span>
                        </div>
                      </div>
                    )}

                    {/* Previously Saved Cumulative Counts Strip */}
                    {progress.loggedItems > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-indigo-100 pt-2.5 text-[11px] dark:border-indigo-900/50">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          Saved so far:
                        </span>
                        {QUALITY_FIELDS.map(f => {
                          const count = progress.counts[f.key];
                          if (!count) return null;
                          return (
                            <span
                              key={f.key}
                              className="rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"
                            >
                              {f.shortLabel}: {count}
                            </span>
                          );
                        })}
                        {progress.latestSyllabusWeek && (
                          <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                            Through Week {progress.latestSyllabusWeek}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Work Date Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                    <div>
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Log work done on
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Enter only the new items checked in this session
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        [today, 'Today'],
                        [yesterday, 'Yesterday'],
                      ].map(([d, label]) => (
                        <button
                          key={label}
                          type="button"
                          onClick={() => {
                            setFormError(null);
                            setSavedNotice('');
                            setEntry(prev => ({ ...prev, worked_on: d }));
                          }}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            entry.worked_on === d
                              ? 'bg-indigo-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                      <input
                        type="date"
                        aria-label="Work date"
                        value={entry.worked_on}
                        max={today}
                        onChange={e => {
                          setFormError(null);
                          setSavedNotice('');
                          setEntry(prev => ({ ...prev, worked_on: e.target.value }));
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  </div>

                  {/* Quality Stepper Cards */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Items checked in this update
                      </h3>
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                        +{currentBatchCount} item{currentBatchCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {QUALITY_FIELDS.map(f => {
                        const val = entry[f.key];
                        const saved = progress.counts[f.key] || 0;
                        return (
                          <div
                            key={f.key}
                            className={`rounded-xl border p-3 transition ${ACCENT_CARD[f.accent]}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className={`text-xs font-bold ${ACCENT_LABEL[f.accent]}`}>
                                  {f.label}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {f.description}
                                </p>
                              </div>
                              {saved > 0 && (
                                <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-900/80 dark:text-slate-300">
                                  Saved: {saved}
                                </span>
                              )}
                            </div>

                            <div className="mt-2.5 flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`Decrease ${f.label}`}
                                onClick={() => bumpCount(f.key, -1)}
                                disabled={Number(val || 0) <= 0}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <input
                                type="number"
                                min="0"
                                aria-label={f.label}
                                value={val}
                                onChange={e => setExactCount(f.key, e.target.value)}
                                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-center text-sm font-bold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                              <button
                                type="button"
                                aria-label={`Increase ${f.label} by 1`}
                                onClick={() => bumpCount(f.key, 1)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Increase ${f.label} by 5`}
                                onClick={() => bumpCount(f.key, 5)}
                                className="flex h-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                +5
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Routine Syllabus Week */}
                  {duty.duty_type === 'routine' && (
                    <div
                      className={`rounded-xl border p-3.5 transition ${
                        formError?.field === 'syllabus_week'
                          ? 'border-rose-400 bg-rose-50/70 ring-2 ring-rose-100 dark:border-rose-700 dark:bg-rose-950/30 dark:ring-rose-950/60'
                          : routineNeedsWeek
                            ? 'border-amber-200 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20'
                            : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40'
                      }`}
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label
                              htmlFor="drawer-syllabus-week"
                              className="text-xs font-bold text-slate-800 dark:text-slate-200"
                            >
                              Syllabus rechecked through week
                            </label>
                            {progress.latestSyllabusWeek ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                                Saved: Week {progress.latestSyllabusWeek}
                              </span>
                            ) : routineNeedsWeek ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                                Required to complete
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Optional for partial updates; required when marking complete or
                            returning.
                          </p>
                        </div>
                        <input
                          ref={syllabusWeekRef}
                          id="drawer-syllabus-week"
                          type="number"
                          min="1"
                          step="1"
                          placeholder="e.g. 12"
                          aria-invalid={formError?.field === 'syllabus_week'}
                          value={entry.syllabus_week}
                          onChange={e => {
                            setFormError(null);
                            setSavedNotice('');
                            setEntry(prev => ({ ...prev, syllabus_week: e.target.value }));
                          }}
                          className={`w-full rounded-lg border bg-white px-3 py-2 text-sm font-bold outline-none sm:w-28 dark:bg-slate-900 ${
                            formError?.field === 'syllabus_week'
                              ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200 dark:border-rose-600'
                              : 'border-slate-200 focus:border-indigo-500 dark:border-slate-700'
                          }`}
                        />
                      </div>
                      {formError?.field === 'syllabus_week' && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          {formError.message}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Notes */}
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Progress note / feedback to checker
                    <textarea
                      rows={3}
                      className={`${fieldClass} mt-1.5 font-normal`}
                      placeholder="e.g. Checked roll #1–15 today; Q3 working missing in 2 notebooks…"
                      value={entry.notes}
                      onChange={e => {
                        setFormError(null);
                        setSavedNotice('');
                        setEntry(prev => ({ ...prev, notes: e.target.value }));
                      }}
                    />
                  </label>

                  {/* Incomplete Bundle Hint */}
                  {effectiveTarget > 0 && projectedTotal < effectiveTarget && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        <b>{projectedTotal}</b> of <b>{effectiveTarget}</b> items counted so far.
                        Use <b>Save partial progress</b> if you plan to finish the rest on another
                        day.
                      </span>
                    </div>
                  )}

                  {/* Action Panel */}
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                    {savedNotice && (
                      <div
                        role="status"
                        className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{savedNotice}</span>
                      </div>
                    )}

                    {formError && formError.field !== 'handover' && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        <span>{formError.message}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={handleSavePartial}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      {isBusy
                        ? 'Saving progress…'
                        : `Save partial progress${currentBatchCount > 0 ? ` (+${currentBatchCount} items)` : ''}`}
                    </button>

                    <div className="flex items-center gap-2 pt-1">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Or finish this round ({projectedTotal} total)
                      </span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    </div>

                    {routineNeedsWeek && !formError && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                        <span>
                          Enter the <b>syllabus week</b> above before marking this routine duty
                          complete.
                        </span>
                        <button
                          type="button"
                          onClick={() => focusErrorField('syllabus_week')}
                          className="font-bold text-amber-800 underline underline-offset-2 hover:text-amber-950 dark:text-amber-300"
                        >
                          Enter week
                        </button>
                      </div>
                    )}

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleFinalize('completed')}
                        className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Mark complete
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleFinalize('returned')}
                        className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-slate-950 dark:text-rose-300 dark:hover:bg-rose-950/40"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Return to checker
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* CASE 3: Waiting on someone else */}
              {(action.kind === 'waiting_handover' || action.kind === 'waiting_recheck') && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-sm dark:border-slate-800 dark:bg-slate-900/50">
                  <p className="font-bold text-slate-800 dark:text-slate-100">
                    {action.kind === 'waiting_handover'
                      ? `Waiting for ${checkerName} to hand over this bundle`
                      : `Currently with ${recheckerName} for rechecking`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {action.kind === 'waiting_handover'
                      ? 'You will be notified as soon as checking is marked complete and handed over.'
                      : progress.loggedItems > 0
                        ? `Rechecking is in progress (${progress.loggedItems}${duty.total_items ? ` / ${duty.total_items}` : ''} items logged so far). Check the Daily timeline tab to see updates.`
                        : 'No rechecking progress has been logged yet.'}
                  </p>
                </div>
              )}

              {/* CASE 4: Completed Summary */}
              {duty.status === 'completed' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                      <FileCheck2 className="h-5 w-5" />
                      <h3 className="font-bold">Rechecking completed</h3>
                    </div>
                    <p className="mt-1 text-xs text-emerald-700/90 dark:text-emerald-300/90">
                      {completedTotal} total items reviewed
                      {latestReview?.syllabus_week
                        ? ` · Syllabus covered through Week ${latestReview.syllabus_week}`
                        : ''}
                      {latestReview?.reviewed_on
                        ? ` · Finalized on ${formatShortDate(latestReview.reviewed_on)}`
                        : ''}
                    </p>

                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {QUALITY_FIELDS.map(f => (
                        <div
                          key={f.key}
                          className="rounded-xl bg-white/90 p-2.5 text-center shadow-sm dark:bg-slate-900/80"
                        >
                          <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                            {Number(completedCounts[f.key] || 0)}
                          </p>
                          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            {f.shortLabel}
                          </p>
                        </div>
                      ))}
                    </div>

                    {latestReview?.notes_to_teacher && (
                      <div className="mt-3 rounded-xl bg-white/80 p-3 text-xs text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                        <p className="font-bold text-slate-500 dark:text-slate-400">
                          Notes to checker
                        </p>
                        <p className="mt-1 whitespace-pre-wrap">{latestReview.notes_to_teacher}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Daily Timeline (Always shown in timeline tab, and previewed below action when entries exist) */}
          {(drawerTab === 'timeline' || (drawerTab === 'action' && allDutyLogs.length > 0)) && (
            <section className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <History className="h-3.5 w-3.5" />
                  Daily work log ({allDutyLogs.length})
                </h3>
              </div>

              {allDutyLogs.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No progress entries recorded for this duty yet.
                </p>
              ) : (
                <ol className="space-y-2.5">
                  {allDutyLogs.map(log => {
                    const meta = ENTRY_TYPE_META[log.entry_type] || ENTRY_TYPE_META.progress;
                    const count = logItemsCount(log);
                    const canUndo =
                      log.entry_type === 'progress' &&
                      ['awaiting_recheck', 'in_progress'].includes(duty.status) &&
                      Number(log.review_round) === Number(duty.checking_round) &&
                      (canManage ||
                        String(log.actor_id) === String(userId) ||
                        String(duty.rechecker_id) === String(userId));

                    return (
                      <li
                        key={log.id}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm dark:border-slate-800 dark:bg-slate-900/60"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {formatDayHeading(log.worked_on, today)}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}
                            >
                              {meta.label}
                            </span>
                            {duty.checking_round > 1 && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                Round {log.review_round}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-400">
                              {formatPktTime(log.created_at)}
                            </span>
                            {canUndo && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  if (!window.confirm('Remove this partial progress entry?')) {
                                    return;
                                  }
                                  setFormError(null);
                                  setSavedNotice('');
                                  const res = await onDeleteProgressLog(log.id);
                                  if (res && !res.ok && res.error) {
                                    setFormError({ field: 'general', message: res.error });
                                  }
                                }}
                                title="Remove partial entry"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            {staff.get(String(log.actor_id)) || 'Staff'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="font-bold text-indigo-700 dark:text-indigo-300">
                            {count > 0 ? `+${count} items` : 'Status update'}
                          </span>
                          {log.syllabus_week && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                              Week {log.syllabus_week}
                            </span>
                          )}
                        </div>

                        {count > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {QUALITY_FIELDS.map(f => {
                              const n = Number(log[f.key] || 0);
                              if (!n) return null;
                              return (
                                <span
                                  key={f.key}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                >
                                  {f.shortLabel}: <b>{n}</b>
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {log.notes && (
                          <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
                            {log.notes}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
