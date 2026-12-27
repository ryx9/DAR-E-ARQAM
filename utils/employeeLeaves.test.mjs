import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateLeaveDays,
  formatLeaveDays,
  formatLeaveDateRange,
  getLeaveTypeLabel,
  isSingleDayLeaveType,
  summarizeEmployeeLeaves,
} from './employeeLeaves.mjs';

test('calculateLeaveDays handles full-day ranges, half-day, short leave, and invalid ranges', () => {
  assert.equal(calculateLeaveDays('casual', '2026-12-10', '2026-12-10'), 1);
  assert.equal(calculateLeaveDays('sick', '2026-12-10', '2026-12-14'), 5);
  assert.equal(calculateLeaveDays('half_day', '2026-12-10', '2026-12-14'), 0.5);
  assert.equal(calculateLeaveDays('short_leave', '2026-12-10', '2026-12-10'), 0.25);
  assert.equal(calculateLeaveDays('casual', '2026-12-14', '2026-12-10'), 0);
  assert.equal(isSingleDayLeaveType('half_day'), true);
  assert.equal(isSingleDayLeaveType('short_leave'), true);
  assert.equal(isSingleDayLeaveType('casual'), false);
});

test('format helpers produce readable labels and durations', () => {
  assert.equal(getLeaveTypeLabel('half_day'), 'Half-day leave');
  assert.equal(formatLeaveDays(0.25), '0.25 day (Short)');
  assert.equal(formatLeaveDays(0.5), '0.5 day (Half)');
  assert.equal(formatLeaveDays(1), '1 day');
  assert.equal(formatLeaveDays(3), '3 days');
  assert.equal(formatLeaveDateRange('2026-12-10', '2026-12-10'), '10 Dec 2026');
  assert.equal(formatLeaveDateRange('2026-12-10', '2026-12-12'), '10 Dec 2026 – 12 Dec 2026');
});

test('summarizeEmployeeLeaves separates pending, approved, rejected, and scopes by year', () => {
  const summary = summarizeEmployeeLeaves(
    [
      { leave_type: 'casual', start_date: '2026-03-01', total_days: 2, status: 'approved' },
      { leave_type: 'sick', start_date: '2026-04-10', total_days: 3, status: 'approved' },
      { leave_type: 'half_day', start_date: '2026-05-05', total_days: 0.5, status: 'approved' },
      { leave_type: 'sick', start_date: '2026-06-01', total_days: 1, status: 'pending' },
      { leave_type: 'annual', start_date: '2026-07-01', total_days: 4, status: 'rejected' },
      { leave_type: 'casual', start_date: '2025-12-20', total_days: 2, status: 'approved' },
    ],
    { year: 2026 }
  );

  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.approvedCount, 3);
  assert.equal(summary.rejectedCount, 1);
  assert.equal(summary.approvedDays, 5.5);
  assert.deepEqual(summary.byType, { casual: 2, sick: 3, half_day: 0.5 });
});
