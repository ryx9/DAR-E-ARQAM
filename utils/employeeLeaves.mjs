export const KARACHI_TZ = 'Asia/Karachi';

export const EMPLOYEE_LEAVE_TYPES = [
  { key: 'casual', label: 'Casual leave', singleDay: false },
  { key: 'sick', label: 'Sick leave', singleDay: false },
  { key: 'emergency', label: 'Emergency leave', singleDay: false },
  { key: 'annual', label: 'Annual leave', singleDay: false },
  { key: 'half_day', label: 'Half-day leave', singleDay: true },
  { key: 'short_leave', label: 'Short leave', singleDay: true },
];

export const LEAVE_TYPE_BY_KEY = Object.fromEntries(
  EMPLOYEE_LEAVE_TYPES.map(item => [item.key, item])
);

export const EMPLOYEE_LEAVE_STATUS_META = {
  pending: {
    label: 'Pending',
    badge:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  approved: {
    label: 'Approved',
    badge:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  rejected: {
    label: 'Rejected',
    badge:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  cancelled: {
    label: 'Cancelled',
    badge:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export function pktToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KARACHI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getLeaveTypeLabel(type) {
  return LEAVE_TYPE_BY_KEY[type]?.label || String(type || 'Leave').replace(/_/g, ' ');
}

export function isSingleDayLeaveType(type) {
  return Boolean(LEAVE_TYPE_BY_KEY[type]?.singleDay);
}

export function calculateLeaveDays(leaveType, startDate, endDate) {
  if (!startDate) return 0;
  if (leaveType === 'half_day') return 0.5;
  if (leaveType === 'short_leave') return 0.25;
  const effEnd = endDate || startDate;
  const [sy, sm, sd] = String(startDate).slice(0, 10).split('-').map(Number);
  const [ey, em, ed] = String(effEnd).slice(0, 10).split('-').map(Number);
  if ([sy, sm, sd, ey, em, ed].some(n => !Number.isFinite(n))) return 0;
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (endMs < startMs) return 0;
  return Math.round((endMs - startMs) / 86400000) + 1;
}

export function formatLeaveDays(days) {
  const n = Number(days || 0);
  if (!Number.isFinite(n)) return '0 days';
  if (n === 0.25) return '0.25 day (Short)';
  if (n === 0.5) return '0.5 day (Half)';
  if (n === 1) return '1 day';
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} days`;
}

export function formatLeaveDate(value) {
  if (!value) return '—';
  const raw = String(value);
  const dt = new Date(raw.includes('T') ? raw : `${raw.slice(0, 10)}T00:00:00+05:00`);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString('en-GB', {
    timeZone: KARACHI_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatLeaveDateRange(startDate, endDate) {
  if (!startDate) return '—';
  if (!endDate || String(startDate).slice(0, 10) === String(endDate).slice(0, 10)) {
    return formatLeaveDate(startDate);
  }
  return `${formatLeaveDate(startDate)} – ${formatLeaveDate(endDate)}`;
}

export function summarizeEmployeeLeaves(requests = [], { year = null } = {}) {
  const byType = {};
  let pendingCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let cancelledCount = 0;
  let approvedDays = 0;

  for (const req of requests || []) {
    if (!req) continue;
    if (year && String(req.start_date || '').slice(0, 4) !== String(year)) continue;
    const status = String(req.status || '').toLowerCase();
    const days = Number(req.total_days || 0);

    if (status === 'pending') pendingCount += 1;
    else if (status === 'approved') {
      approvedCount += 1;
      approvedDays += days;
      const key = req.leave_type || 'casual';
      byType[key] = (byType[key] || 0) + days;
    } else if (status === 'rejected') rejectedCount += 1;
    else if (status === 'cancelled') cancelledCount += 1;
  }

  return {
    pendingCount,
    approvedCount,
    rejectedCount,
    cancelledCount,
    approvedDays: Math.round(approvedDays * 100) / 100,
    byType,
  };
}
