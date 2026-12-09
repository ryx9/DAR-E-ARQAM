export const FORM_METRIC_FIELDS = [
  {
    key: 'unchecked_count',
    label: 'Unchecked',
    shortLabel: 'Unchecked',
    accent: 'slate',
    description: 'Notebooks or pages left unchecked',
  },
  {
    key: 'no_correction_count',
    label: 'No correction',
    shortLabel: 'No corr.',
    accent: 'sky',
    description: 'Mistakes marked without correction follow-up',
  },
  {
    key: 'poor_checking_count',
    label: 'Poor checking',
    shortLabel: 'Poor chk.',
    accent: 'amber',
    description: 'Careless or incomplete checking',
  },
  {
    key: 'wrong_answer_count',
    label: 'Wrong answer by the teacher',
    shortLabel: 'Wrong ans.',
    accent: 'rose',
    description: 'Incorrect solution/marking by teacher',
  },
];

export const QUALITY_FIELDS = [
  {
    key: 'satisfactory_count',
    label: 'Satisfactory',
    shortLabel: 'Sat',
    accent: 'emerald',
    description: 'Accurate, well-checked work',
  },
  {
    key: 'slightly_poor_count',
    label: 'Slightly poor',
    shortLabel: 'Sl. poor',
    accent: 'sky',
    description: 'Minor missed details or slips',
  },
  {
    key: 'poor_count',
    label: 'Poor checking',
    shortLabel: 'Poor',
    accent: 'amber',
    description: 'Noticeable marking errors',
  },
  {
    key: 'very_poor_count',
    label: 'Very poor checking',
    shortLabel: 'V. poor',
    accent: 'rose',
    description: 'Serious unchecked or wrong marks',
  },
  {
    key: 'incomplete_or_absent_count',
    label: 'Incomplete / absent',
    shortLabel: 'Inc/Abs',
    accent: 'slate',
    description: 'Missing work or absent student',
  },
];

export const MATERIAL_LABELS = {
  book: 'Book',
  notebook: 'Notebook',
  workbook: 'Workbook',
};

export const DUTY_STATUS_META = {
  checking: {
    label: 'Checking',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
    border: 'border-l-amber-400',
  },
  awaiting_recheck: {
    label: 'Ready to recheck',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-200',
    border: 'border-l-blue-500',
  },
  in_progress: {
    label: 'In progress',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200',
    border: 'border-l-indigo-500',
  },
  returned: {
    label: 'Returned',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-200',
    border: 'border-l-rose-500',
  },
  completed: {
    label: 'Completed',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
    border: 'border-l-emerald-500',
  },
  cancelled: {
    label: 'Removed',
    badge: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    border: 'border-l-slate-400',
  },
};

export function pktDate(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function shiftIsoDate(isoDate, deltaDays) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffIsoDays(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const [fy, fm, fd] = String(fromIso).split('-').map(Number);
  const [ty, tm, td] = String(toIso).split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

export function formatDayHeading(isoDate, todayStr = pktDate()) {
  if (!isoDate) return 'Unknown date';
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
  const delta = diffIsoDays(todayStr, isoDate);
  if (delta === 0) return `Today — ${formatted}`;
  if (delta === -1) return `Yesterday — ${formatted}`;
  return formatted;
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export function formatPktTime(isoTimestamp) {
  if (!isoTimestamp) return '';
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

export function logItemsCount(entry) {
  if (!entry) return 0;
  if (Number(entry.students_checked_count || 0) > 0) {
    return Number(entry.students_checked_count);
  }
  const computed =
    Number(entry.very_poor_count || 0) +
    Number(entry.poor_count || 0) +
    Number(entry.slightly_poor_count || 0) +
    Number(entry.satisfactory_count || 0) +
    Number(entry.incomplete_or_absent_count || 0);
  if (computed > 0) return computed;
  return Number(entry.items_checked || 0);
}

export function resolveStudentEntryStatus(entry) {
  if (!entry) return 'pending';
  if (entry.entry_status === 'not_present') return 'not_present';
  if (entry.entry_status === 'checked' || entry.is_checked === true) return 'checked';
  if (entry.entry_status === 'pending' || entry.is_checked === false) return 'pending';
  return 'checked';
}

export function summarizeDutyProgress(duty, progressLogs = [], studentEntries = []) {
  const counts = {
    very_poor_count: 0,
    poor_count: 0,
    slightly_poor_count: 0,
    satisfactory_count: 0,
    incomplete_or_absent_count: 0,
  };
  const formCounts = {
    unchecked_count: 0,
    no_correction_count: 0,
    poor_checking_count: 0,
    wrong_answer_count: 0,
    clean_count: 0,
  };
  if (!duty) {
    return {
      loggedItems: 0,
      studentsChecked: 0,
      studentsNotPresent: 0,
      counts,
      formCounts,
      latestSyllabusWeek: null,
      lastWorkedOn: null,
      entriesCount: 0,
      partialCount: 0,
      percent: null,
      remainingItems: null,
      roundLogs: [],
      roundStudentEntries: [],
      roundNotPresentEntries: [],
    };
  }
  const round = Number(duty.checking_round || 1);
  const roundLogs = progressLogs
    .filter(log => log.duty_id === duty.id && Number(log.review_round) === round)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  const roundAllEntries = studentEntries
    .filter(entry => {
      if (entry.duty_id !== duty.id || Number(entry.review_round) !== round) return false;
      const st = resolveStudentEntryStatus(entry);
      return st === 'checked' || st === 'not_present';
    })
    .sort(
      (a, b) =>
        Number(a.roll_order || 0) - Number(b.roll_order || 0) ||
        String(a.student_name || '').localeCompare(String(b.student_name || ''))
    );

  const roundStudentEntries = roundAllEntries.filter(
    entry => resolveStudentEntryStatus(entry) === 'checked'
  );
  const roundNotPresentEntries = roundAllEntries.filter(
    entry => resolveStudentEntryStatus(entry) === 'not_present'
  );

  let latestSyllabusWeek = null;
  let lastWorkedOn = null;
  let partialCount = 0;

  for (const log of roundLogs) {
    if (log.entry_type === 'progress') partialCount += 1;
    if (latestSyllabusWeek === null && log.syllabus_week) {
      latestSyllabusWeek = Number(log.syllabus_week);
    }
    if (!lastWorkedOn || (log.worked_on && log.worked_on > lastWorkedOn)) {
      lastWorkedOn = log.worked_on || lastWorkedOn;
    }
  }

  let loggedItems = 0;
  let studentsChecked = 0;
  let studentsNotPresent = 0;

  if (roundAllEntries.length > 0) {
    studentsChecked = roundStudentEntries.length;
    studentsNotPresent = roundNotPresentEntries.length;
    for (const row of roundStudentEntries) {
      const u = Number(row.unchecked_count || 0);
      const nc = Number(row.no_correction_count || 0);
      const pc = Number(row.poor_checking_count || 0);
      const wa = Number(row.wrong_answer_count || 0);
      formCounts.unchecked_count += u;
      formCounts.no_correction_count += nc;
      formCounts.poor_checking_count += pc;
      formCounts.wrong_answer_count += wa;
      if (u === 0 && nc === 0 && pc === 0 && wa === 0) {
        formCounts.clean_count += 1;
      }
      if (!lastWorkedOn || (row.worked_on && row.worked_on > lastWorkedOn)) {
        lastWorkedOn = row.worked_on || lastWorkedOn;
      }
    }
    for (const row of roundNotPresentEntries) {
      if (!lastWorkedOn || (row.worked_on && row.worked_on > lastWorkedOn)) {
        lastWorkedOn = row.worked_on || lastWorkedOn;
      }
    }
    counts.very_poor_count = formCounts.wrong_answer_count;
    counts.poor_count = formCounts.poor_checking_count;
    counts.slightly_poor_count = formCounts.no_correction_count;
    counts.incomplete_or_absent_count = formCounts.unchecked_count;
    counts.satisfactory_count = formCounts.clean_count;
    loggedItems = studentsChecked;
  } else {
    for (const log of roundLogs) {
      counts.very_poor_count += Number(log.very_poor_count || 0);
      counts.poor_count += Number(log.poor_count || 0);
      counts.slightly_poor_count += Number(log.slightly_poor_count || 0);
      counts.satisfactory_count += Number(log.satisfactory_count || 0);
      counts.incomplete_or_absent_count += Number(log.incomplete_or_absent_count || 0);
      formCounts.unchecked_count += Number(
        log.unchecked_count ?? log.incomplete_or_absent_count ?? 0
      );
      formCounts.no_correction_count += Number(
        log.no_correction_count ?? log.slightly_poor_count ?? 0
      );
      formCounts.poor_checking_count += Number(log.poor_checking_count ?? log.poor_count ?? 0);
      formCounts.wrong_answer_count += Number(log.wrong_answer_count ?? log.very_poor_count ?? 0);
      formCounts.clean_count += Number(log.satisfactory_count || 0);
      studentsChecked += Number(log.students_checked_count || 0);
      studentsNotPresent += Number(log.students_not_present_count || 0);
    }
    loggedItems =
      studentsChecked > 0
        ? studentsChecked
        : counts.very_poor_count +
          counts.poor_count +
          counts.slightly_poor_count +
          counts.satisfactory_count +
          counts.incomplete_or_absent_count;
  }

  const totalItems =
    duty.total_items !== null && duty.total_items !== undefined && Number(duty.total_items) > 0
      ? Number(duty.total_items)
      : null;

  const accountedItems =
    roundAllEntries.length > 0 || studentsChecked > 0 || studentsNotPresent > 0
      ? studentsChecked + studentsNotPresent
      : loggedItems;
  const percent = totalItems
    ? Math.min(100, Math.round((accountedItems / totalItems) * 100))
    : null;
  const remainingItems = totalItems ? Math.max(0, totalItems - accountedItems) : null;

  return {
    loggedItems,
    studentsChecked,
    studentsNotPresent,
    counts,
    formCounts,
    latestSyllabusWeek,
    lastWorkedOn,
    entriesCount: roundLogs.length,
    partialCount,
    percent,
    remainingItems,
    roundLogs,
    roundStudentEntries,
    roundNotPresentEntries,
  };
}

export function getDutyUrgency(duty, todayStr = pktDate()) {
  if (!duty || duty.status === 'completed' || duty.status === 'cancelled') {
    return { deadline: null, isOverdue: false, daysDelta: null, label: null, tone: 'neutral' };
  }
  const deadline =
    duty.duty_type === 'exam' && ['checking', 'returned'].includes(duty.status)
      ? duty.checking_deadline
      : ['awaiting_recheck', 'in_progress'].includes(duty.status)
        ? duty.rechecking_deadline
        : null;

  if (!deadline) {
    return {
      deadline: null,
      isOverdue: false,
      daysDelta: null,
      label: 'No due date',
      tone: 'neutral',
    };
  }
  const daysDelta = diffIsoDays(todayStr, deadline);
  if (daysDelta < 0) {
    const overdueDays = Math.abs(daysDelta);
    return {
      deadline,
      isOverdue: true,
      daysDelta,
      label: `Overdue ${overdueDays}d`,
      tone: 'overdue',
    };
  }
  if (daysDelta === 0) {
    return { deadline, isOverdue: false, daysDelta, label: 'Due today', tone: 'soon' };
  }
  if (daysDelta === 1) {
    return { deadline, isOverdue: false, daysDelta, label: 'Due tomorrow', tone: 'soon' };
  }
  if (daysDelta <= 3) {
    return { deadline, isOverdue: false, daysDelta, label: `Due in ${daysDelta}d`, tone: 'soon' };
  }
  return {
    deadline,
    isOverdue: false,
    daysDelta,
    label: `Due ${formatShortDate(deadline)}`,
    tone: 'normal',
  };
}

export function getDutyActionState(duty, userId, canManage) {
  if (!duty) return { kind: 'view_only', isMine: false, isRechecker: false, isChecker: false };
  const uid = String(userId || '');
  const isRechecker = Boolean(uid && String(duty.rechecker_id) === uid);
  const isChecker = Boolean(uid && String(duty.checker_id) === uid);
  const isMine = isRechecker || isChecker;

  if (duty.status === 'completed' || duty.status === 'cancelled') {
    return { kind: 'completed', isMine, isRechecker, isChecker };
  }
  if (duty.duty_type === 'exam' && ['checking', 'returned'].includes(duty.status)) {
    if (isChecker || canManage) {
      return { kind: 'checker_handover', isMine, isRechecker, isChecker };
    }
    if (isRechecker) {
      return { kind: 'waiting_handover', isMine, isRechecker, isChecker };
    }
    return { kind: 'view_only', isMine, isRechecker, isChecker };
  }
  if (['awaiting_recheck', 'in_progress'].includes(duty.status)) {
    if (isRechecker || canManage) {
      return { kind: 'recheck', isMine, isRechecker, isChecker };
    }
    return { kind: 'waiting_recheck', isMine, isRechecker, isChecker };
  }
  return { kind: 'view_only', isMine, isRechecker, isChecker };
}

export function sortDutiesForWorkspace(duties, userId, canManage, todayStr = pktDate()) {
  const rank = duty => {
    const action = getDutyActionState(duty, userId, canManage);
    const urgency = getDutyUrgency(duty, todayStr);
    if (duty.status === 'completed') return 50;
    if (action.kind === 'recheck') {
      if (urgency.isOverdue) return 1;
      if (duty.status === 'in_progress') return 2;
      return 3;
    }
    if (action.kind === 'checker_handover') {
      if (urgency.isOverdue) return 4;
      return 5;
    }
    if (action.kind === 'waiting_handover') return 10;
    if (action.kind === 'waiting_recheck') return 11;
    return 20;
  };

  return [...duties].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    const ua = getDutyUrgency(a, todayStr);
    const ub = getDutyUrgency(b, todayStr);
    if (ua.deadline && ub.deadline && ua.deadline !== ub.deadline) {
      return ua.deadline.localeCompare(ub.deadline);
    }
    if (ua.deadline && !ub.deadline) return -1;
    if (!ua.deadline && ub.deadline) return 1;
    return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
  });
}

export function groupLogsByDay(logs = [], dutiesById = new Map(), staffMap = new Map()) {
  const dayMap = new Map();

  const sorted = [...logs].sort((a, b) => {
    const dateCmp = String(b.worked_on || '').localeCompare(String(a.worked_on || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });

  for (const log of sorted) {
    const dateKey = log.worked_on || 'unknown';
    const items = logItemsCount(log);
    const duty = dutiesById.get(log.duty_id) || null;
    const actorId = String(log.actor_id || '');
    const actorName = staffMap.get(actorId) || 'Staff member';

    if (!dayMap.has(dateKey)) {
      dayMap.set(dateKey, {
        date: dateKey,
        totalItems: 0,
        totalEntries: 0,
        partialEntries: 0,
        completedEntries: 0,
        returnedEntries: 0,
        recheckerMap: new Map(),
        entries: [],
      });
    }
    const bucket = dayMap.get(dateKey);
    bucket.totalItems += items;
    bucket.totalEntries += 1;
    if (log.entry_type === 'progress') bucket.partialEntries += 1;
    if (log.entry_type === 'completed') bucket.completedEntries += 1;
    if (log.entry_type === 'returned') bucket.returnedEntries += 1;

    if (!bucket.recheckerMap.has(actorId)) {
      bucket.recheckerMap.set(actorId, {
        id: actorId,
        name: actorName,
        items: 0,
        entries: 0,
        dutyIds: new Set(),
      });
    }
    const rec = bucket.recheckerMap.get(actorId);
    rec.items += items;
    rec.entries += 1;
    if (log.duty_id) rec.dutyIds.add(log.duty_id);

    bucket.entries.push({
      ...log,
      items,
      duty,
      actorName,
    });
  }

  return [...dayMap.values()].map(bucket => ({
    date: bucket.date,
    totalItems: bucket.totalItems,
    totalEntries: bucket.totalEntries,
    partialEntries: bucket.partialEntries,
    completedEntries: bucket.completedEntries,
    returnedEntries: bucket.returnedEntries,
    recheckers: [...bucket.recheckerMap.values()]
      .map(r => ({
        id: r.id,
        name: r.name,
        items: r.items,
        entries: r.entries,
        dutiesCount: r.dutyIds.size,
      }))
      .sort((a, b) => b.items - a.items || b.entries - a.entries),
    entries: bucket.entries,
  }));
}

export function buildDailyActivitySeries(logs = [], endDateStr = pktDate(), days = 14) {
  const byDate = new Map();
  for (const log of logs) {
    const key = log.worked_on;
    if (!key) continue;
    const prev = byDate.get(key) || {
      totalItems: 0,
      entriesCount: 0,
      completedCount: 0,
      partialCount: 0,
    };
    prev.totalItems += logItemsCount(log);
    prev.entriesCount += 1;
    if (log.entry_type === 'completed') prev.completedCount += 1;
    if (log.entry_type === 'progress') prev.partialCount += 1;
    byDate.set(key, prev);
  }

  const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = shiftIsoDate(endDateStr, -i);
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const weekday = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      weekday: 'short',
    }).format(dt);
    const shortLabel = `${d} ${new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      month: 'short',
    }).format(dt)}`;
    const stats = byDate.get(date) || {
      totalItems: 0,
      entriesCount: 0,
      completedCount: 0,
      partialCount: 0,
    };
    series.push({
      date,
      weekday,
      shortLabel,
      ...stats,
    });
  }
  return series;
}

export function mergeClassStudentRows({ classStudents = [], savedEntries = [] } = {}) {
  const byKey = new Map();
  const ordered = [];

  classStudents.forEach((student, idx) => {
    const id = String(student.id ?? student.studentid ?? '');
    const key = `s:${id}`;
    const row = {
      student_id: id,
      student_key: key,
      student_name: student.name || 'Student',
      roll_order: idx + 1,
      entry_status: 'pending',
      is_checked: false,
      unchecked_count: 0,
      no_correction_count: 0,
      poor_checking_count: 0,
      wrong_answer_count: 0,
      remarks: '',
      worked_on: null,
      saved: false,
    };
    byKey.set(key, row);
    ordered.push(row);
  });

  savedEntries.forEach((entry, idx) => {
    const sid = entry.student_id ? String(entry.student_id) : null;
    const key =
      entry.student_key ||
      (sid ? `s:${sid}` : `m:${String(entry.student_name || `row-${idx}`).toLowerCase()}`);
    const existing = byKey.get(key);
    const status = resolveStudentEntryStatus(entry);
    const isChecked = status === 'checked';
    const hydrated = {
      student_id: sid,
      student_key: key,
      student_name: entry.student_name || existing?.student_name || 'Student',
      roll_order: existing?.roll_order || Number(entry.roll_order || ordered.length + 1),
      entry_status: status,
      is_checked: isChecked,
      unchecked_count: isChecked ? Math.max(0, Number(entry.unchecked_count || 0)) : 0,
      no_correction_count: isChecked ? Math.max(0, Number(entry.no_correction_count || 0)) : 0,
      poor_checking_count: isChecked ? Math.max(0, Number(entry.poor_checking_count || 0)) : 0,
      wrong_answer_count: isChecked ? Math.max(0, Number(entry.wrong_answer_count || 0)) : 0,
      remarks: String(entry.remarks || ''),
      worked_on: entry.worked_on || null,
      saved: status !== 'pending',
    };
    if (existing) {
      Object.assign(existing, hydrated);
    } else {
      byKey.set(key, hydrated);
      ordered.push(hydrated);
    }
  });

  return ordered;
}

export function summarizeStudentRows(rows = []) {
  const summary = {
    totalStudents: rows.length,
    checkedCount: 0,
    notPresentCount: 0,
    accountedCount: 0,
    pendingCount: 0,
    unsavedCheckedCount: 0,
    unsavedNotPresentCount: 0,
    unsavedCount: 0,
    unchecked_count: 0,
    no_correction_count: 0,
    poor_checking_count: 0,
    wrong_answer_count: 0,
    cleanCount: 0,
    issueStudentsCount: 0,
  };
  for (const r of rows) {
    const status = resolveStudentEntryStatus(r);
    if (status === 'pending') continue;
    summary.accountedCount += 1;
    if (!r.saved) summary.unsavedCount += 1;
    if (status === 'not_present') {
      summary.notPresentCount += 1;
      if (!r.saved) summary.unsavedNotPresentCount += 1;
      continue;
    }
    summary.checkedCount += 1;
    if (!r.saved) summary.unsavedCheckedCount += 1;
    const u = Math.max(0, Number(r.unchecked_count || 0));
    const nc = Math.max(0, Number(r.no_correction_count || 0));
    const pc = Math.max(0, Number(r.poor_checking_count || 0));
    const wa = Math.max(0, Number(r.wrong_answer_count || 0));
    summary.unchecked_count += u;
    summary.no_correction_count += nc;
    summary.poor_checking_count += pc;
    summary.wrong_answer_count += wa;
    if (u === 0 && nc === 0 && pc === 0 && wa === 0) {
      summary.cleanCount += 1;
    } else {
      summary.issueStudentsCount += 1;
    }
  }
  summary.pendingCount = Math.max(0, summary.totalStudents - summary.accountedCount);
  return summary;
}

export function validateRecheckingSubmission({ duty, entry, progress, studentRows, mode }) {
  const isRoutine = duty?.duty_type === 'routine';
  const rawWeek = String(entry?.syllabus_week ?? '').trim();
  const rawTotal = String(entry?.total_items ?? '').trim();
  const notes = String(entry?.notes ?? '').trim();
  const hasStudentRows = Array.isArray(studentRows);

  if (isRoutine && rawTotal !== '') {
    if (!/^\d+$/.test(rawTotal)) {
      return {
        field: 'total_items',
        message: 'Bundle size must be a whole number (0 or higher).',
      };
    }
  }

  if (isRoutine && rawWeek !== '') {
    if (!/^\d+$/.test(rawWeek) || Number(rawWeek) < 1) {
      return {
        field: 'syllabus_week',
        message: 'Syllabus week must be a positive whole number (e.g. 10).',
      };
    }
  }

  if (hasStudentRows) {
    const checkedRows = studentRows.filter(r => resolveStudentEntryStatus(r) === 'checked');
    const notPresentRows = studentRows.filter(r => resolveStudentEntryStatus(r) === 'not_present');
    const accountedCount = checkedRows.length + notPresentRows.length;

    for (const row of checkedRows) {
      for (const f of FORM_METRIC_FIELDS) {
        const val = row[f.key];
        if (val !== '' && val !== null && val !== undefined) {
          const n = Number(val);
          if (!Number.isInteger(n) || n < 0) {
            return {
              field: 'students',
              message: `${row.student_name}: ${f.label} must be a whole number (0 or higher).`,
            };
          }
        }
      }
    }

    if (mode === 'partial') {
      if (accountedCount === 0 && !notes && !(isRoutine && rawWeek !== '')) {
        return {
          field: 'students',
          message:
            'Mark at least one student clean or not present, or add a progress note before saving partial progress.',
        };
      }
      return null;
    }

    if (accountedCount === 0) {
      return {
        field: 'students',
        message:
          mode === 'returned'
            ? 'Mark at least one student clean, with issues, or not present before returning this recheck.'
            : 'Mark at least one student clean, with issues, or not present before marking this recheck complete.',
      };
    }
  } else {
    const batchCount = QUALITY_FIELDS.reduce(
      (sum, f) => sum + Math.max(0, Number(entry?.[f.key] || 0)),
      0
    );
    if (mode === 'partial') {
      if (batchCount === 0 && !notes && !(isRoutine && rawWeek !== '')) {
        return {
          field: 'counts',
          message:
            'Add at least one rechecked item or a progress note before saving partial progress.',
        };
      }
      return null;
    }
  }

  // mode === 'completed' || mode === 'returned'
  if (isRoutine) {
    const savedWeek = progress?.latestSyllabusWeek ? Number(progress.latestSyllabusWeek) : null;
    const effectiveWeek = rawWeek !== '' ? Number(rawWeek) : savedWeek;
    if (!effectiveWeek || effectiveWeek < 1) {
      return {
        field: 'syllabus_week',
        message:
          mode === 'returned'
            ? 'Enter the syllabus week covered before returning this routine recheck.'
            : 'Enter the syllabus week covered (e.g. 10) before marking this routine recheck complete.',
      };
    }
  }

  return null;
}
