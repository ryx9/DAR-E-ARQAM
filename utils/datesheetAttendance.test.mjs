import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDatesheetAttendanceStats,
  summarizeDatesheetAttendance,
} from './datesheetAttendance.mjs';

test('summarizes unique attendance dates per active student and class', () => {
  const students = [
    { studentid: 'A1', class_id: 1 },
    { studentid: 'A2', class_id: 1 },
    { studentid: 'B1', class_id: 2 },
  ];
  const attendance = [
    { studentid: 'A1', class_id: 1, date: '2026-01-01', status: 'Present' },
    { studentid: 'A1', class_id: 1, date: '2026-01-01', status: 'Present' },
    { studentid: 'A2', class_id: 1, date: '2026-01-01', status: 'Absent' },
    { studentid: 'A1', class_id: 1, date: '2026-01-02', status: 'Absent' },
    { studentid: 'A2', class_id: 1, date: '2026-01-02', status: 'Present' },
    { studentid: 'inactive', class_id: 1, date: '2026-01-03', status: 'Present' },
    { studentid: 'B1', class_id: 2, date: '2026-01-04', status: 'Present' },
  ];

  const summary = summarizeDatesheetAttendance(attendance, students);

  assert.deepEqual(summary.get('A1'), {
    totalDays: 2,
    presentDays: 1,
    absentDays: 1,
    percentage: 50,
    shortAttendance: true,
  });
  assert.deepEqual(summary.get('A2'), {
    totalDays: 2,
    presentDays: 1,
    absentDays: 1,
    percentage: 50,
    shortAttendance: true,
  });
  assert.equal(summary.get('B1').percentage, 100);
});

test('marks only attendance below 75 percent as short', () => {
  assert.equal(
    getDatesheetAttendanceStats({ totalDays: 4, presentDays: 3 }).shortAttendance,
    false
  );
  assert.equal(getDatesheetAttendanceStats({ totalDays: 4, presentDays: 2 }).shortAttendance, true);
  assert.deepEqual(getDatesheetAttendanceStats(), {
    totalDays: 0,
    presentDays: 0,
    absentDays: 0,
    percentage: null,
    shortAttendance: false,
  });
});
