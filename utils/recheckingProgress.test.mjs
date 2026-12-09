import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyActivitySeries,
  diffIsoDays,
  formatDayHeading,
  getDutyActionState,
  getDutyUrgency,
  groupLogsByDay,
  mergeClassStudentRows,
  shiftIsoDate,
  sortDutiesForWorkspace,
  summarizeDutyProgress,
  summarizeStudentRows,
  validateRecheckingSubmission,
} from './recheckingProgress.mjs';

test('summarizeDutyProgress aggregates only the active round and computes percent', () => {
  const duty = { id: 'd1', checking_round: 2, total_items: 40, status: 'in_progress' };
  const logs = [
    {
      id: 'l0',
      duty_id: 'd1',
      review_round: 1,
      worked_on: '2026-11-28',
      entry_type: 'returned',
      satisfactory_count: 15,
      poor_count: 5,
      created_at: '2026-11-28T08:00:00Z',
    },
    {
      id: 'l1',
      duty_id: 'd1',
      review_round: 2,
      worked_on: '2026-12-01',
      entry_type: 'progress',
      very_poor_count: 1,
      poor_count: 2,
      slightly_poor_count: 1,
      satisfactory_count: 6,
      incomplete_or_absent_count: 0,
      syllabus_week: 9,
      created_at: '2026-12-01T09:00:00Z',
    },
    {
      id: 'l2',
      duty_id: 'd1',
      review_round: 2,
      worked_on: '2026-12-02',
      entry_type: 'progress',
      very_poor_count: 0,
      poor_count: 1,
      slightly_poor_count: 0,
      satisfactory_count: 9,
      incomplete_or_absent_count: 0,
      syllabus_week: 10,
      created_at: '2026-12-02T10:00:00Z',
    },
  ];
  const summary = summarizeDutyProgress(duty, logs);
  assert.equal(summary.loggedItems, 20);
  assert.equal(summary.percent, 50);
  assert.equal(summary.remainingItems, 20);
  assert.equal(summary.counts.very_poor_count, 1);
  assert.equal(summary.counts.poor_count, 3);
  assert.equal(summary.counts.satisfactory_count, 15);
  assert.equal(summary.latestSyllabusWeek, 10);
  assert.equal(summary.lastWorkedOn, '2026-12-02');
  assert.equal(summary.partialCount, 2);
});

test('getDutyUrgency flags overdue in_progress and awaiting_recheck duties', () => {
  const overdueInProgress = getDutyUrgency(
    {
      duty_type: 'routine',
      status: 'in_progress',
      rechecking_deadline: '2026-11-30',
    },
    '2026-12-02'
  );
  assert.equal(overdueInProgress.isOverdue, true);
  assert.equal(overdueInProgress.label, 'Overdue 2d');

  const dueToday = getDutyUrgency(
    {
      duty_type: 'exam',
      status: 'checking',
      checking_deadline: '2026-12-02',
    },
    '2026-12-02'
  );
  assert.equal(dueToday.isOverdue, false);
  assert.equal(dueToday.label, 'Due today');
  assert.equal(dueToday.tone, 'soon');

  const done = getDutyUrgency(
    {
      duty_type: 'routine',
      status: 'completed',
      rechecking_deadline: '2026-11-01',
    },
    '2026-12-02'
  );
  assert.equal(done.isOverdue, false);
  assert.equal(done.deadline, null);
});

test('groupLogsByDay groups entries chronologically by worked_on with rechecker breakdown', () => {
  const duties = new Map([
    ['d1', { id: 'd1', class_id: 1, subject: 'Math', duty_type: 'exam' }],
    ['d2', { id: 'd2', class_id: 2, subject: 'Science', duty_type: 'routine' }],
  ]);
  const staff = new Map([
    ['u1', 'Ayesha'],
    ['u2', 'Bilal'],
  ]);
  const logs = [
    {
      id: '1',
      duty_id: 'd1',
      actor_id: 'u1',
      worked_on: '2026-12-01',
      entry_type: 'progress',
      satisfactory_count: 10,
      poor_count: 2,
      created_at: '2026-12-01T08:00:00Z',
    },
    {
      id: '2',
      duty_id: 'd2',
      actor_id: 'u1',
      worked_on: '2026-12-02',
      entry_type: 'completed',
      satisfactory_count: 15,
      created_at: '2026-12-02T10:00:00Z',
    },
    {
      id: '3',
      duty_id: 'd1',
      actor_id: 'u2',
      worked_on: '2026-12-02',
      entry_type: 'progress',
      satisfactory_count: 8,
      created_at: '2026-12-02T11:00:00Z',
    },
  ];
  const days = groupLogsByDay(logs, duties, staff);
  assert.equal(days.length, 2);
  assert.equal(days[0].date, '2026-12-02');
  assert.equal(days[0].totalItems, 23);
  assert.equal(days[0].completedEntries, 1);
  assert.equal(days[0].partialEntries, 1);
  assert.equal(days[0].recheckers.length, 2);
  assert.equal(days[0].recheckers[0].name, 'Ayesha');
  assert.equal(days[0].recheckers[0].items, 15);
  assert.equal(days[1].date, '2026-12-01');
  assert.equal(days[1].totalItems, 12);
});

test('buildDailyActivitySeries generates contiguous day buckets ending on target date', () => {
  const logs = [
    { worked_on: '2026-12-02', entry_type: 'progress', satisfactory_count: 14 },
    { worked_on: '2026-11-30', entry_type: 'completed', satisfactory_count: 20 },
  ];
  const series = buildDailyActivitySeries(logs, '2026-12-02', 5);
  assert.equal(series.length, 5);
  assert.equal(series[0].date, '2026-11-28');
  assert.equal(series[2].date, '2026-11-30');
  assert.equal(series[2].totalItems, 20);
  assert.equal(series[4].date, '2026-12-02');
  assert.equal(series[4].totalItems, 14);
});

test('sortDutiesForWorkspace prioritizes overdue, then in_progress, then ready, then completed', () => {
  const duties = [
    {
      id: 'done',
      duty_type: 'routine',
      status: 'completed',
      rechecker_id: 'u1',
      updated_at: '2026-12-02',
    },
    {
      id: 'ready',
      duty_type: 'routine',
      status: 'awaiting_recheck',
      rechecker_id: 'u1',
      rechecking_deadline: '2026-12-05',
    },
    {
      id: 'prog',
      duty_type: 'routine',
      status: 'in_progress',
      rechecker_id: 'u1',
      rechecking_deadline: '2026-12-05',
    },
    {
      id: 'over',
      duty_type: 'routine',
      status: 'awaiting_recheck',
      rechecker_id: 'u1',
      rechecking_deadline: '2026-11-30',
    },
  ];
  const sorted = sortDutiesForWorkspace(duties, 'u1', false, '2026-12-02');
  assert.deepEqual(
    sorted.map(d => d.id),
    ['over', 'prog', 'ready', 'done']
  );
  assert.equal(getDutyActionState(duties[2], 'u1', false).kind, 'recheck');
  assert.equal(shiftIsoDate('2026-12-02', -2), '2026-11-30');
  assert.equal(diffIsoDays('2026-12-02', '2026-12-05'), 3);
  assert.match(formatDayHeading('2026-12-02', '2026-12-02'), /^Today — /);
});

test('validateRecheckingSubmission enforces routine syllabus week on completion and respects prior progress', () => {
  const routineDuty = { duty_type: 'routine', status: 'in_progress' };
  const examDuty = { duty_type: 'exam', status: 'in_progress' };
  const emptyEntry = {
    very_poor_count: 0,
    poor_count: 0,
    slightly_poor_count: 0,
    satisfactory_count: 0,
    incomplete_or_absent_count: 0,
    syllabus_week: '',
    total_items: '',
    notes: '',
  };

  // Partial save requires at least one item, note, or syllabus week
  const emptyPartialErr = validateRecheckingSubmission({
    duty: routineDuty,
    entry: emptyEntry,
    progress: { latestSyllabusWeek: null },
    mode: 'partial',
  });
  assert.equal(emptyPartialErr?.field, 'counts');

  // Partial save with counts and no syllabus_week is allowed
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: { ...emptyEntry, satisfactory_count: 5 },
      progress: { latestSyllabusWeek: null },
      mode: 'partial',
    }),
    null
  );

  // Completing routine duty without syllabus_week in entry or prior progress fails clearly
  const missingWeekErr = validateRecheckingSubmission({
    duty: routineDuty,
    entry: emptyEntry,
    progress: { latestSyllabusWeek: null },
    mode: 'completed',
  });
  assert.equal(missingWeekErr?.field, 'syllabus_week');
  assert.match(missingWeekErr?.message || '', /syllabus week/i);

  // Completing routine duty succeeds when syllabus_week was saved in an earlier partial update
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: emptyEntry,
      progress: { latestSyllabusWeek: 11 },
      mode: 'completed',
    }),
    null
  );

  // Completing routine duty succeeds with 0 new items when syllabus_week is entered now
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: { ...emptyEntry, syllabus_week: '12' },
      progress: { latestSyllabusWeek: null },
      mode: 'completed',
    }),
    null
  );

  // Invalid syllabus_week or bundle size is caught
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: { ...emptyEntry, syllabus_week: '0' },
      progress: { latestSyllabusWeek: null },
      mode: 'completed',
    })?.field,
    'syllabus_week'
  );
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: { ...emptyEntry, total_items: '-3', syllabus_week: '10' },
      progress: { latestSyllabusWeek: null },
      mode: 'completed',
    })?.field,
    'total_items'
  );

  // Exam duty completes without syllabus_week even with 0 new items after partial progress
  assert.equal(
    validateRecheckingSubmission({
      duty: examDuty,
      entry: emptyEntry,
      progress: { latestSyllabusWeek: null },
      mode: 'completed',
    }),
    null
  );
});

test('mergeClassStudentRows, summarizeStudentRows, and summarizeDutyProgress compute per-student form metrics', () => {
  const classStudents = [
    { id: '101', name: 'Ayesha Khan' },
    { id: '102', name: 'Bilal Ahmed' },
  ];
  const savedEntries = [
    {
      duty_id: 'd1',
      review_round: 1,
      student_id: '101',
      student_key: 's:101',
      student_name: 'Ayesha Khan',
      roll_order: 1,
      is_checked: true,
      unchecked_count: 1,
      no_correction_count: 2,
      poor_checking_count: 0,
      wrong_answer_count: 0,
      remarks: 'Ch 2 missing',
      worked_on: '2026-12-08',
    },
    {
      duty_id: 'd1',
      review_round: 1,
      student_id: null,
      student_key: 'm:zara',
      student_name: 'Zara Unlisted',
      roll_order: 3,
      is_checked: true,
      unchecked_count: 0,
      no_correction_count: 0,
      poor_checking_count: 1,
      wrong_answer_count: 1,
      remarks: 'Wrong Q4',
      worked_on: '2026-12-09',
    },
  ];

  const merged = mergeClassStudentRows({ classStudents, savedEntries });
  assert.equal(merged.length, 3);
  assert.equal(merged[0].is_checked, true);
  assert.equal(merged[0].saved, true);
  assert.equal(merged[1].is_checked, false);
  assert.equal(merged[2].student_name, 'Zara Unlisted');

  merged[1].is_checked = true;
  const rowStats = summarizeStudentRows(merged);
  assert.equal(rowStats.totalStudents, 3);
  assert.equal(rowStats.checkedCount, 3);
  assert.equal(rowStats.unsavedCheckedCount, 1);
  assert.equal(rowStats.unchecked_count, 1);
  assert.equal(rowStats.no_correction_count, 2);
  assert.equal(rowStats.poor_checking_count, 1);
  assert.equal(rowStats.wrong_answer_count, 1);
  assert.equal(rowStats.cleanCount, 1);
  assert.equal(rowStats.issueStudentsCount, 2);

  const summary = summarizeDutyProgress(
    { id: 'd1', checking_round: 1, total_items: 4, status: 'in_progress' },
    [
      {
        id: 'log-1',
        duty_id: 'd1',
        review_round: 1,
        worked_on: '2026-12-08',
        entry_type: 'progress',
        syllabus_week: 12,
        students_checked_count: 1,
      },
    ],
    savedEntries
  );
  assert.equal(summary.studentsChecked, 2);
  assert.equal(summary.loggedItems, 2);
  assert.equal(summary.percent, 50);
  assert.equal(summary.formCounts.unchecked_count, 1);
  assert.equal(summary.formCounts.no_correction_count, 2);
  assert.equal(summary.formCounts.poor_checking_count, 1);
  assert.equal(summary.formCounts.wrong_answer_count, 1);
  assert.equal(summary.counts.very_poor_count, 1);
  assert.equal(summary.latestSyllabusWeek, 12);
  assert.equal(summary.lastWorkedOn, '2026-12-09');
});

test('validateRecheckingSubmission validates studentRows and negative form counts', () => {
  const routineDuty = { duty_type: 'routine', status: 'in_progress' };
  const baseEntry = { syllabus_week: '', total_items: '', notes: '' };
  const uncheckedRow = {
    student_name: 'Student A',
    is_checked: false,
    unchecked_count: 0,
    no_correction_count: 0,
    poor_checking_count: 0,
    wrong_answer_count: 0,
  };

  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: baseEntry,
      progress: { latestSyllabusWeek: null },
      studentRows: [uncheckedRow],
      mode: 'partial',
    })?.field,
    'students'
  );

  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: baseEntry,
      progress: { latestSyllabusWeek: null },
      studentRows: [{ ...uncheckedRow, is_checked: true, unchecked_count: -1 }],
      mode: 'partial',
    })?.field,
    'students'
  );

  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: baseEntry,
      progress: { latestSyllabusWeek: null },
      studentRows: [uncheckedRow],
      mode: 'completed',
    })?.field,
    'students'
  );

  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: baseEntry,
      progress: { latestSyllabusWeek: null },
      studentRows: [{ ...uncheckedRow, is_checked: true }],
      mode: 'completed',
    })?.field,
    'syllabus_week'
  );

  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: { ...baseEntry, syllabus_week: '14' },
      progress: { latestSyllabusWeek: null },
      studentRows: [{ ...uncheckedRow, is_checked: true }],
      mode: 'completed',
    }),
    null
  );

  // not_present-only partial and completed submissions are accepted once routine syllabus_week is provided
  const notPresentRow = {
    student_name: 'Absent Book',
    entry_status: 'not_present',
    is_checked: false,
    unchecked_count: 0,
    no_correction_count: 0,
    poor_checking_count: 0,
    wrong_answer_count: 0,
  };
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: baseEntry,
      progress: { latestSyllabusWeek: null },
      studentRows: [notPresentRow],
      mode: 'partial',
    }),
    null
  );
  assert.equal(
    validateRecheckingSubmission({
      duty: routineDuty,
      entry: { ...baseEntry, syllabus_week: '14' },
      progress: { latestSyllabusWeek: null },
      studentRows: [notPresentRow],
      mode: 'completed',
    }),
    null
  );
});

test('not_present status is resolved, merged, summarized, and counted in duty progress accurately', async () => {
  const { resolveStudentEntryStatus } = await import('./recheckingProgress.mjs');
  assert.equal(
    resolveStudentEntryStatus({ entry_status: 'not_present', is_checked: false }),
    'not_present'
  );
  assert.equal(resolveStudentEntryStatus({ is_checked: true }), 'checked');
  assert.equal(resolveStudentEntryStatus({ is_checked: false }), 'pending');

  const classStudents = [
    { id: '1', name: 'Amina' },
    { id: '2', name: 'Hamza' },
    { id: '3', name: 'Sana' },
  ];
  const savedEntries = [
    {
      duty_id: 'd-np',
      review_round: 1,
      student_id: '1',
      student_key: 's:1',
      student_name: 'Amina',
      roll_order: 1,
      entry_status: 'checked',
      is_checked: true,
      unchecked_count: 0,
      no_correction_count: 0,
      poor_checking_count: 0,
      wrong_answer_count: 0,
      remarks: '',
      worked_on: '2026-12-09',
    },
    {
      duty_id: 'd-np',
      review_round: 1,
      student_id: '2',
      student_key: 's:2',
      student_name: 'Hamza',
      roll_order: 2,
      entry_status: 'not_present',
      is_checked: false,
      unchecked_count: 2,
      no_correction_count: 0,
      poor_checking_count: 0,
      wrong_answer_count: 0,
      remarks: 'Left book at home',
      worked_on: '2026-12-09',
    },
  ];

  const merged = mergeClassStudentRows({ classStudents, savedEntries });
  assert.equal(merged[0].entry_status, 'checked');
  assert.equal(merged[0].saved, true);
  assert.equal(merged[1].entry_status, 'not_present');
  assert.equal(merged[1].is_checked, false);
  assert.equal(merged[1].unchecked_count, 0);
  assert.equal(merged[1].saved, true);
  assert.equal(merged[2].entry_status, 'pending');
  assert.equal(merged[2].saved, false);

  const rowStats = summarizeStudentRows(merged);
  assert.equal(rowStats.checkedCount, 1);
  assert.equal(rowStats.notPresentCount, 1);
  assert.equal(rowStats.accountedCount, 2);
  assert.equal(rowStats.pendingCount, 1);
  assert.equal(rowStats.cleanCount, 1);
  assert.equal(rowStats.unsavedCount, 0);

  const progress = summarizeDutyProgress(
    { id: 'd-np', checking_round: 1, total_items: 4, status: 'in_progress' },
    [],
    savedEntries
  );
  assert.equal(progress.studentsChecked, 1);
  assert.equal(progress.studentsNotPresent, 1);
  assert.equal(progress.loggedItems, 1);
  assert.equal(progress.percent, 50);
  assert.equal(progress.remainingItems, 2);
});
