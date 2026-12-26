import { GRADE_SCALE, PASS_THRESHOLD, gradeFromPercent, mean, median } from './reportingEngine.js';

export const KARACHI_TZ = 'Asia/Karachi';

export const REPORT_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'last7', label: 'Last 7d' },
  { key: 'thisMonth', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'last90', label: 'Last 90d' },
  { key: 'thisYear', label: 'This year' },
];

export function pktToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KARACHI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function addDays(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getPresetRange(preset, now = new Date()) {
  const today = pktToday(now);
  const [y, m] = today.split('-').map(Number);
  if (preset === 'today') return { startDate: today, endDate: today };
  if (preset === 'last7') return { startDate: addDays(today, -6), endDate: today };
  if (preset === 'last90') return { startDate: addDays(today, -89), endDate: today };
  if (preset === 'thisMonth') {
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    return { startDate: start, endDate: today };
  }
  if (preset === 'lastMonth') {
    const prevStart = new Date(Date.UTC(y, m - 2, 1));
    const prevEnd = new Date(Date.UTC(y, m - 1, 0));
    return {
      startDate: prevStart.toISOString().slice(0, 10),
      endDate: prevEnd.toISOString().slice(0, 10),
    };
  }
  if (preset === 'thisYear') {
    return { startDate: `${y}-01-01`, endDate: today };
  }
  return {
    startDate: `${y}-${String(m).padStart(2, '0')}-01`,
    endDate: today,
  };
}

export function pktRangeBounds(startDate, endDate) {
  return {
    startIso: `${startDate}T00:00:00.000+05:00`,
    endIso: `${endDate}T23:59:59.999+05:00`,
  };
}

export function fmtPKR(value) {
  const n = Number(value || 0);
  return `PKR ${Math.round(n).toLocaleString('en-PK')}`;
}

export function fmtNum(value) {
  return Number(value || 0).toLocaleString('en-PK');
}

export function fmtPct(value, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${Number(value).toFixed(digits)}%`;
}

export function fmtDate(value) {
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

export function fmtPeriodLabel(startDate, endDate) {
  if (!startDate && !endDate) return 'All Time';
  if (startDate === endDate) return fmtDate(startDate);
  return `${fmtDate(startDate)} – ${fmtDate(endDate)}`;
}

const MONTH_MAP = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function isAdjustmentPayment(payment) {
  const method = String(payment?.payment_method || '')
    .trim()
    .toLowerCase();
  const detailType = String(
    (Array.isArray(payment?.fee_invoice_details)
      ? payment.fee_invoice_details[0]?.fee_type
      : payment?.fee_invoice_details?.fee_type) || ''
  )
    .trim()
    .toLowerCase();
  return method === 'adjustment' || detailType === 'payment mode adjustment';
}

function classifyPendingDetail(detail, invoiceDate, endDate) {
  const feeType = String(detail?.fee_type || '').trim();
  const description = String(detail?.description || '').trim();
  const combined = `${feeType} ${description}`.toLowerCase();

  if (combined.includes('late') && combined.includes('fine')) return 'lateFine';
  if (combined.includes('fine')) return 'lateFine';
  if (combined.includes('tuition')) {
    const targetDate = new Date(`${String(endDate).slice(0, 10)}T00:00:00+05:00`);
    const targetMonth = targetDate.getUTCMonth();
    const targetYear = targetDate.getUTCFullYear();
    const match = combined.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i);
    if (match) {
      const mentioned = MONTH_MAP[match[1].slice(0, 3).toLowerCase()];
      const yearMatch = combined.match(/\b(20\d{2})\b/);
      const mentionedYear = yearMatch ? Number(yearMatch[1]) : targetYear;
      if (mentioned === targetMonth && mentionedYear === targetYear) {
        return 'currentTuition';
      }
      return 'prevTuition';
    }
    const invDate = new Date(`${String(invoiceDate).slice(0, 10)}T00:00:00+05:00`);
    if (invDate.getUTCMonth() === targetMonth && invDate.getUTCFullYear() === targetYear) {
      return 'currentTuition';
    }
    return 'prevTuition';
  }
  if (combined.includes('annual')) return 'annualCharges';
  if (combined.includes('stationery') || combined.includes('stationary')) {
    return 'stationeryCharges';
  }
  return 'arrears';
}

function extractRel(value) {
  if (!value) return null;
  return Array.isArray(value) ? value[0] || null : value;
}

function pktDateFromTimestamp(value) {
  if (!value) return null;
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw.slice(0, 10);
  return pktToday(dt);
}

function emptyGradeCounts() {
  return Object.fromEntries(GRADE_SCALE.map(g => [g.label, 0]));
}

function round1(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return Math.round(val * 10) / 10;
}

/**
 * Pure aggregator for the Super Admin Executive School Report.
 * Computes school-at-a-glance, fees, attendance, defaulters, academic tests/results,
 * and unified per-student performance metrics for the selected date range.
 */
export function buildSuperAdminReport({
  startDate,
  endDate,
  selectedClassId = 'all',
  activeOnly = true,
  classes = [],
  students = [],
  invoices = [],
  payments = [],
  attendance = [],
  tests = [],
  marks = [],
  leaves = [],
  shortLeaves = [],
  inquiries = [],
  complaints = [],
  payrollRuns = [],
  profiles = [],
  recheckingDuties = [],
  recheckingLogs = [],
  recheckingReviews = [],
  recheckingStudentEntries = [],
  dailyRounds = [],
  diaryEntries = [],
  syllabusTracking = [],
  ptmMeetings = [],
  ptmParticipants = [],
  schoolActivities = [],
  generatedAt = new Date().toISOString(),
}) {
  const classList = [...classes]
    .filter(c => c && c.id != null)
    .sort((a, b) => Number(a.id) - Number(b.id));
  const classById = new Map(classList.map(c => [String(c.id), c]));

  const isClassSelected = classId =>
    selectedClassId === 'all' || !selectedClassId || String(classId) === String(selectedClassId);

  const visibleClasses = classList.filter(c => isClassSelected(c.id));

  // Build student lookups (all students for historical lookup, scopedStudents for rosters)
  const allStudentsById = new Map();
  for (const s of students) {
    if (!s || s.studentid == null) continue;
    allStudentsById.set(String(s.studentid), s);
  }

  const scopedStudents = students.filter(s => {
    if (!s || s.studentid == null) return false;
    if (activeOnly && String(s.status || '').toLowerCase() !== 'active') return false;
    return isClassSelected(s.class_id);
  });
  const scopedStudentIds = new Set(scopedStudents.map(s => String(s.studentid)));
  const scopedStudentsByClass = new Map();
  for (const c of visibleClasses) scopedStudentsByClass.set(String(c.id), []);
  for (const s of scopedStudents) {
    const cid = String(s.class_id);
    if (!scopedStudentsByClass.has(cid)) scopedStudentsByClass.set(cid, []);
    scopedStudentsByClass.get(cid).push(s);
  }

  const genderBreakdown = { male: 0, female: 0, other: 0 };
  for (const s of scopedStudents) {
    const g = String(s.gender || '')
      .trim()
      .toLowerCase();
    if (g === 'male' || g === 'm' || g === 'boy') genderBreakdown.male += 1;
    else if (g === 'female' || g === 'f' || g === 'girl') genderBreakdown.female += 1;
    else genderBreakdown.other += 1;
  }

  // ─────────────────────────────────────────────
  // 1. FEES & PAYMENTS (within PKT date range)
  // ─────────────────────────────────────────────
  const inDateRange = dateStr => Boolean(dateStr) && dateStr >= startDate && dateStr <= endDate;

  const feeMethodTotals = {};
  const feeTypeTotals = {};
  const cashierMethodTotals = new Map();
  const paymentMethodsSet = new Set();
  const feeCollectedByClass = new Map();
  const feeCollectedByStudent = new Map();
  const latestPaymentByStudent = new Map();

  let netCollected = 0;
  let adjustmentTotal = 0;
  let grossPayments = 0;
  let paymentCount = 0;

  for (const p of payments) {
    if (!p) continue;
    const paidDate = pktDateFromTimestamp(p.paid_at);
    const inv = extractRel(p.fee_invoices);
    const stuRel = extractRel(inv?.students);
    const sid = String(inv?.student_id ?? stuRel?.studentid ?? '');
    const studentRec = allStudentsById.get(sid) || stuRel || null;
    const cid = String(studentRec?.class_id ?? '');

    if (sid && p.paid_at && paidDate && paidDate <= endDate) {
      const prev = latestPaymentByStudent.get(sid);
      if (!prev || new Date(p.paid_at) > new Date(prev)) {
        latestPaymentByStudent.set(sid, p.paid_at);
      }
    }

    if (!inDateRange(paidDate)) continue;
    if (selectedClassId !== 'all' && selectedClassId && cid !== String(selectedClassId)) continue;
    if (
      activeOnly &&
      studentRec &&
      studentRec.status != null &&
      String(studentRec.status).toLowerCase() !== 'active'
    ) {
      continue;
    }

    const amount = Number(p.amount) || 0;
    const methodRaw = String(p.payment_method || 'Cash').trim() || 'Cash';
    const methodKey = methodRaw.toUpperCase();
    const detailRel = extractRel(p.fee_invoice_details);
    const feeTypeRaw = String(detailRel?.fee_type || 'General Payment').trim() || 'General Payment';
    const cashierRel = extractRel(p.cashier);
    const cashierName = cashierRel?.name || cashierRel?.email || 'Legacy / Unassigned';
    const isAdj = isAdjustmentPayment(p);

    grossPayments += amount;
    paymentCount += 1;

    if (isAdj) {
      adjustmentTotal += amount;
    } else {
      netCollected += amount;
      feeTypeTotals[feeTypeRaw] = (feeTypeTotals[feeTypeRaw] || 0) + amount;
      if (cid) feeCollectedByClass.set(cid, (feeCollectedByClass.get(cid) || 0) + amount);
      if (sid) feeCollectedByStudent.set(sid, (feeCollectedByStudent.get(sid) || 0) + amount);
    }

    feeMethodTotals[methodKey] = (feeMethodTotals[methodKey] || 0) + amount;
    paymentMethodsSet.add(methodKey);
    const cMap = cashierMethodTotals.get(cashierName) || {};
    cMap[methodKey] = (cMap[methodKey] || 0) + amount;
    cashierMethodTotals.set(cashierName, cMap);
  }

  const paymentMethodColumns = Array.from(paymentMethodsSet).sort((a, b) => {
    if (a === 'CASH') return -1;
    if (b === 'CASH') return 1;
    return a.localeCompare(b);
  });

  const byMethod = paymentMethodColumns
    .map(method => ({ method, amount: feeMethodTotals[method] || 0 }))
    .sort((a, b) => b.amount - a.amount);

  const byFeeType = Object.entries(feeTypeTotals)
    .map(([feeType, amount]) => ({ feeType, amount }))
    .sort((a, b) => b.amount - a.amount);

  const byCashier = Array.from(cashierMethodTotals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cashier, methods]) => {
      const total = Object.values(methods).reduce((s, v) => s + v, 0);
      const net = Object.entries(methods)
        .filter(([m]) => m !== 'ADJUSTMENT')
        .reduce((s, [, v]) => s + v, 0);
      return { cashier, methods, total, net };
    });

  // ─────────────────────────────────────────────
  // 2. INVOICES & DEFAULTERS (latest unpaid/partial in range prevents double-counted arrears)
  // ─────────────────────────────────────────────
  const invoicesInRange = [];
  const invoiceCountsByStatus = { paid: 0, partial: 0, unpaid: 0, other: 0 };
  let totalInvoiceFaceValue = 0;
  let lateFinesAddedInRange = 0;
  const unpaidInvoicesByStudent = new Map();

  for (const inv of invoices) {
    if (!inv || !inDateRange(String(inv.invoice_date || '').slice(0, 10))) continue;
    const sid = String(inv.student_id || '');
    const stu = allStudentsById.get(sid);
    if (!stu) continue;
    if (activeOnly && String(stu.status || '').toLowerCase() !== 'active') continue;
    if (!isClassSelected(stu.class_id)) continue;

    invoicesInRange.push(inv);
    totalInvoiceFaceValue += Number(inv.total_amount) || 0;
    const st = String(inv.status || '').toLowerCase();
    if (st === 'paid' || st === 'partial' || st === 'unpaid') invoiceCountsByStatus[st] += 1;
    else invoiceCountsByStatus.other += 1;

    for (const det of inv.fee_invoice_details || []) {
      const label = `${det?.fee_type || ''} ${det?.description || ''}`.toLowerCase();
      if (label.includes('fine')) {
        lateFinesAddedInRange += Number(det?.amount) || 0;
      }
    }

    if (st === 'unpaid' || st === 'partial') {
      const existing = unpaidInvoicesByStudent.get(sid);
      if (
        !existing ||
        String(inv.invoice_date) > String(existing.invoice_date) ||
        (String(inv.invoice_date) === String(existing.invoice_date) &&
          Number(inv.id) > Number(existing.id))
      ) {
        unpaidInvoicesByStudent.set(sid, inv);
      }
    }
  }

  const defaulterList = [];
  const pendingByStudent = new Map();
  const defaultersByClass = new Map();

  for (const [sid, latestInv] of unpaidInvoicesByStudent.entries()) {
    const stu = allStudentsById.get(sid);
    if (!stu) continue;
    const cid = String(stu.class_id ?? '');
    const className = classById.get(cid)?.name || 'Unknown';

    const paymentsByDetail = new Map();
    for (const p of latestInv.fee_payments || []) {
      if (p?.invoice_detail_id == null) continue;
      const key = String(p.invoice_detail_id);
      paymentsByDetail.set(key, (paymentsByDetail.get(key) || 0) + (Number(p.amount) || 0));
    }

    const buckets = {
      currentTuition: 0,
      prevTuition: 0,
      annualCharges: 0,
      stationeryCharges: 0,
      lateFine: 0,
      arrears: 0,
    };

    const details = latestInv.fee_invoice_details || [];
    if (details.length > 0) {
      for (const det of details) {
        const paid = paymentsByDetail.get(String(det.id)) || 0;
        const pending = Math.max(0, (Number(det.amount) || 0) - paid);
        if (pending > 0) {
          const bucket = classifyPendingDetail(det, latestInv.invoice_date, endDate);
          buckets[bucket] += pending;
        }
      }
    } else {
      const totalPaid = (latestInv.fee_payments || []).reduce(
        (s, p) => s + (Number(p.amount) || 0),
        0
      );
      const pending = Math.max(0, (Number(latestInv.total_amount) || 0) - totalPaid);
      if (pending > 0) buckets.arrears += pending;
    }

    const totalPending =
      buckets.currentTuition +
      buckets.prevTuition +
      buckets.annualCharges +
      buckets.stationeryCharges +
      buckets.lateFine +
      buckets.arrears;

    if (totalPending <= 0) continue;

    pendingByStudent.set(sid, totalPending);

    const record = {
      studentid: stu.studentid,
      name: stu.name || 'Unknown',
      fathername: stu.fathername || '—',
      mobilenumber: stu.mobilenumber || '',
      classId: cid,
      className,
      invoiceId: latestInv.id,
      invoiceDate: latestInv.invoice_date,
      dueDate: latestInv.due_date || null,
      invoiceStatus: latestInv.status,
      ...buckets,
      totalPending,
      paidInRange: feeCollectedByStudent.get(sid) || 0,
      lastPaymentAt: latestPaymentByStudent.get(sid) || null,
    };
    defaulterList.push(record);

    const cAgg = defaultersByClass.get(cid) || {
      classId: cid,
      className,
      defaulterCount: 0,
      totalPending: 0,
      currentTuition: 0,
      prevTuition: 0,
      annualCharges: 0,
      stationeryCharges: 0,
      lateFine: 0,
      arrears: 0,
    };
    cAgg.defaulterCount += 1;
    cAgg.totalPending += totalPending;
    cAgg.currentTuition += buckets.currentTuition;
    cAgg.prevTuition += buckets.prevTuition;
    cAgg.annualCharges += buckets.annualCharges;
    cAgg.stationeryCharges += buckets.stationeryCharges;
    cAgg.lateFine += buckets.lateFine;
    cAgg.arrears += buckets.arrears;
    defaultersByClass.set(cid, cAgg);
  }

  defaulterList.sort(
    (a, b) => b.totalPending - a.totalPending || a.className.localeCompare(b.className)
  );

  const totalPendingAll = defaulterList.reduce((s, d) => s + d.totalPending, 0);
  const feeByClass = visibleClasses.map(c => {
    const cid = String(c.id);
    const collected = feeCollectedByClass.get(cid) || 0;
    const defAgg = defaultersByClass.get(cid);
    const pending = defAgg?.totalPending || 0;
    const defaulterCount = defAgg?.defaulterCount || 0;
    const denom = collected + pending;
    const recoveryPct = denom > 0 ? (collected / denom) * 100 : null;
    const studentCount = (scopedStudentsByClass.get(cid) || []).length;
    return {
      classId: cid,
      className: c.name,
      studentCount,
      collected,
      pending,
      defaulterCount,
      recoveryPct: round1(recoveryPct),
    };
  });

  const overallDenom = netCollected + totalPendingAll;
  const overallRecoveryPct = overallDenom > 0 ? (netCollected / overallDenom) * 100 : null;

  // ─────────────────────────────────────────────
  // 3. ATTENDANCE & LEAVES (deduplicated by studentid + date)
  // ─────────────────────────────────────────────
  const dedupedAtt = new Map();
  for (const row of attendance) {
    if (!row || !row.studentid || !row.date) continue;
    const dateStr = String(row.date).slice(0, 10);
    if (!inDateRange(dateStr)) continue;
    const sid = String(row.studentid);
    const stu = allStudentsById.get(sid);
    if (activeOnly && stu && String(stu.status || '').toLowerCase() !== 'active') continue;
    const cid = String(row.class_id ?? stu?.class_id ?? '');
    if (!isClassSelected(cid)) continue;

    const key = `${sid}|${dateStr}`;
    const existing = dedupedAtt.get(key);
    if (!existing || Number(row.id || 0) >= Number(existing.id || 0)) {
      dedupedAtt.set(key, {
        id: row.id || 0,
        studentid: sid,
        classId: cid,
        date: dateStr,
        status: String(row.status || '').trim(),
      });
    }
  }

  const leaveDaysByStudent = new Map();
  const leaveDaysByClass = new Map();
  let totalApprovedLeaveDays = 0;
  for (const lv of leaves) {
    if (!lv || String(lv.status || '').toLowerCase() !== 'approved') continue;
    const dateStr = String(lv.leave_date || '').slice(0, 10);
    if (!inDateRange(dateStr)) continue;
    const sid = String(lv.student_id || '');
    const stu = allStudentsById.get(sid);
    if (activeOnly && stu && String(stu.status || '').toLowerCase() !== 'active') continue;
    const cid = String(lv.class_id ?? stu?.class_id ?? '');
    if (!isClassSelected(cid)) continue;
    totalApprovedLeaveDays += 1;
    leaveDaysByStudent.set(sid, (leaveDaysByStudent.get(sid) || 0) + 1);
    leaveDaysByClass.set(cid, (leaveDaysByClass.get(cid) || 0) + 1);
  }

  const shortLeavesByClass = new Map();
  const shortLeavesByStudent = new Map();
  let totalShortLeaves = 0;
  for (const sl of shortLeaves) {
    if (!sl) continue;
    const dateStr = String(sl.leave_date || '').slice(0, 10);
    if (!inDateRange(dateStr)) continue;
    const sid = String(sl.student_id || '');
    const stu = allStudentsById.get(sid);
    if (activeOnly && stu && String(stu.status || '').toLowerCase() !== 'active') continue;
    const cid = String(sl.class_id ?? stu?.class_id ?? '');
    if (!isClassSelected(cid)) continue;
    totalShortLeaves += 1;
    shortLeavesByClass.set(cid, (shortLeavesByClass.get(cid) || 0) + 1);
    shortLeavesByStudent.set(sid, (shortLeavesByStudent.get(sid) || 0) + 1);
  }

  const attByStudent = new Map();
  const classDates = new Map();
  const schoolDates = new Set();
  for (const rec of dedupedAtt.values()) {
    schoolDates.add(rec.date);
    if (!classDates.has(rec.classId)) classDates.set(rec.classId, new Set());
    classDates.get(rec.classId).add(rec.date);

    const agg = attByStudent.get(rec.studentid) || {
      studentid: rec.studentid,
      classId: rec.classId,
      present: 0,
      absent: 0,
      days: 0,
    };
    if (rec.status === 'Present') {
      agg.present += 1;
      agg.days += 1;
    } else if (rec.status === 'Absent') {
      agg.absent += 1;
      agg.days += 1;
    }
    attByStudent.set(rec.studentid, agg);
  }

  let totalPresent = 0;
  let totalAbsent = 0;
  const attendanceStudents = [];
  const attByClassMap = new Map();

  for (const c of visibleClasses) {
    const cid = String(c.id);
    attByClassMap.set(cid, {
      classId: cid,
      className: c.name,
      studentCount: (scopedStudentsByClass.get(cid) || []).length,
      markedStudents: 0,
      daysRecorded: classDates.get(cid)?.size || 0,
      present: 0,
      absent: 0,
      leaveDays: leaveDaysByClass.get(cid) || 0,
      shortLeaves: shortLeavesByClass.get(cid) || 0,
      shortAttendanceCount: 0,
      attendancePct: null,
    });
  }

  for (const stu of scopedStudents) {
    const sid = String(stu.studentid);
    const cid = String(stu.class_id ?? '');
    const className = classById.get(cid)?.name || 'Unknown';
    const raw = attByStudent.get(sid) || { present: 0, absent: 0, days: 0 };
    const total = raw.present + raw.absent;
    const pct = total > 0 ? (raw.present / total) * 100 : null;
    const leaveDays = leaveDaysByStudent.get(sid) || 0;
    const shortCount = shortLeavesByStudent.get(sid) || 0;
    const status = pct === null ? 'No Data' : pct >= 90 ? 'Good' : pct >= 75 ? 'Watch' : 'Short';

    totalPresent += raw.present;
    totalAbsent += raw.absent;

    const cAgg = attByClassMap.get(cid);
    if (cAgg) {
      if (total > 0) cAgg.markedStudents += 1;
      cAgg.present += raw.present;
      cAgg.absent += raw.absent;
      if (pct !== null && pct < 75) cAgg.shortAttendanceCount += 1;
    }

    attendanceStudents.push({
      studentid: stu.studentid,
      name: stu.name || 'Unknown',
      fathername: stu.fathername || '—',
      mobilenumber: stu.mobilenumber || '',
      classId: cid,
      className,
      present: raw.present,
      absent: raw.absent,
      totalDays: total,
      leaveDays,
      shortLeaves: shortCount,
      attendancePct: round1(pct),
      status,
    });
  }

  attendanceStudents.sort(
    (a, b) =>
      (a.attendancePct ?? 999) - (b.attendancePct ?? 999) ||
      a.className.localeCompare(b.className) ||
      a.name.localeCompare(b.name)
  );

  const attendanceByClass = Array.from(attByClassMap.values()).map(c => {
    const tot = c.present + c.absent;
    return {
      ...c,
      attendancePct: tot > 0 ? round1((c.present / tot) * 100) : null,
    };
  });

  const overallAttTotal = totalPresent + totalAbsent;
  const overallAttendancePct =
    overallAttTotal > 0 ? round1((totalPresent / overallAttTotal) * 100) : null;
  const shortAttendanceTotal = attendanceStudents.filter(
    s => s.attendancePct !== null && s.attendancePct < 75
  ).length;

  // ─────────────────────────────────────────────
  // 4. ACADEMICS (tests conducted, results entered, class & student performance)
  // ─────────────────────────────────────────────
  const scopedTests = tests.filter(t => {
    if (!t || t.id == null) return false;
    const dateStr = String(t.date || '').slice(0, 10);
    if (!inDateRange(dateStr)) return false;
    return isClassSelected(t.class_id);
  });
  const scopedTestsById = new Map(scopedTests.map(t => [String(t.id), t]));

  const marksByTestId = new Map();
  const marksByStudentId = new Map();
  const validSchoolPcts = [];
  const schoolGradeCounts = emptyGradeCounts();
  let totalValidMarks = 0;
  let totalPassedMarks = 0;

  for (const m of marks) {
    if (!m || m.test_id == null) continue;
    const test = scopedTestsById.get(String(m.test_id));
    if (!test) continue;
    const sid = String(m.studentid || '');
    const stu = allStudentsById.get(sid);
    if (activeOnly && stu && String(stu.status || '').toLowerCase() !== 'active') continue;
    if (m.obtained_marks === null || m.obtained_marks === undefined || m.obtained_marks === '') {
      continue;
    }
    const obtained = Number(m.obtained_marks);
    const total = Number(m.total_marks);
    if (!Number.isFinite(obtained) || !Number.isFinite(total) || total <= 0) continue;

    const pct = (obtained / total) * 100;
    const grade = gradeFromPercent(pct);
    const passed = pct >= PASS_THRESHOLD;
    const entry = {
      testId: test.id,
      testName: test.test_name || 'Untitled test',
      testType: test.test_type || 'Test',
      subject: test.subject || '—',
      date: test.date,
      classId: String(test.class_id),
      studentid: sid,
      obtained,
      total,
      pct,
      grade,
      passed,
      remarks: m.remarks || '',
    };

    if (!marksByTestId.has(String(test.id))) marksByTestId.set(String(test.id), []);
    marksByTestId.get(String(test.id)).push(entry);

    if (!marksByStudentId.has(sid)) marksByStudentId.set(sid, []);
    marksByStudentId.get(sid).push(entry);

    validSchoolPcts.push(pct);
    if (schoolGradeCounts[grade] !== undefined) schoolGradeCounts[grade] += 1;
    totalValidMarks += 1;
    if (passed) totalPassedMarks += 1;
  }

  // Test-by-test register
  const testsList = scopedTests
    .map(t => {
      const cid = String(t.class_id);
      const className = classById.get(cid)?.name || t.class_name || 'Unknown';
      const classSize = (scopedStudentsByClass.get(cid) || []).length;
      const entries = marksByTestId.get(String(t.id)) || [];
      const pcts = entries.map(e => e.pct);
      const entered = entries.length;
      const avgPct = mean(pcts);
      const passRate = entered > 0 ? (entries.filter(e => e.passed).length / entered) * 100 : null;
      const coveragePct = classSize > 0 ? Math.min(100, (entered / classSize) * 100) : null;
      const entryStatus =
        entered === 0
          ? 'No Results'
          : classSize > 0 && entered < classSize
            ? 'Partial'
            : 'Complete';

      return {
        id: t.id,
        date: String(t.date || '').slice(0, 10),
        classId: cid,
        className,
        subject: t.subject || '—',
        testName: t.test_name || 'Untitled test',
        testType: t.test_type || 'Test',
        classSize,
        resultsEntered: entered,
        coveragePct: round1(coveragePct),
        avgPct: round1(avgPct),
        passRatePct: round1(passRate),
        entryStatus,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.className.localeCompare(b.className));

  // Class-level academic summary
  const testsByClass = new Map();
  for (const t of testsList) {
    if (!testsByClass.has(t.classId)) testsByClass.set(t.classId, []);
    testsByClass.get(t.classId).push(t);
  }

  const academicByClass = visibleClasses.map(c => {
    const cid = String(c.id);
    const cTests = testsByClass.get(cid) || [];
    const classSize = (scopedStudentsByClass.get(cid) || []).length;
    const testsConducted = cTests.length;
    const testsWithResults = cTests.filter(t => t.resultsEntered > 0).length;
    const testsPendingResults = testsConducted - testsWithResults;
    const resultsEntered = cTests.reduce((s, t) => s + t.resultsEntered, 0);
    const expectedEntries = testsConducted * classSize;
    const entryCoveragePct = expectedEntries > 0 ? (resultsEntered / expectedEntries) * 100 : null;

    const classMarks = [];
    for (const t of cTests) {
      const entries = marksByTestId.get(String(t.id)) || [];
      classMarks.push(...entries);
    }
    const pcts = classMarks.map(e => e.pct);
    const avgPct = mean(pcts);
    const medianPct = median(pcts);
    const passRatePct =
      classMarks.length > 0
        ? (classMarks.filter(e => e.passed).length / classMarks.length) * 100
        : null;
    const gradeCounts = emptyGradeCounts();
    for (const e of classMarks) {
      if (gradeCounts[e.grade] !== undefined) gradeCounts[e.grade] += 1;
    }

    const byType = {};
    for (const t of cTests) {
      byType[t.testType] = (byType[t.testType] || 0) + 1;
    }

    return {
      classId: cid,
      className: c.name,
      studentCount: classSize,
      testsConducted,
      testsWithResults,
      testsPendingResults,
      resultsEntered,
      expectedEntries,
      entryCoveragePct: round1(entryCoveragePct),
      avgPct: round1(avgPct),
      medianPct: round1(medianPct),
      highestPct: pcts.length ? round1(Math.max(...pcts)) : null,
      lowestPct: pcts.length ? round1(Math.min(...pcts)) : null,
      passRatePct: round1(passRatePct),
      gradeCounts,
      byType,
    };
  });

  // ─────────────────────────────────────────────
  // 4b. CHECKING & RECHECKING QUALITY AUDIT
  // ─────────────────────────────────────────────
  const profileById = new Map();
  for (const pr of profiles) {
    if (!pr || !pr.id) continue;
    profileById.set(String(pr.id), pr.name || pr.email || String(pr.id));
  }
  const staffName = id => (id ? profileById.get(String(id)) || 'Unassigned' : 'Unassigned');
  const todayPktStr = pktToday();

  const logsByDutyId = new Map();
  for (const lg of recheckingLogs) {
    if (!lg || !lg.duty_id) continue;
    const key = String(lg.duty_id);
    if (!logsByDutyId.has(key)) logsByDutyId.set(key, []);
    logsByDutyId.get(key).push(lg);
  }
  const reviewsByDutyId = new Map();
  for (const rv of recheckingReviews) {
    if (!rv || !rv.duty_id) continue;
    const key = String(rv.duty_id);
    if (!reviewsByDutyId.has(key)) reviewsByDutyId.set(key, []);
    reviewsByDutyId.get(key).push(rv);
  }
  const studentEntriesByDutyId = new Map();
  for (const se of recheckingStudentEntries) {
    if (!se || !se.duty_id) continue;
    const key = String(se.duty_id);
    if (!studentEntriesByDutyId.has(key)) studentEntriesByDutyId.set(key, []);
    studentEntriesByDutyId.get(key).push(se);
  }

  const scopedDuties = recheckingDuties.filter(d => {
    if (!d || !d.id) return false;
    if (String(d.status || '').toLowerCase() === 'cancelled') return false;
    if (!isClassSelected(d.class_id)) return false;
    const did = String(d.id);
    const createdDay = pktDateFromTimestamp(d.created_at);
    const completedDay = pktDateFromTimestamp(d.completed_at || d.checking_completed_on);
    const chkDue = String(d.checking_deadline || '').slice(0, 10);
    const rechkDue = String(d.rechecking_deadline || '').slice(0, 10);
    if (
      inDateRange(createdDay) ||
      inDateRange(completedDay) ||
      inDateRange(chkDue) ||
      inDateRange(rechkDue)
    ) {
      return true;
    }
    if (
      (logsByDutyId.get(did) || []).some(lg => inDateRange(String(lg.worked_on || '').slice(0, 10)))
    ) {
      return true;
    }
    if (
      (reviewsByDutyId.get(did) || []).some(rv =>
        inDateRange(String(rv.reviewed_on || '').slice(0, 10))
      )
    ) {
      return true;
    }
    if (
      (studentEntriesByDutyId.get(did) || []).some(se =>
        inDateRange(String(se.worked_on || '').slice(0, 10))
      )
    ) {
      return true;
    }
    return false;
  });

  const checkingByClassMap = new Map();
  for (const c of visibleClasses) {
    checkingByClassMap.set(String(c.id), {
      classId: String(c.id),
      className: c.name,
      totalDuties: 0,
      completed: 0,
      awaitingRecheck: 0,
      inProgress: 0,
      checking: 0,
      returned: 0,
      overdue: 0,
      studentsChecked: 0,
      studentsNotPresent: 0,
      unchecked: 0,
      noCorrection: 0,
      poorChecking: 0,
      wrongAnswer: 0,
      totalIssues: 0,
      cleanCount: 0,
      cleanRatePct: null,
      completionPct: null,
    });
  }

  const checkingByStaffMap = new Map();
  const ensureStaffAgg = (id, roleLabel) => {
    const key = `${roleLabel}:${id || 'unassigned'}`;
    if (!checkingByStaffMap.has(key)) {
      checkingByStaffMap.set(key, {
        key,
        profileId: id || null,
        name: staffName(id),
        role: roleLabel,
        totalDuties: 0,
        completed: 0,
        pending: 0,
        overdue: 0,
        studentsChecked: 0,
        studentsNotPresent: 0,
        unchecked: 0,
        noCorrection: 0,
        poorChecking: 0,
        wrongAnswer: 0,
        totalIssues: 0,
        cleanCount: 0,
        cleanRatePct: null,
      });
    }
    return checkingByStaffMap.get(key);
  };

  const checkingBySubjectMap = new Map();
  const checkingByStudentMap = new Map();
  const ensureStudentCheck = sid => {
    if (!checkingByStudentMap.has(sid)) {
      checkingByStudentMap.set(sid, {
        checked: 0,
        notPresent: 0,
        unchecked: 0,
        noCorrection: 0,
        poorChecking: 0,
        wrongAnswer: 0,
        totalIssues: 0,
        entries: [],
      });
    }
    return checkingByStudentMap.get(sid);
  };

  const dutyStatusCounts = {
    completed: 0,
    awaiting_recheck: 0,
    in_progress: 0,
    checking: 0,
    returned: 0,
    other: 0,
  };
  let overdueDuties = 0;
  let chkStudentsChecked = 0;
  let chkStudentsNotPresent = 0;
  let chkCleanCount = 0;
  let chkUnchecked = 0;
  let chkNoCorrection = 0;
  let chkPoorChecking = 0;
  let chkWrongAnswer = 0;
  let chkLogsCount = 0;
  let chkReviewsCount = 0;

  const dutiesList = scopedDuties.map(d => {
    const did = String(d.id);
    const cid = String(d.class_id ?? '');
    const className = classById.get(cid)?.name || 'Unknown';
    const status = String(d.status || 'checking').toLowerCase();
    if (status in dutyStatusCounts) dutyStatusCounts[status] += 1;
    else dutyStatusCounts.other += 1;

    const deadlineDate =
      status === 'checking'
        ? String(d.checking_deadline || '').slice(0, 10)
        : String(d.rechecking_deadline || d.checking_deadline || '').slice(0, 10);
    const isOverdue = status !== 'completed' && Boolean(deadlineDate) && deadlineDate < todayPktStr;
    if (isOverdue) overdueDuties += 1;

    const activeRound = Number(d.checking_round || 1);
    const dutyLogs = (logsByDutyId.get(did) || []).filter(
      lg => Number(lg.review_round || 1) === activeRound
    );
    const dutyReviews = (reviewsByDutyId.get(did) || []).filter(
      rv => Number(rv.review_round || 1) === activeRound
    );
    const dutyEntries = (studentEntriesByDutyId.get(did) || []).filter(
      se => Number(se.review_round || 1) === activeRound
    );

    chkLogsCount += dutyLogs.length;
    chkReviewsCount += dutyReviews.length;

    // Prefer per-student entries when available for exact clean counts & student attribution;
    // otherwise fall back to aggregated progress logs.
    let stuChecked = 0;
    let stuNotPresent = 0;
    let unchecked = 0;
    let noCorrection = 0;
    let poorChecking = 0;
    let wrongAnswer = 0;
    let cleanCount = 0;

    if (dutyEntries.length > 0) {
      for (const se of dutyEntries) {
        const entryStatus = String(
          se.entry_status || (se.is_checked ? 'checked' : 'pending')
        ).toLowerCase();
        const uc = Number(se.unchecked_count || 0);
        const nc = Number(se.no_correction_count || 0);
        const pc = Number(se.poor_checking_count || 0);
        const wa = Number(se.wrong_answer_count || 0);
        const iss = uc + nc + pc + wa;

        if (entryStatus === 'not_present') {
          stuNotPresent += 1;
        } else if (entryStatus === 'checked' || se.is_checked) {
          stuChecked += 1;
          unchecked += uc;
          noCorrection += nc;
          poorChecking += pc;
          wrongAnswer += wa;
          if (iss === 0) cleanCount += 1;
        }

        const sid = se.student_id != null ? String(se.student_id) : '';
        if (sid && (entryStatus === 'checked' || entryStatus === 'not_present' || se.is_checked)) {
          const stChk = ensureStudentCheck(sid);
          if (entryStatus === 'not_present') stChk.notPresent += 1;
          else {
            stChk.checked += 1;
            stChk.unchecked += uc;
            stChk.noCorrection += nc;
            stChk.poorChecking += pc;
            stChk.wrongAnswer += wa;
            stChk.totalIssues += iss;
          }
          stChk.entries.push({
            dutyId: d.id,
            subject: d.subject || '—',
            title: d.title || 'Checking duty',
            workedOn: se.worked_on || '',
            status: entryStatus === 'not_present' ? 'not_present' : 'checked',
            unchecked: uc,
            noCorrection: nc,
            poorChecking: pc,
            wrongAnswer: wa,
            totalIssues: iss,
            remarks: se.remarks || '',
          });
        }
      }
    } else if (dutyLogs.length > 0) {
      for (const lg of dutyLogs) {
        stuChecked += Number(lg.students_checked_count || 0);
        stuNotPresent += Number(lg.students_not_present_count || 0);
        unchecked += Number(lg.unchecked_count || 0);
        noCorrection += Number(lg.no_correction_count || 0);
        poorChecking += Number(lg.poor_checking_count || 0);
        wrongAnswer += Number(lg.wrong_answer_count || 0);
      }
    } else if (dutyReviews.length > 0) {
      const latestRev = dutyReviews[0];
      stuChecked = Number(latestRev.students_checked_count || 0);
      stuNotPresent = Number(latestRev.students_not_present_count || 0);
      unchecked = Number(latestRev.unchecked_count || 0);
      noCorrection = Number(latestRev.no_correction_count || 0);
      poorChecking = Number(latestRev.poor_checking_count || 0);
      wrongAnswer = Number(latestRev.wrong_answer_count || 0);
    }

    const totalIssues = unchecked + noCorrection + poorChecking + wrongAnswer;
    const cleanRatePct =
      dutyEntries.length > 0 && stuChecked > 0 ? round1((cleanCount / stuChecked) * 100) : null;

    chkStudentsChecked += stuChecked;
    chkStudentsNotPresent += stuNotPresent;
    chkCleanCount += cleanCount;
    chkUnchecked += unchecked;
    chkNoCorrection += noCorrection;
    chkPoorChecking += poorChecking;
    chkWrongAnswer += wrongAnswer;

    // Class aggregation
    const cChk = checkingByClassMap.get(cid);
    if (cChk) {
      cChk.totalDuties += 1;
      if (status === 'completed') cChk.completed += 1;
      else if (status === 'awaiting_recheck') cChk.awaitingRecheck += 1;
      else if (status === 'in_progress') cChk.inProgress += 1;
      else if (status === 'checking') cChk.checking += 1;
      else if (status === 'returned') cChk.returned += 1;
      if (isOverdue) cChk.overdue += 1;
      cChk.studentsChecked += stuChecked;
      cChk.studentsNotPresent += stuNotPresent;
      cChk.unchecked += unchecked;
      cChk.noCorrection += noCorrection;
      cChk.poorChecking += poorChecking;
      cChk.wrongAnswer += wrongAnswer;
      cChk.totalIssues += totalIssues;
      cChk.cleanCount += cleanCount;
    }

    // Subject aggregation
    const subjKey = String(d.subject || 'General').trim() || 'General';
    if (!checkingBySubjectMap.has(subjKey)) {
      checkingBySubjectMap.set(subjKey, {
        subject: subjKey,
        totalDuties: 0,
        completed: 0,
        studentsChecked: 0,
        unchecked: 0,
        noCorrection: 0,
        poorChecking: 0,
        wrongAnswer: 0,
        totalIssues: 0,
        cleanCount: 0,
        cleanRatePct: null,
      });
    }
    const sChk = checkingBySubjectMap.get(subjKey);
    sChk.totalDuties += 1;
    if (status === 'completed') sChk.completed += 1;
    sChk.studentsChecked += stuChecked;
    sChk.unchecked += unchecked;
    sChk.noCorrection += noCorrection;
    sChk.poorChecking += poorChecking;
    sChk.wrongAnswer += wrongAnswer;
    sChk.totalIssues += totalIssues;
    sChk.cleanCount += cleanCount;

    // Staff accountability (checker & rechecker)
    for (const [id, role] of [
      [d.checker_id, 'Checker'],
      [d.rechecker_id, 'Rechecker'],
    ]) {
      const agg = ensureStaffAgg(id, role);
      agg.totalDuties += 1;
      if (status === 'completed') agg.completed += 1;
      else agg.pending += 1;
      if (isOverdue) agg.overdue += 1;
      agg.studentsChecked += stuChecked;
      agg.studentsNotPresent += stuNotPresent;
      agg.unchecked += unchecked;
      agg.noCorrection += noCorrection;
      agg.poorChecking += poorChecking;
      agg.wrongAnswer += wrongAnswer;
      agg.totalIssues += totalIssues;
      agg.cleanCount += cleanCount;
    }

    const latestReview = dutyReviews[0] || null;
    const latestLog = dutyLogs[0] || null;

    return {
      id: d.id,
      dutyType: d.duty_type || 'routine',
      classId: cid,
      className,
      subject: subjKey,
      title: d.title || 'Checking duty',
      materials: Array.isArray(d.materials) ? d.materials : [],
      checkerName: staffName(d.checker_id),
      recheckerName: staffName(d.rechecker_id),
      checkingDeadline: d.checking_deadline || null,
      recheckingDeadline: d.rechecking_deadline || null,
      status,
      isOverdue,
      round: activeRound,
      syllabusWeek: latestReview?.syllabus_week ?? latestLog?.syllabus_week ?? null,
      studentsChecked: stuChecked,
      studentsNotPresent: stuNotPresent,
      cleanCount,
      cleanRatePct,
      unchecked,
      noCorrection,
      poorChecking,
      wrongAnswer,
      totalIssues,
      reviewNotes: latestReview?.notes_to_teacher || latestLog?.notes || '',
      completedAt: d.completed_at || null,
      createdAt: d.created_at || null,
    };
  });

  const checkingByClass = Array.from(checkingByClassMap.values()).map(c => ({
    ...c,
    completionPct: c.totalDuties > 0 ? round1((c.completed / c.totalDuties) * 100) : null,
    cleanRatePct: c.studentsChecked > 0 ? round1((c.cleanCount / c.studentsChecked) * 100) : null,
  }));
  const checkingBySubject = Array.from(checkingBySubjectMap.values())
    .map(s => ({
      ...s,
      cleanRatePct: s.studentsChecked > 0 ? round1((s.cleanCount / s.studentsChecked) * 100) : null,
    }))
    .sort((a, b) => b.totalIssues - a.totalIssues || b.totalDuties - a.totalDuties);
  const checkingByStaff = Array.from(checkingByStaffMap.values())
    .map(s => ({
      ...s,
      cleanRatePct: s.studentsChecked > 0 ? round1((s.cleanCount / s.studentsChecked) * 100) : null,
    }))
    .sort((a, b) => b.totalIssues - a.totalIssues || b.totalDuties - a.totalDuties);

  const chkTotalIssues = chkUnchecked + chkNoCorrection + chkPoorChecking + chkWrongAnswer;
  const chkCompletionPct =
    dutiesList.length > 0 ? round1((dutyStatusCounts.completed / dutiesList.length) * 100) : null;
  const chkCleanRatePct =
    chkStudentsChecked > 0 ? round1((chkCleanCount / chkStudentsChecked) * 100) : null;

  // ─────────────────────────────────────────────
  // 4c. SUBJECT-WISE & TEST-TYPE ACADEMIC ANALYTICS
  // ─────────────────────────────────────────────
  const acadBySubjectMap = new Map();
  for (const t of testsList) {
    const subj = String(t.subject || 'General').trim() || 'General';
    if (!acadBySubjectMap.has(subj)) {
      acadBySubjectMap.set(subj, {
        subject: subj,
        testsConducted: 0,
        testsWithResults: 0,
        resultsEntered: 0,
        pcts: [],
        passed: 0,
        checkingIssues: checkingBySubjectMap.get(subj)?.totalIssues || 0,
      });
    }
    const agg = acadBySubjectMap.get(subj);
    agg.testsConducted += 1;
    if (t.resultsEntered > 0) agg.testsWithResults += 1;
    const entries = marksByTestId.get(String(t.id)) || [];
    agg.resultsEntered += entries.length;
    for (const e of entries) {
      agg.pcts.push(e.pct);
      if (e.passed) agg.passed += 1;
    }
  }
  const academicBySubject = Array.from(acadBySubjectMap.values())
    .map(s => ({
      subject: s.subject,
      testsConducted: s.testsConducted,
      testsWithResults: s.testsWithResults,
      resultsEntered: s.resultsEntered,
      avgPct: round1(mean(s.pcts)),
      medianPct: round1(median(s.pcts)),
      highestPct: s.pcts.length ? round1(Math.max(...s.pcts)) : null,
      lowestPct: s.pcts.length ? round1(Math.min(...s.pcts)) : null,
      passRatePct: s.resultsEntered > 0 ? round1((s.passed / s.resultsEntered) * 100) : null,
      checkingIssues: s.checkingIssues,
    }))
    .sort((a, b) => (a.avgPct ?? 999) - (b.avgPct ?? 999) || b.testsConducted - a.testsConducted);

  const acadByTypeMap = new Map();
  for (const t of testsList) {
    const tt = String(t.testType || 'Test').trim() || 'Test';
    if (!acadByTypeMap.has(tt)) {
      acadByTypeMap.set(tt, {
        testType: tt,
        testsConducted: 0,
        testsWithResults: 0,
        resultsEntered: 0,
        pcts: [],
        passed: 0,
      });
    }
    const agg = acadByTypeMap.get(tt);
    agg.testsConducted += 1;
    if (t.resultsEntered > 0) agg.testsWithResults += 1;
    const entries = marksByTestId.get(String(t.id)) || [];
    agg.resultsEntered += entries.length;
    for (const e of entries) {
      agg.pcts.push(e.pct);
      if (e.passed) agg.passed += 1;
    }
  }
  const academicByTestType = Array.from(acadByTypeMap.values())
    .map(t => ({
      testType: t.testType,
      testsConducted: t.testsConducted,
      testsWithResults: t.testsWithResults,
      resultsEntered: t.resultsEntered,
      avgPct: round1(mean(t.pcts)),
      passRatePct: t.resultsEntered > 0 ? round1((t.passed / t.resultsEntered) * 100) : null,
    }))
    .sort((a, b) => b.testsConducted - a.testsConducted);

  // ─────────────────────────────────────────────
  // 4d. ACADEMIC ENGAGEMENT (Diary, Daily Rounds, Syllabus, PTM, Activities)
  // ─────────────────────────────────────────────
  const diaryDaysByClass = new Map();
  const diaryEntriesByClass = new Map();
  let totalDiaryEntries = 0;
  for (const dr of diaryEntries) {
    if (!dr || !inDateRange(String(dr.date || '').slice(0, 10))) continue;
    const cid = String(dr.class_id ?? '');
    if (!isClassSelected(cid)) continue;
    totalDiaryEntries += 1;
    diaryEntriesByClass.set(cid, (diaryEntriesByClass.get(cid) || 0) + 1);
    if (!diaryDaysByClass.has(cid)) diaryDaysByClass.set(cid, new Set());
    diaryDaysByClass.get(cid).add(String(dr.date).slice(0, 10));
  }
  const diaryByClass = visibleClasses.map(c => {
    const cid = String(c.id);
    const daysPosted = diaryDaysByClass.get(cid)?.size || 0;
    const attDays = classDates.get(cid)?.size || 0;
    const coveragePct = attDays > 0 ? Math.min(100, (daysPosted / attDays) * 100) : null;
    return {
      classId: cid,
      className: c.name,
      entries: diaryEntriesByClass.get(cid) || 0,
      daysPosted,
      schoolDays: attDays,
      coveragePct: round1(coveragePct),
    };
  });
  const totalDiaryExpectedDays = diaryByClass.reduce((s, c) => s + c.schoolDays, 0);
  const totalDiaryPostedDays = diaryByClass.reduce((s, c) => s + c.daysPosted, 0);
  const diaryCoveragePct =
    totalDiaryExpectedDays > 0
      ? round1(Math.min(100, (totalDiaryPostedDays / totalDiaryExpectedDays) * 100))
      : null;

  const scopedRounds = dailyRounds
    .filter(
      r => r && inDateRange(String(r.visit_date || '').slice(0, 10)) && isClassSelected(r.class_id)
    )
    .map(r => {
      const score = r.score !== null && r.score !== undefined ? Number(r.score) : null;
      return {
        id: r.id,
        visitDate: String(r.visit_date || '').slice(0, 10),
        classId: String(r.class_id ?? ''),
        className: r.class_name || classById.get(String(r.class_id ?? ''))?.name || 'Unknown',
        subject: r.subject || '—',
        teacherName: r.teacher_name || staffName(r.teacher_id),
        lecture: r.lecture || '',
        score: Number.isFinite(score) ? round1(score) : null,
        scorePct: Number.isFinite(score) ? round1((score / 5) * 100) : null,
        notes: r.notes || '',
        actionables: Array.isArray(r.actionables) ? r.actionables : [],
      };
    })
    .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  const roundScores = scopedRounds.filter(r => r.score !== null).map(r => r.score);
  const roundAvgByClass = new Map();
  const roundClassMap = new Map();
  for (const r of scopedRounds) {
    if (!roundClassMap.has(r.classId)) {
      roundClassMap.set(r.classId, {
        classId: r.classId,
        className: r.className,
        visits: 0,
        scores: [],
        subjects: new Set(),
        actionablesCount: 0,
      });
    }
    const agg = roundClassMap.get(r.classId);
    agg.visits += 1;
    if (r.subject && r.subject !== '—') agg.subjects.add(r.subject);
    agg.actionablesCount += r.actionables.length;
    if (r.score !== null) {
      agg.scores.push(r.score);
      if (!roundAvgByClass.has(r.classId)) roundAvgByClass.set(r.classId, []);
      roundAvgByClass.get(r.classId).push(r.score);
    }
  }
  const dailyRoundsByClass = Array.from(roundClassMap.values())
    .map(c => {
      const avg = c.scores.length ? mean(c.scores) : null;
      return {
        classId: c.classId,
        className: c.className,
        visits: c.visits,
        totalScore: c.scores.length ? round1(c.scores.reduce((s, v) => s + v, 0)) : null,
        avgScore: avg !== null ? round1(avg) : null,
        avgPct: avg !== null ? round1((avg / 5) * 100) : null,
        highestScore: c.scores.length ? round1(Math.max(...c.scores)) : null,
        lowestScore: c.scores.length ? round1(Math.min(...c.scores)) : null,
        subjectsCount: c.subjects.size,
        subjects: Array.from(c.subjects).sort().join(', '),
        actionablesCount: c.actionablesCount,
      };
    })
    .sort(
      (a, b) => Number(a.classId) - Number(b.classId) || a.className.localeCompare(b.className)
    );

  const scopedSyllabus = syllabusTracking
    .filter(
      s => s && inDateRange(pktDateFromTimestamp(s.created_at)) && isClassSelected(s.class_id)
    )
    .map(s => ({
      id: s.id,
      classId: String(s.class_id ?? ''),
      className: classById.get(String(s.class_id ?? ''))?.name || 'Unknown',
      teacherName: staffName(s.teacher_id),
      subject: s.subject || '—',
      week: s.week_or_fortnight ?? null,
      description: s.description || '',
      avgScore: s.avg_score != null ? round1(Number(s.avg_score)) : null,
      createdAt: s.created_at,
    }));

  const scopedPtms = ptmMeetings.filter(
    m =>
      m &&
      inDateRange(pktDateFromTimestamp(m.starts_at)) &&
      (m.class_id == null || isClassSelected(m.class_id))
  );
  const scopedPtmIds = new Set(scopedPtms.map(m => String(m.id)));
  const ptmParts = ptmParticipants.filter(p => p && scopedPtmIds.has(String(p.meeting_id)));
  const ptmPresentCount = ptmParts.filter(
    p => String(p.attendance || '').toLowerCase() === 'present'
  ).length;
  const ptmList = scopedPtms.map(m => {
    const parts = ptmParts.filter(p => String(p.meeting_id) === String(m.id));
    const present = parts.filter(
      p => String(p.attendance || '').toLowerCase() === 'present'
    ).length;
    return {
      id: m.id,
      title: m.title || 'PTM Meeting',
      startsAt: m.starts_at,
      className: m.class_id ? classById.get(String(m.class_id))?.name || 'Class' : 'School-wide',
      location: m.location || '',
      invited: parts.length,
      present,
      attendancePct: parts.length > 0 ? round1((present / parts.length) * 100) : null,
    };
  });

  const scopedActivities = schoolActivities.map(a => ({
    id: a.id,
    title: a.title || 'Activity',
    startDate: a.start_date,
    endDate: a.end_date,
    venue: a.venue || '',
    responsible: a.responsible_name || '',
    status: a.status || '',
  }));

  // Student-specific unified performance list (Academics + Attendance + Checking + Fees)
  const attStudentMap = new Map(attendanceStudents.map(s => [String(s.studentid), s]));
  const studentList = scopedStudents.map(stu => {
    const sid = String(stu.studentid);
    const cid = String(stu.class_id ?? '');
    const className = classById.get(cid)?.name || 'Unknown';
    const classTests = testsByClass.get(cid) || [];
    const stuMarks = (marksByStudentId.get(sid) || []).sort((a, b) =>
      String(b.date).localeCompare(String(a.date))
    );
    const obtainedTotal = stuMarks.reduce((s, e) => s + e.obtained, 0);
    const maxTotal = stuMarks.reduce((s, e) => s + e.total, 0);
    const avgPct = maxTotal > 0 ? (obtainedTotal / maxTotal) * 100 : null;
    const meanTestPct = mean(stuMarks.map(e => e.pct));
    const passedCount = stuMarks.filter(e => e.passed).length;
    const failedCount = stuMarks.length - passedCount;
    const grade = avgPct !== null ? gradeFromPercent(avgPct) : 'N/A';
    const att = attStudentMap.get(sid);
    const pendingFee = pendingByStudent.get(sid) || 0;
    const paidInRange = feeCollectedByStudent.get(sid) || 0;
    const chk = checkingByStudentMap.get(sid) || {
      checked: 0,
      notPresent: 0,
      unchecked: 0,
      noCorrection: 0,
      poorChecking: 0,
      wrongAnswer: 0,
      totalIssues: 0,
      entries: [],
    };
    const riskFlags = [];
    if (avgPct !== null && avgPct < 50) riskFlags.push('Low Academics (<50%)');
    if (att?.attendancePct !== null && att?.attendancePct < 75)
      riskFlags.push('Short Attendance (<75%)');
    if (chk.totalIssues >= 3) riskFlags.push(`Checking Issues (${chk.totalIssues})`);
    if (pendingFee > 0) riskFlags.push('Fee Pending');

    return {
      studentid: stu.studentid,
      name: stu.name || 'Unknown',
      fathername: stu.fathername || '—',
      mobilenumber: stu.mobilenumber || '',
      classId: cid,
      className,
      classTestsConducted: classTests.length,
      testsEntered: stuMarks.length,
      entryCoveragePct:
        classTests.length > 0 ? round1((stuMarks.length / classTests.length) * 100) : null,
      obtainedTotal: round1(obtainedTotal) ?? 0,
      maxTotal: round1(maxTotal) ?? 0,
      avgPct: round1(avgPct),
      meanTestPct: round1(meanTestPct),
      grade,
      passedCount,
      failedCount,
      passedOverall: avgPct !== null ? avgPct >= PASS_THRESHOLD : null,
      classRank: null,
      attendancePct: att?.attendancePct ?? null,
      presentDays: att?.present ?? 0,
      absentDays: att?.absent ?? 0,
      leaveDays: att?.leaveDays ?? 0,
      shortLeaves: att?.shortLeaves ?? 0,
      attendanceStatus: att?.status || 'No Data',
      pendingFee,
      paidInRange,
      checkingChecked: chk.checked,
      checkingNotPresent: chk.notPresent,
      checkingIssuesCount: chk.totalIssues,
      checking: chk,
      riskFlags,
      marks: stuMarks,
    };
  });

  // Assign dense/standard class ranks among students who have at least 1 mark
  const rankedByClass = new Map();
  for (const s of studentList) {
    if (s.avgPct === null) continue;
    if (!rankedByClass.has(s.classId)) rankedByClass.set(s.classId, []);
    rankedByClass.get(s.classId).push(s);
  }
  for (const group of rankedByClass.values()) {
    group.sort((a, b) => b.avgPct - a.avgPct || b.testsEntered - a.testsEntered);
    let currentRank = 0;
    let prevPct = null;
    group.forEach((s, idx) => {
      if (prevPct === null || s.avgPct < prevPct) {
        currentRank = idx + 1;
        prevPct = s.avgPct;
      }
      s.classRank = currentRank;
    });
  }

  studentList.sort(
    (a, b) =>
      a.className.localeCompare(b.className) ||
      (b.avgPct ?? -1) - (a.avgPct ?? -1) ||
      a.name.localeCompare(b.name)
  );

  const totalTestsConducted = testsList.length;
  const totalTestsWithResults = testsList.filter(t => t.resultsEntered > 0).length;
  const totalTestsPendingResults = totalTestsConducted - totalTestsWithResults;
  const totalExpectedEntries = academicByClass.reduce((s, c) => s + c.expectedEntries, 0);
  const schoolEntryCoveragePct =
    totalExpectedEntries > 0 ? round1((totalValidMarks / totalExpectedEntries) * 100) : null;
  const schoolAvgPct = round1(mean(validSchoolPcts));
  const schoolMedianPct = round1(median(validSchoolPcts));
  const schoolPassRatePct =
    totalValidMarks > 0 ? round1((totalPassedMarks / totalValidMarks) * 100) : null;

  const topPerformers = studentList
    .filter(s => s.avgPct !== null && s.testsEntered > 0)
    .sort((a, b) => b.avgPct - a.avgPct || b.testsEntered - a.testsEntered)
    .slice(0, 10);

  const atRiskStudents = studentList
    .filter(s => s.riskFlags.length > 0)
    .sort(
      (a, b) =>
        b.riskFlags.length - a.riskFlags.length ||
        (a.avgPct ?? 999) - (b.avgPct ?? 999) ||
        (a.attendancePct ?? 999) - (b.attendancePct ?? 999) ||
        b.pendingFee - a.pendingFee
    );

  // ─────────────────────────────────────────────
  // 5. OPERATIONS SNAPSHOT (School at a Glance)
  // ─────────────────────────────────────────────
  const admissionsInRange = scopedStudents.filter(s =>
    inDateRange(String(s.joining_date || '').slice(0, 10))
  ).length;
  const inquiriesInRange = inquiries.filter(q =>
    inDateRange(pktDateFromTimestamp(q?.date || q?.created_at))
  ).length;
  const complaintsInRangeList = complaints.filter(c =>
    inDateRange(pktDateFromTimestamp(c?.created_at))
  );
  const openComplaints = complaintsInRangeList.filter(
    c => !['resolved', 'closed'].includes(String(c?.status || '').toLowerCase())
  ).length;
  const payrollRunsInRange = payrollRuns.filter(r => {
    const p = String(r?.period || '').slice(0, 10);
    return p >= startDate.slice(0, 7) + '-01' && p <= endDate;
  });

  // ─────────────────────────────────────────────
  // 6. UNIFIED CLASS SCORECARD MATRIX
  // ─────────────────────────────────────────────
  const feeClassMap = new Map(feeByClass.map(c => [c.classId, c]));
  const acadClassMap = new Map(academicByClass.map(c => [c.classId, c]));
  const classScorecard = visibleClasses.map(c => {
    const cid = String(c.id);
    const fee = feeClassMap.get(cid);
    const att = attByClassMap.get(cid);
    const acad = acadClassMap.get(cid);
    const chk = checkingByClassMap.get(cid);
    const dr = diaryByClass.find(x => x.classId === cid);
    const roundVals = roundAvgByClass.get(cid) || [];
    const totAtt = (att?.present || 0) + (att?.absent || 0);
    return {
      classId: cid,
      className: c.name,
      studentCount: (scopedStudentsByClass.get(cid) || []).length,
      attendancePct: totAtt > 0 ? round1((att.present / totAtt) * 100) : null,
      daysRecorded: att?.daysRecorded || 0,
      shortAttendanceCount: att?.shortAttendanceCount || 0,
      leaveDays: att?.leaveDays || 0,
      shortLeaves: att?.shortLeaves || 0,
      collected: fee?.collected || 0,
      pending: fee?.pending || 0,
      defaulterCount: fee?.defaulterCount || 0,
      recoveryPct: fee?.recoveryPct ?? null,
      testsConducted: acad?.testsConducted || 0,
      testsWithResults: acad?.testsWithResults || 0,
      resultsEntered: acad?.resultsEntered || 0,
      entryCoveragePct: acad?.entryCoveragePct ?? null,
      avgPct: acad?.avgPct ?? null,
      passRatePct: acad?.passRatePct ?? null,
      checkingDutiesTotal: chk?.totalDuties || 0,
      checkingDutiesCompleted: chk?.completed || 0,
      checkingIssues: chk?.totalIssues || 0,
      diaryDays: dr?.daysPosted || 0,
      diaryCoveragePct: dr?.coveragePct ?? null,
      dailyRoundAvg: roundVals.length ? round1(mean(roundVals)) : null,
    };
  });

  return {
    meta: {
      startDate,
      endDate,
      periodLabel: fmtPeriodLabel(startDate, endDate),
      selectedClassId: selectedClassId || 'all',
      selectedClassName:
        selectedClassId === 'all' || !selectedClassId
          ? 'All Classes'
          : classById.get(String(selectedClassId))?.name || 'Selected Class',
      activeOnly,
      generatedAt,
    },
    overview: {
      totalStudents: scopedStudents.length,
      totalClasses: visibleClasses.length,
      genderBreakdown,
      schoolDaysRecorded: schoolDates.size,
      attendancePct: overallAttendancePct,
      shortAttendanceCount: shortAttendanceTotal,
      netCollected,
      adjustmentTotal,
      totalPending: totalPendingAll,
      defaulterCount: defaulterList.length,
      recoveryPct: round1(overallRecoveryPct),
      testsConducted: totalTestsConducted,
      testsWithResults: totalTestsWithResults,
      testsPendingResults: totalTestsPendingResults,
      resultsEntered: totalValidMarks,
      entryCoveragePct: schoolEntryCoveragePct,
      avgMarksPct: schoolAvgPct,
      passRatePct: schoolPassRatePct,
      classScorecard,
    },
    fees: {
      netCollected,
      adjustmentTotal,
      grossPayments,
      paymentCount,
      totalInvoiceFaceValue,
      invoicesIssued: invoicesInRange.length,
      invoiceCountsByStatus,
      lateFinesAddedInRange,
      totalPending: totalPendingAll,
      recoveryPct: round1(overallRecoveryPct),
      paymentMethodColumns,
      byMethod,
      byFeeType,
      byCashier,
      byClass: feeByClass,
    },
    attendance: {
      overallPct: overallAttendancePct,
      totalPresent,
      totalAbsent,
      totalMarked: overallAttTotal,
      schoolDaysRecorded: schoolDates.size,
      shortAttendanceCount: shortAttendanceTotal,
      leaveDays: totalApprovedLeaveDays,
      shortLeaves: totalShortLeaves,
      byClass: attendanceByClass,
      students: attendanceStudents,
    },
    defaulters: {
      count: defaulterList.length,
      totalPending: totalPendingAll,
      byClass: Array.from(defaultersByClass.values()).sort(
        (a, b) => b.totalPending - a.totalPending
      ),
      list: defaulterList,
    },
    academics: {
      testsConducted: totalTestsConducted,
      testsWithResults: totalTestsWithResults,
      testsPendingResults: totalTestsPendingResults,
      resultsEntered: totalValidMarks,
      expectedEntries: totalExpectedEntries,
      entryCoveragePct: schoolEntryCoveragePct,
      avgPct: schoolAvgPct,
      medianPct: schoolMedianPct,
      passRatePct: schoolPassRatePct,
      gradeCounts: schoolGradeCounts,
      byClass: academicByClass,
      bySubject: academicBySubject,
      byTestType: academicByTestType,
      topPerformers,
      atRiskStudents,
      testsList,
      studentsList: studentList,
    },
    checking: {
      totalDuties: dutiesList.length,
      completed: dutyStatusCounts.completed,
      awaitingRecheck: dutyStatusCounts.awaiting_recheck,
      inProgress: dutyStatusCounts.in_progress,
      checking: dutyStatusCounts.checking,
      returned: dutyStatusCounts.returned,
      overdue: overdueDuties,
      completionPct: chkCompletionPct,
      logsCount: chkLogsCount,
      reviewsCount: chkReviewsCount,
      studentsChecked: chkStudentsChecked,
      studentsNotPresent: chkStudentsNotPresent,
      cleanCount: chkCleanCount,
      cleanRatePct: chkCleanRatePct,
      unchecked: chkUnchecked,
      noCorrection: chkNoCorrection,
      poorChecking: chkPoorChecking,
      wrongAnswer: chkWrongAnswer,
      totalIssues: chkTotalIssues,
      byClass: checkingByClass,
      byStaff: checkingByStaff,
      bySubject: checkingBySubject,
      dutiesList,
    },
    engagement: {
      diary: {
        totalEntries: totalDiaryEntries,
        postedDays: totalDiaryPostedDays,
        expectedDays: totalDiaryExpectedDays,
        coveragePct: diaryCoveragePct,
        byClass: diaryByClass,
      },
      dailyRounds: {
        count: scopedRounds.length,
        totalScore: roundScores.length ? round1(roundScores.reduce((s, v) => s + v, 0)) : null,
        avgScore: roundScores.length ? round1(mean(roundScores)) : null,
        avgPct: roundScores.length ? round1((mean(roundScores) / 5) * 100) : null,
        byClass: dailyRoundsByClass,
      },
      syllabus: {
        count: scopedSyllabus.length,
        avgScore: scopedSyllabus.filter(s => s.avgScore !== null).length
          ? round1(mean(scopedSyllabus.filter(s => s.avgScore !== null).map(s => s.avgScore)))
          : null,
        list: scopedSyllabus,
      },
      ptm: {
        count: scopedPtms.length,
        invited: ptmParts.length,
        present: ptmPresentCount,
        attendancePct:
          ptmParts.length > 0 ? round1((ptmPresentCount / ptmParts.length) * 100) : null,
        list: ptmList,
      },
      activities: {
        count: scopedActivities.length,
        list: scopedActivities,
      },
    },
    operations: {
      admissionsInRange,
      inquiriesInRange,
      complaintsInRange: complaintsInRangeList.length,
      openComplaints,
      payrollRunsInRange: payrollRunsInRange.length,
    },
  };
}
