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

  // Recalculation check (including quarter-point edits)
  const edited = structuredClone(s1);
  edited.weeks[0].marksByKey.greetings = 1.25;
  const recalc = recalculateSheetTotals(edited);
  assert.equal(
    recalc.weeks[0].weekTotal,
    Math.round((s1.weeks[0].weekTotal - s1.weeks[0].marksByKey.greetings + 1.25) * 4) / 4
  );
});

test('marks use 0.25 increments, lowest domain mark is 1, >50 is very rare, and scores correlate logically', () => {
  const classes = Array.from({ length: 60 }, (_, idx) => ({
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

  const weeksA = sheetsA.flatMap(s => s.weeks.filter(Boolean));
  const weeksB = sheetsB.flatMap(s => s.weeks.filter(Boolean));
  const totalsA = weeksA.map(w => w.weekTotal);
  const totalsB = weeksB.map(w => w.weekTotal);

  assert.equal(totalsA.length, 240);

  const fractionalSeen = new Set();
  for (const wk of [...weeksA, ...weeksB]) {
    let recomputed = 0;
    for (const row of DAILY_ROUND_FORM_ROWS) {
      const m = wk.marksByKey[row.key];
      assert.ok(m >= 1, `Expected mark >= 1 for ${row.key}, got ${m}`);
      assert.ok(m <= row.maxMarks, `Expected mark <= ${row.maxMarks} for ${row.key}, got ${m}`);
      assert.equal(
        Math.round(m * 4),
        m * 4,
        `Expected quarter-point mark for ${row.key}, got ${m}`
      );
      const frac = Number((m - Math.floor(m)).toFixed(2));
      if (frac > 0) fractionalSeen.add(frac);
      recomputed += m;
    }
    assert.equal(wk.weekTotal, Math.round(recomputed * 4) / 4);
    assert.ok(
      wk.weekTotal >= 42 && wk.weekTotal <= 52,
      `Expected total in 42..52, got ${wk.weekTotal}`
    );
  }

  assert.ok(fractionalSeen.has(0.25), 'Expected 0.25 marks to appear');
  assert.ok(fractionalSeen.has(0.5), 'Expected 0.5 marks to appear');
  assert.ok(fractionalSeen.has(0.75), 'Expected 0.75 marks to appear');

  const allTotals = [...totalsA, ...totalsB];
  const above50 = allTotals.filter(t => t > 50).length;
  assert.ok(above50 > 0, 'Expected occasional >50 standout week across 480 weeks');
  assert.ok(
    above50 / allTotals.length <= 0.08,
    `Expected >50 to be very rare (<= 8%), got ${above50}/${allTotals.length}`
  );
  assert.notDeepEqual(totalsA, totalsB);

  // Logical rating correlation: stronger ratings yield higher average marks than weaker ratings
  const ratedSheets = buildAdminDailyRoundSheets({
    classes: [
      { id: 1, name: 'Strong Class' },
      { id: 2, name: 'Weak Class' },
    ],
    visits: [
      {
        id: 1,
        class_id: 1,
        visit_date: '2026-11-04',
        subject: 'English',
        score: 4.8,
        ratings: { greetings: 5, class_cleanliness: 5, confidence: 5 },
      },
      {
        id: 2,
        class_id: 2,
        visit_date: '2026-11-04',
        subject: 'English',
        score: 1.5,
        ratings: { greetings: 1, class_cleanliness: 1, confidence: 1 },
      },
    ],
    startDate: '2026-11-01',
    endDate: '2026-11-07',
    randomSeed: 77,
  });

  const strongWeek = ratedSheets[0].weeks[0];
  const weakWeek = ratedSheets[1].weeks[0];
  assert.ok(strongWeek.weekTotal > weakWeek.weekTotal);
  for (const row of DAILY_ROUND_FORM_ROWS) {
    assert.ok(
      weakWeek.marksByKey[row.key] >= 1,
      `Lowest mark must stay >= 1, got ${weakWeek.marksByKey[row.key]}`
    );
  }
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
