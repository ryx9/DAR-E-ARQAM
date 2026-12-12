import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatPayrollMonth,
  isValidPayrollPeriod,
  PAYROLL_MONTHS,
  payrollYearOptions,
  shiftPayrollPeriod,
} from './period.mjs';

test('payroll period validation accepts YYYY-MM and rejects invalid periods', () => {
  assert.equal(isValidPayrollPeriod('2026-01'), true);
  assert.equal(isValidPayrollPeriod('2026-12'), true);
  assert.equal(isValidPayrollPeriod('2026-00'), false);
  assert.equal(isValidPayrollPeriod('2026-13'), false);
  assert.equal(isValidPayrollPeriod('2026-12-01'), false);
  assert.equal(PAYROLL_MONTHS.length, 12);
});

test('shiftPayrollPeriod steps across year boundaries cleanly', () => {
  assert.equal(shiftPayrollPeriod('2026-01', -1), '2025-12');
  assert.equal(shiftPayrollPeriod('2026-12', 1), '2027-01');
  assert.equal(shiftPayrollPeriod('2026-06', -3), '2026-03');
  assert.equal(shiftPayrollPeriod('2026-06', 6), '2026-12');
});

test('payrollYearOptions always covers past, future, and arbitrary selected years', () => {
  const now = new Date('2026-12-12T00:00:00Z');
  const years = payrollYearOptions('2026-12', now);
  assert.ok(years.includes('2020'));
  assert.ok(years.includes('2026'));
  assert.ok(years.includes('2029'));

  const extended = payrollYearOptions('2018-04', now);
  assert.equal(extended[0], '2018');
  assert.ok(payrollYearOptions('2035-01', now).includes('2035'));
});

test('formatPayrollMonth formats YYYY-MM into month and year', () => {
  assert.equal(formatPayrollMonth('2026-12'), 'December 2026');
  assert.equal(formatPayrollMonth('2025-02'), 'February 2025');
});
