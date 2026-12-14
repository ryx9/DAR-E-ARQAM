import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LATE_PAYMENT_FINE_TYPE,
  buildLateFineDescription,
  computePaymentWithFine,
  getLateDays,
  parseFineAmount,
  statusAfterPayment,
  suggestedLateFine,
} from './lateFeeFine.mjs';

test('getLateDays and suggestedLateFine calculate overdue days accurately without timezone drift', () => {
  assert.equal(getLateDays('2026-12-10', '2026-12-10'), 0);
  assert.equal(getLateDays('2026-12-10', '2026-12-08'), 0);
  assert.equal(getLateDays('2026-12-10', '2026-12-14'), 4);
  assert.equal(getLateDays(null, '2026-12-14'), 0);
  assert.equal(suggestedLateFine('2026-12-10', '2026-12-14'), 200);
});

test('parseFineAmount ignores invalid, negative, and zero values', () => {
  assert.equal(parseFineAmount(''), 0);
  assert.equal(parseFineAmount('-50'), 0);
  assert.equal(parseFineAmount('0'), 0);
  assert.equal(parseFineAmount('abc'), 0);
  assert.equal(parseFineAmount('250.5'), 250.5);
});

test('buildLateFineDescription prefers custom note or includes overdue days when late', () => {
  assert.equal(
    buildLateFineDescription({ dueDate: '2026-12-10', daysLate: 1 }),
    'Late payment fine (1 day after due date 2026-12-10)'
  );
  assert.equal(
    buildLateFineDescription({ dueDate: '2026-12-10', daysLate: 3 }),
    'Late payment fine (3 days after due date 2026-12-10)'
  );
  assert.equal(
    buildLateFineDescription({
      dueDate: '2026-12-10',
      daysLate: 3,
      customNote: 'Principal approved Rs 100',
    }),
    'Principal approved Rs 100'
  );
  assert.equal(buildLateFineDescription({ daysLate: 0 }), 'Late payment fine');
  assert.equal(LATE_PAYMENT_FINE_TYPE, 'Late Payment Fine');
});

test('computePaymentWithFine appends fine to grand total and collection without disturbing existing items', () => {
  const details = [
    { id: 10, fee_type: 'Tuition Fee', amount: 5000 },
    { id: 11, fee_type: 'Stationery', amount: 1000 },
  ];
  const paidHistoryMap = { 11: 1000 };

  const withoutFine = computePaymentWithFine({
    details,
    paidHistoryMap,
    paymentInputs: { 10: 5000, 11: 0 },
    grandTotal: 6000,
    applyLateFine: false,
    fineAmount: 300,
  });
  assert.equal(withoutFine.normalizedFineAmount, 0);
  assert.equal(withoutFine.updatedGrandTotal, 6000);
  assert.equal(withoutFine.totalPayingNow, 5000);
  assert.equal(withoutFine.balanceAfterPayment, 0);
  assert.equal(withoutFine.fineMissingOrInvalid, false);

  const withFineFull = computePaymentWithFine({
    details,
    paidHistoryMap,
    paymentInputs: { 10: 5000, 11: 0 },
    grandTotal: 6000,
    applyLateFine: true,
    fineAmount: 300,
  });
  assert.equal(withFineFull.normalizedFineAmount, 300);
  assert.equal(withFineFull.updatedGrandTotal, 6300);
  assert.equal(withFineFull.effectiveBalanceDue, 5300);
  assert.equal(withFineFull.totalPayingNow, 5300);
  assert.equal(withFineFull.balanceAfterPayment, 0);
  assert.equal(withFineFull.fineMissingOrInvalid, false);
  assert.equal(
    statusAfterPayment(withFineFull.updatedGrandTotal, 1000 + withFineFull.totalPayingNow),
    'paid'
  );

  const withFinePartial = computePaymentWithFine({
    details,
    paidHistoryMap,
    paymentInputs: { 10: 2000, 11: 0 },
    grandTotal: 6000,
    applyLateFine: true,
    fineAmount: 300,
  });
  assert.equal(withFinePartial.totalPayingNow, 2300);
  assert.equal(withFinePartial.balanceAfterPayment, 3000);
  assert.equal(
    statusAfterPayment(withFinePartial.updatedGrandTotal, 1000 + withFinePartial.totalPayingNow),
    'partial'
  );

  const withFineOnly = computePaymentWithFine({
    details,
    paidHistoryMap,
    paymentInputs: { 10: 0, 11: 0 },
    grandTotal: 6000,
    applyLateFine: true,
    fineAmount: 200,
  });
  assert.equal(withFineOnly.totalPayingNow, 200);
  assert.equal(withFineOnly.balanceAfterPayment, 5000);
  assert.equal(
    statusAfterPayment(withFineOnly.updatedGrandTotal, 1000 + withFineOnly.totalPayingNow),
    'partial'
  );

  const withEmptyFineEnabled = computePaymentWithFine({
    details,
    paidHistoryMap,
    paymentInputs: { 10: 5000, 11: 0 },
    grandTotal: 6000,
    applyLateFine: true,
    fineAmount: '',
  });
  assert.equal(withEmptyFineEnabled.fineMissingOrInvalid, true);
  assert.equal(withEmptyFineEnabled.normalizedFineAmount, 0);
});
