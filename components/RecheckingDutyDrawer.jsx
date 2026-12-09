import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  FileCheck2,
  History,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  DUTY_STATUS_META,
  FORM_METRIC_FIELDS,
  MATERIAL_LABELS,
  QUALITY_FIELDS,
  formatDayHeading,
  formatPktTime,
  formatShortDate,
  getDutyActionState,
  getDutyUrgency,
  logItemsCount,
  mergeClassStudentRows,
  pktDate,
  resolveStudentEntryStatus,
  shiftIsoDate,
  summarizeDutyProgress,
  summarizeStudentRows,
  validateRecheckingSubmission,
} from '../utils/recheckingProgress.mjs';

const fieldClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-900 dark:focus:ring-indigo-950';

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

function makeEmptyMeta(todayStr, defaultSyllabusWeek = '', defaultTotalItems = '') {
  return {
    worked_on: todayStr,
    syllabus_week: defaultSyllabusWeek ? String(defaultSyllabusWeek) : '',
    total_items: defaultTotalItems ? String(defaultTotalItems) : '',
    notes: '',
  };
}

export default function RecheckingDutyDrawer({
  duty,
  progressLogs,
  reviews,
  studentEntries = [],
  students = [],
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
  onDownloadForm,
}) {
  const today = pktDate();
  const yesterday = shiftIsoDate(today, -1);
  const syllabusWeekRef = useRef(null);
  const totalItemsRef = useRef(null);
  const studentTableRef = useRef(null);

  const progress = useMemo(
    () => summarizeDutyProgress(duty, progressLogs, studentEntries),
    [duty, progressLogs, studentEntries]
  );

  const classStudents = useMemo(
    () => (!duty ? [] : students.filter(s => String(s.class_id) === String(duty.class_id))),
    [duty, students]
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

  const latestReview = dutyReviews[0] || null;

  const savedRoundEntries = useMemo(() => {
    if (!duty) return [];
    const targetRound =
      duty.status === 'completed' && latestReview
        ? Number(latestReview.review_round)
        : Number(duty.checking_round || 1);
    return studentEntries.filter(e => {
      if (e.duty_id !== duty.id || Number(e.review_round) !== targetRound) return false;
      const status = resolveStudentEntryStatus(e);
      return status === 'checked' || status === 'not_present';
    });
  }, [duty, latestReview, studentEntries]);

  const savedEntriesSignature = useMemo(
    () =>
      savedRoundEntries
        .map(
          e =>
            `${e.student_key}:${resolveStudentEntryStatus(e)}:${e.unchecked_count}:${e.no_correction_count}:${e.poor_checking_count}:${e.wrong_answer_count}:${e.remarks}:${e.updated_at}`
        )
        .join('|'),
    [savedRoundEntries]
  );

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

  const [entry, setEntry] = useState(() =>
    makeEmptyMeta(today, progress.latestSyllabusWeek, duty?.total_items)
  );
  const [studentRows, setStudentRows] = useState(() =>
    mergeClassStudentRows({ classStudents, savedEntries: savedRoundEntries })
  );
  const [studentQuery, setStudentQuery] = useState('');
  const [studentFilter, setStudentFilter] = useState('all');
  const [extraName, setExtraName] = useState('');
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
    setEntry(makeEmptyMeta(today, progress.latestSyllabusWeek, duty.total_items));
    setChecking({
      total_items: duty.total_items != null ? String(duty.total_items) : '',
      completed_on: today,
      handed_over_at: new Date().toISOString().slice(0, 16),
      notes: '',
    });
    setDrawerTab('action');
    setStudentQuery('');
    setStudentFilter('all');
    setExtraName('');
    setFormError(null);
    setSavedNotice('');
  }, [duty?.id, duty?.checking_round]);

  useEffect(() => {
    if (!duty) return;
    setStudentRows(mergeClassStudentRows({ classStudents, savedEntries: savedRoundEntries }));
  }, [duty?.id, duty?.checking_round, classStudents.length, savedEntriesSignature]);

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
  const isBusy = busy === duty.id || busy === 'log' || busy === 'delete-log' || busy === 'pdf';

  const rowSummary = useMemo(() => summarizeStudentRows(studentRows), [studentRows]);
  const effectiveTarget =
    duty.duty_type === 'routine' && entry.total_items !== ''
      ? Number(entry.total_items)
      : Number(duty.total_items || classStudents.length || 0);
  const savedCheckedCount = progress.studentsChecked || progress.loggedItems;
  const savedNotPresentCount = progress.studentsNotPresent || 0;
  const savedCount = savedCheckedCount + savedNotPresentCount;
  const savedPercent =
    effectiveTarget > 0 ? Math.min(100, Math.round((savedCount / effectiveTarget) * 100)) : null;
  const projectedPercent =
    effectiveTarget > 0
      ? Math.min(100, Math.round((rowSummary.accountedCount / effectiveTarget) * 100))
      : null;
  const addedPercent =
    savedPercent !== null && projectedPercent !== null
      ? Math.max(0, projectedPercent - savedPercent)
      : 0;

  const routineNeedsWeek =
    duty.duty_type === 'routine' &&
    !progress.latestSyllabusWeek &&
    !String(entry.syllabus_week || '').trim();

  const filteredStudentRows = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return studentRows.filter(row => {
      if (q && !row.student_name.toLowerCase().includes(q)) return false;
      const status = resolveStudentEntryStatus(row);
      const hasIssue =
        Number(row.unchecked_count || 0) > 0 ||
        Number(row.no_correction_count || 0) > 0 ||
        Number(row.poor_checking_count || 0) > 0 ||
        Number(row.wrong_answer_count || 0) > 0;
      if (studentFilter === 'pending') return status === 'pending';
      if (studentFilter === 'clean') return status === 'checked' && !hasIssue;
      if (studentFilter === 'issues') return status === 'checked' && hasIssue;
      if (studentFilter === 'not_present') return status === 'not_present';
      return true;
    });
  }, [studentRows, studentQuery, studentFilter]);

  const focusErrorField = field => {
    const targetRef =
      field === 'syllabus_week'
        ? syllabusWeekRef
        : field === 'total_items'
          ? totalItemsRef
          : field === 'students'
            ? studentTableRef
            : null;
    if (targetRef?.current) {
      targetRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof targetRef.current.focus === 'function') {
        targetRef.current.focus();
      }
    }
  };

  const updateStudentRow = (studentKey, updater) => {
    setFormError(null);
    setSavedNotice('');
    setStudentRows(prev => prev.map(row => (row.student_key === studentKey ? updater(row) : row)));
  };

  const markStudentClean = studentKey => {
    updateStudentRow(studentKey, row => {
      const status = resolveStudentEntryStatus(row);
      const hasIssue =
        Number(row.unchecked_count || 0) > 0 ||
        Number(row.no_correction_count || 0) > 0 ||
        Number(row.poor_checking_count || 0) > 0 ||
        Number(row.wrong_answer_count || 0) > 0;
      if (status === 'checked' && !hasIssue) {
        return {
          ...row,
          entry_status: 'pending',
          is_checked: false,
          unchecked_count: 0,
          no_correction_count: 0,
          poor_checking_count: 0,
          wrong_answer_count: 0,
          remarks: '',
        };
      }
      return {
        ...row,
        entry_status: 'checked',
        is_checked: true,
        unchecked_count: 0,
        no_correction_count: 0,
        poor_checking_count: 0,
        wrong_answer_count: 0,
      };
    });
  };

  const markStudentNotPresent = studentKey => {
    updateStudentRow(studentKey, row => {
      const status = resolveStudentEntryStatus(row);
      if (status === 'not_present') {
        return {
          ...row,
          entry_status: 'pending',
          is_checked: false,
          unchecked_count: 0,
          no_correction_count: 0,
          poor_checking_count: 0,
          wrong_answer_count: 0,
          remarks: '',
        };
      }
      return {
        ...row,
        entry_status: 'not_present',
        is_checked: false,
        unchecked_count: 0,
        no_correction_count: 0,
        poor_checking_count: 0,
        wrong_answer_count: 0,
      };
    });
  };

  const setStudentMetric = (studentKey, fieldKey, rawValue) => {
    const parsed = rawValue === '' ? 0 : Math.max(0, parseInt(rawValue, 10) || 0);
    updateStudentRow(studentKey, row => {
      const next = { ...row, [fieldKey]: parsed };
      const currentStatus = resolveStudentEntryStatus(row);
      const hasMetrics =
        Number(next.unchecked_count || 0) > 0 ||
        Number(next.no_correction_count || 0) > 0 ||
        Number(next.poor_checking_count || 0) > 0 ||
        Number(next.wrong_answer_count || 0) > 0;
      const nextStatus =
        hasMetrics || currentStatus === 'checked'
          ? 'checked'
          : currentStatus === 'not_present'
            ? 'not_present'
            : Boolean(String(next.remarks || '').trim())
              ? 'checked'
              : 'pending';
      return {
        ...next,
        entry_status: nextStatus,
        is_checked: nextStatus === 'checked',
      };
    });
  };

  const setStudentRemarks = (studentKey, value) => {
    updateStudentRow(studentKey, row => {
      const currentStatus = resolveStudentEntryStatus(row);
      const nextStatus =
        currentStatus === 'not_present'
          ? 'not_present'
          : currentStatus === 'checked' || Boolean(value.trim())
            ? 'checked'
            : 'pending';
      return {
        ...row,
        remarks: value,
        entry_status: nextStatus,
        is_checked: nextStatus === 'checked',
      };
    });
  };

  const markVisibleClean = () => {
    setFormError(null);
    setSavedNotice('');
    const visibleKeys = new Set(filteredStudentRows.map(r => r.student_key));
    setStudentRows(prev =>
      prev.map(row =>
        visibleKeys.has(row.student_key) && resolveStudentEntryStatus(row) === 'pending'
          ? {
              ...row,
              entry_status: 'checked',
              is_checked: true,
              unchecked_count: 0,
              no_correction_count: 0,
              poor_checking_count: 0,
              wrong_answer_count: 0,
            }
          : row
      )
    );
  };

  const markVisibleNotPresent = () => {
    setFormError(null);
    setSavedNotice('');
    const visibleKeys = new Set(filteredStudentRows.map(r => r.student_key));
    setStudentRows(prev =>
      prev.map(row =>
        visibleKeys.has(row.student_key) && resolveStudentEntryStatus(row) === 'pending'
          ? {
              ...row,
              entry_status: 'not_present',
              is_checked: false,
              unchecked_count: 0,
              no_correction_count: 0,
              poor_checking_count: 0,
              wrong_answer_count: 0,
            }
          : row
      )
    );
  };

  const addExtraStudent = () => {
    const name = extraName.trim();
    if (!name) return;
    const key = `m:${name.toLowerCase()}`;
    if (studentRows.some(r => r.student_key === key)) {
      setFormError({ field: 'students', message: `"${name}" is already in the list.` });
      return;
    }
    setFormError(null);
    setSavedNotice('');
    setStudentRows(prev => [
      ...prev,
      {
        student_id: null,
        student_key: key,
        student_name: name,
        roll_order: prev.length + 1,
        entry_status: 'checked',
        is_checked: true,
        unchecked_count: 0,
        no_correction_count: 0,
        poor_checking_count: 0,
        wrong_answer_count: 0,
        remarks: '',
        worked_on: null,
        saved: false,
      },
    ]);
    setExtraName('');
  };

  const buildStudentEntriesPayload = () =>
    studentRows.map((row, idx) => {
      const entryStatus = resolveStudentEntryStatus(row);
      const isChecked = entryStatus === 'checked';
      return {
        student_id: row.student_id,
        student_key: row.student_key,
        student_name: row.student_name,
        roll_order: row.roll_order || idx + 1,
        entry_status: entryStatus,
        is_checked: isChecked,
        unchecked_count: isChecked ? Math.max(0, Number(row.unchecked_count || 0)) : 0,
        no_correction_count: isChecked ? Math.max(0, Number(row.no_correction_count || 0)) : 0,
        poor_checking_count: isChecked ? Math.max(0, Number(row.poor_checking_count || 0)) : 0,
        wrong_answer_count: isChecked ? Math.max(0, Number(row.wrong_answer_count || 0)) : 0,
        remarks: String(row.remarks || '').trim(),
      };
    });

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
      studentRows,
      mode: 'partial',
    });
    if (validationError) {
      setFormError(validationError);
      focusErrorField(validationError.field);
      return;
    }
    const result = await onLogProgress(duty, {
      worked_on: entry.worked_on || today,
      syllabus_week: duty.duty_type === 'routine' ? entry.syllabus_week : '',
      total_items: duty.duty_type === 'routine' ? entry.total_items : '',
      notes: entry.notes,
      student_entries: buildStudentEntriesPayload(),
    });
    if (result?.ok) {
      setSavedNotice(result.message || 'Partial progress saved.');
      setEntry(prev => ({
        ...prev,
        notes: '',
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
      studentRows,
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
      syllabus_week: duty.duty_type === 'routine' ? entry.syllabus_week : '',
      total_items: duty.duty_type === 'routine' ? entry.total_items : '',
      notes_to_teacher: entry.notes,
      student_entries: buildStudentEntriesPayload(),
    });
    if (result && !result.ok && result.error) {
      const lower = result.error.toLowerCase();
      const field = lower.includes('syllabus week')
        ? 'syllabus_week'
        : lower.includes('student')
          ? 'students'
          : 'general';
      setFormError({ field, message: result.error });
      focusErrorField(field);
    }
  };

  const completedCheckedFallback = savedRoundEntries.filter(
    r => resolveStudentEntryStatus(r) === 'checked'
  ).length;
  const completedNotPresentFallback = savedRoundEntries.filter(
    r => resolveStudentEntryStatus(r) === 'not_present'
  ).length;

  const completedFormTotals = {
    students: Number(
      latestReview?.students_checked_count ??
        (savedRoundEntries.length > 0 ? completedCheckedFallback : progress.studentsChecked) ??
        0
    ),
    notPresent: Number(
      latestReview?.students_not_present_count ??
        (savedRoundEntries.length > 0
          ? completedNotPresentFallback
          : progress.studentsNotPresent) ??
        0
    ),
    unchecked: Number(
      latestReview?.unchecked_count ??
        latestReview?.incomplete_or_absent_count ??
        progress.formCounts.unchecked_count
    ),
    noCorrection: Number(
      latestReview?.no_correction_count ??
        latestReview?.slightly_poor_count ??
        progress.formCounts.no_correction_count
    ),
    poorChecking: Number(
      latestReview?.poor_checking_count ??
        latestReview?.poor_count ??
        progress.formCounts.poor_checking_count
    ),
    wrongAnswer: Number(
      latestReview?.wrong_answer_count ??
        latestReview?.very_poor_count ??
        progress.formCounts.wrong_answer_count
    ),
  };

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
        className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl dark:bg-slate-950"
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

            <div className="flex items-center gap-2">
              {onDownloadForm && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDownloadForm(duty)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Form PDF
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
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
                ? 'Form summary'
                : action.kind === 'recheck'
                  ? 'Rechecking form'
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

              {/* CASE 2: Rechecker Workspace (Work Books Rechecking Report Per-Student Form) */}
              {action.kind === 'recheck' && (
                <div className="space-y-5">
                  {/* Live Round Progress Card */}
                  <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 p-4 dark:border-indigo-900/60 dark:from-indigo-950/30 dark:via-slate-950 dark:to-slate-900/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                          Work Books Rechecking Report · Round {duty.checking_round}
                        </p>
                        <div className="mt-1 flex flex-wrap items-baseline gap-2">
                          <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
                            {rowSummary.checkedCount}
                            {effectiveTarget > 0 ? ` / ${effectiveTarget}` : ''}
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            students checked
                            {rowSummary.notPresentCount > 0
                              ? ` · ${rowSummary.notPresentCount} book${rowSummary.notPresentCount === 1 ? '' : 's'} not present`
                              : ''}
                            {rowSummary.unsavedCount > 0
                              ? ` (${savedCount} saved + ${rowSummary.unsavedCount} unsaved)`
                              : savedCount > 0
                                ? ` · ${savedCount} saved`
                                : ''}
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
                          <span className="text-slate-500 dark:text-slate-400">Target</span>
                          <input
                            ref={totalItemsRef}
                            type="number"
                            min="0"
                            placeholder={
                              classStudents.length ? String(classStudents.length) : 'Opt.'
                            }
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
                            {projectedPercent}% accounted ({rowSummary.checkedCount} checked
                            {rowSummary.notPresentCount > 0
                              ? `, ${rowSummary.notPresentCount} not present`
                              : ''}
                            )
                          </span>
                          <span>
                            {Math.max(0, effectiveTarget - rowSummary.accountedCount)} remaining
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Form Metric Totals Strip */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-indigo-100 pt-2.5 text-[11px] dark:border-indigo-900/50">
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-900">
                        Clean: {rowSummary.cleanCount}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ring-1 ${
                          rowSummary.notPresentCount > 0
                            ? 'bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-950/50 dark:text-orange-200 dark:ring-orange-900'
                            : 'bg-white text-slate-600 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                        }`}
                      >
                        Not present: {rowSummary.notPresentCount}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700">
                        Unchecked: {rowSummary.unchecked_count}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-sky-700 shadow-sm ring-1 ring-sky-200 dark:bg-slate-900 dark:text-sky-300 dark:ring-sky-900">
                        No correction: {rowSummary.no_correction_count}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-amber-700 shadow-sm ring-1 ring-amber-200 dark:bg-slate-900 dark:text-amber-300 dark:ring-amber-900">
                        Poor checking: {rowSummary.poor_checking_count}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 font-semibold text-rose-700 shadow-sm ring-1 ring-rose-200 dark:bg-slate-900 dark:text-rose-300 dark:ring-rose-900">
                        Wrong answer: {rowSummary.wrong_answer_count}
                      </span>
                      {progress.latestSyllabusWeek && (
                        <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                          Through Week {progress.latestSyllabusWeek}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Work Date Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                    <div>
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        Log work done on
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Mark each student Clean, record issues found, or mark Book not present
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

                  {/* Per-Student Rechecking Form Table */}
                  <div
                    ref={studentTableRef}
                    tabIndex={-1}
                    className={`rounded-2xl border bg-white dark:bg-slate-950 ${
                      formError?.field === 'students'
                        ? 'border-rose-400 ring-2 ring-rose-100 dark:border-rose-700 dark:ring-rose-950/50'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {/* Toolbar */}
                    <div className="flex flex-col gap-2.5 border-b border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[
                            ['all', `All (${studentRows.length})`],
                            ['pending', `Pending (${rowSummary.pendingCount})`],
                            ['clean', `Clean (${rowSummary.cleanCount})`],
                            ['issues', `Issues (${rowSummary.issueStudentsCount})`],
                            ['not_present', `Not present (${rowSummary.notPresentCount})`],
                          ].map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setStudentFilter(id)}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                studentFilter === id
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="relative w-full sm:w-48">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="search"
                            value={studentQuery}
                            onChange={e => setStudentQuery(e.target.value)}
                            placeholder="Search student…"
                            className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-8 pr-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={markVisibleClean}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                        >
                          <CheckSquare className="h-3.5 w-3.5" />
                          Mark remaining clean
                        </button>
                        <button
                          type="button"
                          onClick={markVisibleNotPresent}
                          className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-800 hover:bg-orange-100 dark:border-orange-900 dark:bg-orange-950/50 dark:text-orange-200"
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Mark remaining not present
                        </button>
                      </div>
                    </div>

                    {/* Table */}
                    <div className="max-h-[420px] overflow-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100 text-[11px] font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                          <tr>
                            <th className="w-40 px-2.5 py-2 text-center">Status</th>
                            <th className="w-10 px-2 py-2 text-center">Sr.#</th>
                            <th className="min-w-[140px] px-2.5 py-2">Students&apos; Name</th>
                            <th className="w-20 px-1.5 py-2 text-center">Unchecked</th>
                            <th className="w-20 px-1.5 py-2 text-center">No correction</th>
                            <th className="w-20 px-1.5 py-2 text-center">Poor checking</th>
                            <th className="w-24 px-1.5 py-2 text-center">
                              Wrong answer by teacher
                            </th>
                            <th className="min-w-[130px] px-2.5 py-2">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredStudentRows.map(row => {
                            const status = resolveStudentEntryStatus(row);
                            const isChecked = status === 'checked';
                            const isNotPresent = status === 'not_present';
                            const hasIssue =
                              isChecked &&
                              (Number(row.unchecked_count || 0) > 0 ||
                                Number(row.no_correction_count || 0) > 0 ||
                                Number(row.poor_checking_count || 0) > 0 ||
                                Number(row.wrong_answer_count || 0) > 0);
                            const isClean = isChecked && !hasIssue;
                            return (
                              <tr
                                key={row.student_key}
                                className={
                                  isNotPresent
                                    ? 'bg-orange-50/45 text-slate-500 dark:bg-orange-950/15 dark:text-slate-400'
                                    : isChecked
                                      ? hasIssue
                                        ? 'bg-amber-50/40 dark:bg-amber-950/10'
                                        : 'bg-emerald-50/35 dark:bg-emerald-950/10'
                                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                                }
                              >
                                <td className="px-2 py-1.5">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      aria-label={`Mark ${row.student_name} clean`}
                                      aria-pressed={isClean}
                                      title={
                                        isClean
                                          ? 'Marked clean (click to clear)'
                                          : 'Mark clean (0 issues)'
                                      }
                                      onClick={() => markStudentClean(row.student_key)}
                                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition ${
                                        isClean
                                          ? 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                                          : 'border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
                                      }`}
                                    >
                                      <Check className="h-3 w-3" />
                                      Clean
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Mark ${row.student_name} book not present`}
                                      aria-pressed={isNotPresent}
                                      title={
                                        isNotPresent
                                          ? 'Book not present / not rechecked (click to clear)'
                                          : 'Mark book not present / not rechecked'
                                      }
                                      onClick={() => markStudentNotPresent(row.student_key)}
                                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-bold transition ${
                                        isNotPresent
                                          ? 'bg-orange-600 text-white shadow-sm hover:bg-orange-700'
                                          : 'border border-slate-200 bg-white text-slate-600 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-orange-950/30'
                                      }`}
                                    >
                                      <UserX className="h-3 w-3" />
                                      Not present
                                    </button>
                                  </div>
                                </td>
                                <td className="px-2 py-1.5 text-center font-semibold text-slate-500">
                                  {row.roll_order}
                                </td>
                                <td className="px-2.5 py-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`font-semibold ${
                                        isNotPresent
                                          ? 'text-slate-500 line-through decoration-slate-300 dark:text-slate-400'
                                          : 'text-slate-800 dark:text-slate-100'
                                      }`}
                                    >
                                      {row.student_name}
                                    </span>
                                    {isNotPresent && (
                                      <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold text-orange-800 dark:bg-orange-950 dark:text-orange-200">
                                        Book not present
                                      </span>
                                    )}
                                    {row.saved && (
                                      <span className="rounded bg-indigo-100 px-1 py-0.5 text-[9px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                                        Saved
                                      </span>
                                    )}
                                  </div>
                                </td>
                                {FORM_METRIC_FIELDS.map(metric => {
                                  const val = Number(row[metric.key] || 0);
                                  return (
                                    <td key={metric.key} className="px-1 py-1.5 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        disabled={isNotPresent}
                                        aria-label={`${row.student_name} ${metric.label}`}
                                        value={isNotPresent || val === 0 ? '' : val}
                                        placeholder={isNotPresent ? '—' : '0'}
                                        onChange={e =>
                                          setStudentMetric(
                                            row.student_key,
                                            metric.key,
                                            e.target.value
                                          )
                                        }
                                        className={`h-7 w-14 rounded border px-1.5 text-center text-xs font-bold outline-none focus:border-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-900/60 ${
                                          val > 0 && !isNotPresent
                                            ? 'border-amber-300 bg-white text-amber-900 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200'
                                            : 'border-slate-200 bg-white/80 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                                        }`}
                                      />
                                    </td>
                                  );
                                })}
                                <td className="px-2 py-1.5">
                                  <input
                                    type="text"
                                    aria-label={`${row.student_name} remarks`}
                                    value={row.remarks}
                                    placeholder={
                                      isNotPresent ? 'Book not present / reason…' : 'Optional note…'
                                    }
                                    onChange={e =>
                                      setStudentRemarks(row.student_key, e.target.value)
                                    }
                                    className="h-7 w-full min-w-[110px] rounded border border-slate-200 bg-white px-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                          {filteredStudentRows.length === 0 && (
                            <tr>
                              <td
                                colSpan={8}
                                className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                              >
                                {studentRows.length === 0
                                  ? 'No active students found in this class. Add a student below to begin.'
                                  : 'No students match this filter.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                        <tfoot className="sticky bottom-0 border-t-2 border-slate-300 bg-slate-100 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                          <tr>
                            <td colSpan={3} className="px-3 py-2">
                              Total ({rowSummary.checkedCount} checked
                              {rowSummary.notPresentCount > 0
                                ? ` · ${rowSummary.notPresentCount} not present`
                                : ''}
                              )
                            </td>
                            <td className="px-1.5 py-2 text-center">
                              {rowSummary.unchecked_count}
                            </td>
                            <td className="px-1.5 py-2 text-center">
                              {rowSummary.no_correction_count}
                            </td>
                            <td className="px-1.5 py-2 text-center">
                              {rowSummary.poor_checking_count}
                            </td>
                            <td className="px-1.5 py-2 text-center">
                              {rowSummary.wrong_answer_count}
                            </td>
                            <td className="px-2.5 py-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {rowSummary.cleanCount} clean
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Add Unlisted Student Strip */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/30">
                      <input
                        type="text"
                        value={extraName}
                        onChange={e => setExtraName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addExtraStudent();
                          }
                        }}
                        placeholder="Add unlisted student name (optional)…"
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={addExtraStudent}
                        disabled={!extraName.trim()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add student
                      </button>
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

                  {/* Remarks / Corrective Actions */}
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Remarks / Corrective Actions (prints on report form)
                    <textarea
                      rows={3}
                      className={`${fieldClass} mt-1.5 font-normal`}
                      placeholder="e.g. Checker asked to verify page-by-page dates and ensure student corrections are completed…"
                      value={entry.notes}
                      onChange={e => {
                        setFormError(null);
                        setSavedNotice('');
                        setEntry(prev => ({ ...prev, notes: e.target.value }));
                      }}
                    />
                  </label>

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
                        : `Save partial progress${
                            rowSummary.unsavedCount > 0
                              ? ` (+${rowSummary.unsavedCount} student${rowSummary.unsavedCount === 1 ? '' : 's'})`
                              : ''
                          }`}
                    </button>

                    <div className="flex items-center gap-2 pt-1">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Or finish this round ({rowSummary.checkedCount} checked
                        {rowSummary.notPresentCount > 0
                          ? ` · ${rowSummary.notPresentCount} not present`
                          : ''}
                        )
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
                      : progress.loggedItems > 0 || progress.studentsNotPresent > 0
                        ? `Rechecking is in progress (${progress.loggedItems} students checked${
                            progress.studentsNotPresent > 0
                              ? `, ${progress.studentsNotPresent} books not present`
                              : ''
                          } so far). Check the Daily timeline tab to see updates.`
                        : 'No rechecking progress has been logged yet.'}
                  </p>
                </div>
              )}

              {/* CASE 4: Completed Summary */}
              {duty.status === 'completed' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                        <FileCheck2 className="h-5 w-5" />
                        <h3 className="font-bold">Work Books Rechecking Report · Completed</h3>
                      </div>
                      {onDownloadForm && (
                        <button
                          type="button"
                          onClick={() => onDownloadForm(duty)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download exact form PDF
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-emerald-700/90 dark:text-emerald-300/90">
                      {completedFormTotals.students} students checked
                      {completedFormTotals.notPresent > 0
                        ? ` · ${completedFormTotals.notPresent} book${completedFormTotals.notPresent === 1 ? '' : 's'} not present`
                        : ''}
                      {latestReview?.syllabus_week
                        ? ` · Syllabus covered through Week ${latestReview.syllabus_week}`
                        : ''}
                      {latestReview?.reviewed_on
                        ? ` · Finalized on ${formatShortDate(latestReview.reviewed_on)}`
                        : ''}
                    </p>

                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        ['Unchecked', completedFormTotals.unchecked],
                        ['No correction', completedFormTotals.noCorrection],
                        ['Poor checking', completedFormTotals.poorChecking],
                        ['Wrong answer', completedFormTotals.wrongAnswer],
                      ].map(([label, val]) => (
                        <div
                          key={label}
                          className="rounded-xl bg-white/90 p-2.5 text-center shadow-sm dark:bg-slate-900/80"
                        >
                          <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                            {val}
                          </p>
                          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            {label}
                          </p>
                        </div>
                      ))}
                    </div>

                    {latestReview?.notes_to_teacher && (
                      <div className="mt-3 rounded-xl bg-white/80 p-3 text-xs text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                        <p className="font-bold text-slate-500 dark:text-slate-400">
                          Remarks / Corrective Actions
                        </p>
                        <p className="mt-1 whitespace-pre-wrap">{latestReview.notes_to_teacher}</p>
                      </div>
                    )}
                  </div>

                  {savedRoundEntries.length > 0 && (
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                      <div className="max-h-80 overflow-auto">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="sticky top-0 border-b border-slate-200 bg-slate-100 text-[11px] font-bold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                            <tr>
                              <th className="w-10 px-2.5 py-2 text-center">Sr.#</th>
                              <th className="px-2.5 py-2">Students&apos; Name</th>
                              <th className="px-2 py-2 text-center">Unchecked</th>
                              <th className="px-2 py-2 text-center">No corr.</th>
                              <th className="px-2 py-2 text-center">Poor chk.</th>
                              <th className="px-2 py-2 text-center">Wrong ans.</th>
                              <th className="px-2.5 py-2">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {savedRoundEntries.map((row, idx) => {
                              const isNotPresent = resolveStudentEntryStatus(row) === 'not_present';
                              return (
                                <tr
                                  key={row.id || row.student_key}
                                  className={
                                    isNotPresent
                                      ? 'bg-orange-50/40 text-slate-500 dark:bg-orange-950/15 dark:text-slate-400'
                                      : ''
                                  }
                                >
                                  <td className="px-2.5 py-1.5 text-center text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="px-2.5 py-1.5 font-semibold">
                                    {row.student_name}
                                  </td>
                                  <td className="px-2 py-1.5 text-center">
                                    {isNotPresent ? '' : row.unchecked_count || ''}
                                  </td>
                                  <td className="px-2 py-1.5 text-center">
                                    {isNotPresent ? '' : row.no_correction_count || ''}
                                  </td>
                                  <td className="px-2 py-1.5 text-center">
                                    {isNotPresent ? '' : row.poor_checking_count || ''}
                                  </td>
                                  <td className="px-2 py-1.5 text-center">
                                    {isNotPresent ? '' : row.wrong_answer_count || ''}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                                    {isNotPresent ? (
                                      <span className="inline-flex flex-wrap items-center gap-1">
                                        <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800 dark:bg-orange-950 dark:text-orange-200">
                                          Book not present / Not rechecked
                                        </span>
                                        {row.remarks ? <span>{row.remarks}</span> : null}
                                      </span>
                                    ) : (
                                      row.remarks
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold dark:border-slate-700 dark:bg-slate-900">
                            <tr>
                              <td colSpan={2} className="px-2.5 py-2">
                                Total ({completedFormTotals.students} checked
                                {completedFormTotals.notPresent > 0
                                  ? ` · ${completedFormTotals.notPresent} not present`
                                  : ''}
                                )
                              </td>
                              <td className="px-2 py-2 text-center">
                                {completedFormTotals.unchecked}
                              </td>
                              <td className="px-2 py-2 text-center">
                                {completedFormTotals.noCorrection}
                              </td>
                              <td className="px-2 py-2 text-center">
                                {completedFormTotals.poorChecking}
                              </td>
                              <td className="px-2 py-2 text-center">
                                {completedFormTotals.wrongAnswer}
                              </td>
                              <td />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Daily Timeline */}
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
                    const notPresentCount = Number(log.students_not_present_count || 0);
                    const hasFormCols =
                      Number(log.students_checked_count || 0) > 0 ||
                      notPresentCount > 0 ||
                      Number(log.unchecked_count || 0) > 0 ||
                      Number(log.no_correction_count || 0) > 0 ||
                      Number(log.poor_checking_count || 0) > 0 ||
                      Number(log.wrong_answer_count || 0) > 0;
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
                            {count > 0
                              ? `+${count} student${count === 1 ? '' : 's'}`
                              : notPresentCount > 0
                                ? `${notPresentCount} book${notPresentCount === 1 ? '' : 's'} not present`
                                : 'Status update'}
                          </span>
                          {notPresentCount > 0 && count > 0 && (
                            <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-800 dark:bg-orange-950 dark:text-orange-200">
                              +{notPresentCount} not present
                            </span>
                          )}
                          {log.syllabus_week && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                              Week {log.syllabus_week}
                            </span>
                          )}
                        </div>

                        {count > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {(hasFormCols ? FORM_METRIC_FIELDS : QUALITY_FIELDS).map(f => {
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
