import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAdminDailyRoundSheets,
  DAILY_ROUND_FORM_ROWS,
  DAILY_ROUND_MONTHLY_MARKS,
  DAILY_ROUND_TOTAL_MARKS,
  defaultAcademicSession,
  eligibleClassSubjects,
  getMonthWeekPlan,
  isExcludedSubject,
  recalculateSheetTotals,
  splitClassAndSection,
} from './adminDailyRoundReport.mjs';

test('form rows match the exact 27 items and sum to 55 marks (220 monthly)', () => {
  assert.equal(DAILY_ROUND_FORM_ROWS.length, 27);
  const byCategory = {
    MANNERS: 0,
    ACADEMICS: 0,
    'DECORATION & MAINTENANCE': 0,
  };
  let total = 0;
  for (const row of DAILY_ROUND_FORM_ROWS) {
    byCategory[row.category] += row.maxMarks;
    total += row.maxMarks;
  }
  assert.equal(byCategory.MANNERS, 14);
  assert.equal(byCategory.ACADEMICS, 27);
  assert.equal(byCategory['DECORATION & MAINTENANCE'], 14);
  assert.equal(total, DAILY_ROUND_TOTAL_MARKS);
  assert.equal(total * 4, DAILY_ROUND_MONTHLY_MARKS);
  const enc = DAILY_ROUND_FORM_ROWS.find(r => r.key === 'encouraging_phrases');
  assert.equal(enc?.maxMarks, 3);
});

test('getMonthWeekPlan produces two entries in the second week of a month', () => {
  const plan = getMonthWeekPlan('2026-12-01', '2026-12-09');
  assert.equal(plan.length, 1);
  assert.equal(plan[0].monthKey, '2026-12');
  assert.equal(plan[0].slots.filter(Boolean).length, 2);
  assert.ok(plan[0].slots[0]);
  assert.ok(plan[0].slots[1]);
  assert.equal(plan[0].slots[2], null);
  assert.equal(plan[0].slots[3], null);
});

test('getMonthWeekPlan splits multi-month ranges into 4-week monthly sheets', () => {
  const plan = getMonthWeekPlan('2026-11-01', '2026-12-09');
  assert.equal(plan.length, 2);
  assert.equal(plan[0].monthKey, '2026-11');
  assert.equal(plan[0].slots.filter(Boolean).length, 4);
  assert.equal(plan[1].monthKey, '2026-12');
  assert.equal(plan[1].slots.filter(Boolean).length, 2);
});

test('SVT subject is excluded at all cost', () => {
  assert.equal(isExcludedSubject('SVT'), true);
  assert.equal(isExcludedSubject('svt'), true);
  assert.equal(isExcludedSubject('S.V.T.'), true);
  assert.equal(isExcludedSubject('SVT Practical'), true);
  assert.equal(isExcludedSubject('Science'), false);
  assert.equal(isExcludedSubject('Mathematics'), false);

  const filtered = eligibleClassSubjects([
    { id: 1, name: 'SVT' },
    { id: 2, name: 'English' },
    { id: 3, name: 'svt' },
    { id: 4, name: 'Urdu' },
  ]);
  assert.deepEqual(filtered, ['English', 'Urdu']);
});

test('buildAdminDailyRoundSheets covers all classes, extrapolates optimistically, and replaces SVT even on recorded visits', () => {
  const classes = [
    { id: 1, name: 'Class 5 - A' },
    { id: 2, name: 'Class 6 (Iqbal)' },
  ];
  const classSubjects = {
    1: [
      { id: 10, name: 'SVT' },
      { id: 11, name: 'Mathematics' },
      { id: 12, name: 'English' },
    ],
    2: [
      { id: 10, name: 'S.V.T' },
      { id: 13, name: 'Science' },
    ],
  };
  const visits = [
    {
      id: 'round-1',
      class_id: 1,
      visit_date: '2026-12-03',
      subject: 'SVT',
      score: 4.1,
      ratings: {
        class_cleanliness: '4',
        discipline: '4',
        student_behaviour: '5',
        student_cleanliness: '4',
        uniform: '4',
        nails: '4',
        syllabus_planning: '4',
        timetable: '4',
        student_response: '4',
        student_learning: '4',
        books_condition: '4',
        book_checking: '4',
        book_rechecking: '4',
        attendance_register: '5',
        cms_updates: '4',
      },
    },
  ];

  const sheets = buildAdminDailyRoundSheets({
    classes,
    visits,
    classSubjects,
    startDate: '2026-12-01',
    endDate: '2026-12-09',
    observerName: 'Principal',
  });

  assert.equal(sheets.length, 2);

  // Class 1: week 1 recorded (SVT replaced), week 2 extrapolated, weeks 3 & 4 null
  const s1 = sheets[0];
  assert.equal(s1.classLabel, 'Class 5');
  assert.equal(s1.section, 'A');
  assert.equal(s1.activeWeeksCount, 2);
  assert.equal(s1.weeks[0].source, 'recorded');
  assert.equal(s1.weeks[0].visitDate, '2026-12-03');
  assert.notEqual(s1.weeks[0].subject.toUpperCase(), 'SVT');
  assert.ok(['Mathematics', 'English'].includes(s1.weeks[0].subject));
  assert.equal(s1.weeks[1].source, 'extrapolated');
  assert.ok(s1.weeks[1].visitDate >= '2026-12-08' && s1.weeks[1].visitDate <= '2026-12-09');
  assert.ok(['Mathematics', 'English'].includes(s1.weeks[1].subject));
  assert.equal(s1.weeks[2], null);
  assert.equal(s1.weeks[3], null);
  assert.ok(s1.weeks[0].weekTotal >= 42 && s1.weeks[0].weekTotal <= 52);
  assert.ok(s1.weeks[1].weekTotal >= 42 && s1.weeks[1].weekTotal <= 52);

  // Class 2: both weeks extrapolated, never SVT
  const s2 = sheets[1];
  assert.equal(s2.classLabel, 'Class 6');
  assert.equal(s2.section, 'Iqbal');
  assert.equal(s2.weeks[0].source, 'extrapolated');
  assert.equal(s2.weeks[1].source, 'extrapolated');
  assert.equal(s2.weeks[0].subject, 'Science');
  assert.equal(s2.weeks[1].subject, 'Science');

  // Recalculation check
  const edited = structuredClone(s1);
  edited.weeks[0].marksByKey.greetings = 0;
  const recalc = recalculateSheetTotals(edited);
  assert.equal(recalc.weeks[0].weekTotal, s1.weeks[0].weekTotal - s1.weeks[0].marksByKey.greetings);
});

test('weekly scores stay mostly in 42-50, occasionally 50-52, never above 52, and vary with randomSeed', () => {
  const classes = Array.from({ length: 15 }, (_, idx) => ({
    id: idx + 1,
    name: `Class ${idx + 1}`,
  }));
  const sheetsA = buildAdminDailyRoundSheets({
    classes,
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    randomSeed: 101,
  });
  const sheetsB = buildAdminDailyRoundSheets({
    classes,
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    randomSeed: 202,
  });

  const totalsA = sheetsA.flatMap(s => s.weeks.filter(Boolean).map(w => w.weekTotal));
  const totalsB = sheetsB.flatMap(s => s.weeks.filter(Boolean).map(w => w.weekTotal));

  assert.equal(totalsA.length, 60);
  for (const total of [...totalsA, ...totalsB]) {
    assert.ok(total >= 42 && total <= 52, `Expected total in 42..52, got ${total}`);
  }

  const inCoreRange = totalsA.filter(t => t >= 42 && t <= 50).length;
  const inHighRange = totalsA.filter(t => t > 50 && t <= 52).length;
  assert.ok(
    inCoreRange > inHighRange,
    `Expected mostly 42-50, got ${inCoreRange} vs ${inHighRange}`
  );
  assert.ok(
    totalsA.some(t => t >= 50),
    'Expected at least occasional 50-52 totals'
  );
  assert.notDeepEqual(totalsA, totalsB);
});

test('splitClassAndSection and defaultAcademicSession handle common formats', () => {
  assert.deepEqual(splitClassAndSection('Class 3 - Rose'), {
    classLabel: 'Class 3',
    section: 'Rose',
  });
  assert.deepEqual(splitClassAndSection('Nursery', 'Blue'), {
    classLabel: 'Nursery',
    section: 'Blue',
  });
  assert.equal(defaultAcademicSession('2026-12-09'), '2026-2027');
  assert.equal(defaultAcademicSession('2026-02-15'), '2025-2026');
});
