export const LATE_PAYMENT_FINE_TYPE = 'Late Payment Fine';
export const DAILY_LATE_FEE = 50;

export function roundCurrency(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function parseFineAmount(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return roundCurrency(num);
}

function parseIsoDateUtc(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

export function getLateDays(dueDate, paymentDate) {
  const dueMs = parseIsoDateUtc(dueDate);
  const payMs = parseIsoDateUtc(paymentDate);
  if (dueMs === null || payMs === null) return 0;
  const diffDays = Math.floor((payMs - dueMs) / 86400000);
  return Math.max(0, diffDays);
}

export function suggestedLateFine(dueDate, paymentDate, ratePerDay = DAILY_LATE_FEE) {
  const days = getLateDays(dueDate, paymentDate);
  return roundCurrency(days * Math.max(0, Number(ratePerDay) || 0));
}

export function buildLateFineDescription({ dueDate, daysLate = 0, customNote = '' } = {}) {
  const trimmed = String(customNote || '').trim();
  if (trimmed) return trimmed;
  if (daysLate > 0 && dueDate) {
    return `Late payment fine (${daysLate} day${daysLate === 1 ? '' : 's'} after due date ${dueDate})`;
  }
  return 'Late payment fine';
}

export function statusAfterPayment(invoiceTotal, totalPaid) {
  const total = roundCurrency(invoiceTotal);
  const paid = roundCurrency(totalPaid);
  if (paid >= total) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export function computePaymentWithFine({
  details = [],
  paidHistoryMap = {},
  paymentInputs = {},
  grandTotal = 0,
  applyLateFine = false,
  fineAmount = 0,
} = {}) {
  let otherPayingNow = 0;
  let isAnyItemOverpaying = false;

  const calculatedDetails = details.map(item => {
    const totalAmount = roundCurrency(item.amount || 0);
    const alreadyPaid = roundCurrency(paidHistoryMap[item.id] || 0);
    const remainingBalance = roundCurrency(totalAmount - alreadyPaid);
    const payingNow = roundCurrency(paymentInputs[item.id] || 0);

    const isOver = payingNow > remainingBalance + 0.1;
    if (isOver) isAnyItemOverpaying = true;
    otherPayingNow = roundCurrency(otherPayingNow + payingNow);

    return {
      ...item,
      totalAmount,
      alreadyPaid,
      remainingBalance,
      payingNow,
      isOver,
      isFullyPaid: remainingBalance <= 0,
    };
  });

  const normalizedFineAmount = applyLateFine ? parseFineAmount(fineAmount) : 0;
  const fineMissingOrInvalid = Boolean(applyLateFine) && normalizedFineAmount <= 0;
  const totalPayingNow = roundCurrency(otherPayingNow + normalizedFineAmount);
  const baseGrandTotal = roundCurrency(grandTotal);
  const totalPreviouslyPaid = roundCurrency(
    Object.values(paidHistoryMap).reduce((sum, val) => sum + (Number(val) || 0), 0)
  );
  const updatedGrandTotal = roundCurrency(baseGrandTotal + normalizedFineAmount);
  const globalBalance = roundCurrency(baseGrandTotal - totalPreviouslyPaid);
  const effectiveBalanceDue = roundCurrency(updatedGrandTotal - totalPreviouslyPaid);
  const balanceAfterPayment = Math.max(0, roundCurrency(effectiveBalanceDue - totalPayingNow));

  return {
    calculatedDetails,
    isAnyItemOverpaying,
    normalizedFineAmount,
    fineMissingOrInvalid,
    otherPayingNow,
    totalPayingNow,
    totalPreviouslyPaid,
    baseGrandTotal,
    updatedGrandTotal,
    globalBalance,
    effectiveBalanceDue,
    balanceAfterPayment,
  };
}
