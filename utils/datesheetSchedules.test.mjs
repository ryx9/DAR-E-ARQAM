import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createScheduleTrack,
  findScheduleClassConflicts,
  getAllSelectedClassIds,
  getAvailableSubjectsForClasses,
  getClassScheduleMap,
  getExamDateRange,
  getScheduleCounts,
  getScheduleForClass,
  reconstructSchedulesFromBatch,
  validateSchedules,
} from './datesheetSchedules.mjs';

test('getAvailableSubjectsForClasses intersects subjects only within one track', () => {
  const classSubjects = {
    1: [{ name: 'English' }, { name: 'Urdu' }, { name: 'Math' }],
    2: [{ name: 'English' }, { name: 'Urdu' }, { name: 'Science' }],
    8: [{ name: 'Physics' }, { name: 'Chemistry' }, { name: 'English' }],
  };
  assert.deepEqual(getAvailableSubjectsForClasses([1, 2], classSubjects), ['English', 'Urdu']);
  assert.deepEqual(getAvailableSubjectsForClasses([8], classSubjects), [
    'Physics',
    'Chemistry',
    'English',
  ]);
  assert.deepEqual(getAvailableSubjectsForClasses([], classSubjects), []);
});

test('validateSchedules enforces distinct class assignment, labels, and per-track subjects', () => {
  const classSubjects = {
    1: [{ name: 'English' }, { name: 'Urdu' }],
    8: [{ name: 'Physics' }, { name: 'Math' }],
  };

  const valid = [
    createScheduleTrack({
      label: 'Primary',
      classIds: [1],
      rows: [{ subject: 'English', test_name: '', date: '2027-02-01' }],
    }),
    createScheduleTrack({
      label: 'Senior',
      classIds: [8],
      rows: [{ subject: 'Physics', test_name: '', date: '2027-02-02' }],
    }),
  ];
  assert.equal(validateSchedules(valid, classSubjects), '');
  assert.deepEqual(getAllSelectedClassIds(valid), [1, 8]);
  assert.deepEqual(getExamDateRange(valid), {
    start: '2027-02-01',
    end: '2027-02-02',
    count: 2,
  });
  assert.equal(getScheduleCounts(valid).classPapers, 2);
  assert.equal(getScheduleForClass(valid, 8)[0].subject, 'Physics');
  assert.equal(getClassScheduleMap(valid)['1'][0].subject, 'English');

  const duplicateClass = [
    createScheduleTrack({
      label: 'A',
      classIds: [1],
      rows: [{ subject: 'English', test_name: '', date: '2027-02-01' }],
    }),
    createScheduleTrack({
      label: 'B',
      classIds: [1],
      rows: [{ subject: 'Urdu', test_name: '', date: '2027-02-02' }],
    }),
  ];
  assert.match(validateSchedules(duplicateClass, classSubjects, { 1: 'Grade 1' }), /one schedule/);
  assert.match(validateSchedules(duplicateClass, classSubjects, { 1: 'Grade 1' }), /Grade 1/);
  assert.deepEqual(findScheduleClassConflicts(duplicateClass), [
    {
      classId: 1,
      scheduleKeys: [duplicateClass[0].key, duplicateClass[1].key],
      scheduleLabels: ['A', 'B'],
    },
  ]);

  const wrongSubject = [
    createScheduleTrack({
      label: 'Primary',
      classIds: [1],
      rows: [{ subject: 'Physics', test_name: '', date: '2027-02-01' }],
    }),
  ];
  assert.match(validateSchedules(wrongSubject, classSubjects), /assigned to every class/);
});

test('reconstructSchedulesFromBatch keeps explicit tracks and clears IDs when reusing', () => {
  const data = {
    datesheet_batch_schedules: [
      { id: 11, label: 'Junior', sort_order: 0 },
      { id: 12, label: 'Senior', sort_order: 1 },
    ],
    datesheet_batch_classes: [
      { class_id: 1, schedule_id: 11 },
      { class_id: 8, schedule_id: 12 },
    ],
    datesheet_batch_tests: [
      {
        schedule_id: 11,
        tests: {
          id: 101,
          class_id: 1,
          subject: 'Urdu',
          test_name: 'Term - Urdu',
          date: '2027-02-02',
          test_type: 'Terminal-1',
        },
      },
      {
        schedule_id: 12,
        tests: {
          id: 201,
          class_id: 8,
          subject: 'Physics',
          test_name: 'Term - Physics',
          date: '2027-02-01',
          test_type: 'Terminal-1',
        },
      },
    ],
  };

  const edited = reconstructSchedulesFromBatch(data, false);
  assert.equal(edited.schedules.length, 2);
  assert.equal(edited.schedules[0].id, 11);
  assert.equal(edited.schedules[0].rows[0].ids[1], 101);
  assert.equal(edited.schedules[1].label, 'Senior');
  assert.equal(edited.schedules[1].rows[0].ids[8], 201);

  const reused = reconstructSchedulesFromBatch(data, true);
  assert.equal(reused.schedules[0].id, null);
  assert.deepEqual(reused.schedules[0].rows[0].ids, {});
});

test('reconstructSchedulesFromBatch splits legacy batches when classes have different schedules', () => {
  const legacy = {
    datesheet_batch_schedules: [],
    datesheet_batch_classes: [{ class_id: 1 }, { class_id: 2 }, { class_id: 8 }],
    datesheet_batch_tests: [
      {
        tests: {
          id: 1,
          class_id: 1,
          subject: 'Urdu',
          test_name: 'U',
          date: '2027-02-01',
          test_type: 'Midterm-1',
        },
      },
      {
        tests: {
          id: 2,
          class_id: 2,
          subject: 'Urdu',
          test_name: 'U',
          date: '2027-02-01',
          test_type: 'Midterm-1',
        },
      },
      {
        tests: {
          id: 3,
          class_id: 8,
          subject: 'Physics',
          test_name: 'P',
          date: '2027-02-03',
          test_type: 'Midterm-1',
        },
      },
    ],
  };

  const result = reconstructSchedulesFromBatch(legacy, false);
  assert.equal(result.schedules.length, 2);
  assert.deepEqual(result.schedules[0].classIds, [1, 2]);
  assert.deepEqual(result.schedules[1].classIds, [8]);
  assert.equal(result.testType, 'Midterm-1');
});
