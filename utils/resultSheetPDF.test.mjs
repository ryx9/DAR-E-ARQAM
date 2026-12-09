import assert from 'node:assert/strict';
import test from 'node:test';
import { computeColumns, generateResultSheetPDF } from './resultSheetPDF.js';

test('computeColumns always keeps all columns inside exact 269mm single-page printable width', () => {
  for (const subjectCount of [0, 1, 5, 8, 12, 16, 20]) {
    const { posW, studentW, subW, overallW } = computeColumns(subjectCount);
    const totalW = posW + studentW + subjectCount * subW + overallW;
    assert.ok(Math.abs(totalW - 269) < 1e-6, `subjectCount=${subjectCount} totalW=${totalW}`);
    if (subjectCount > 0) assert.ok(subW > 0);
  }
});

test('generateResultSheetPDF keeps all 14 subject columns on single page width and generates summary page', async () => {
  const subjects = Array.from({ length: 14 }, (_, i) => `Subject ${i + 1}`);
  const studentsResults = [
    {
      studentName: 'Ayesha Khan',
      fatherName: 'Tariq Khan',
      dasNumber: '1001',
      marksData: subjects.map(subject => ({ subject, obtained_marks: 45, total_marks: 50 })),
      overallPercent: 90,
      overallGrade: 'A+',
      position: 1,
    },
    {
      studentName: 'Bilal Ahmed',
      fatherName: 'Ahmed Ali',
      dasNumber: '1002',
      marksData: subjects
        .slice(0, 10)
        .map(subject => ({ subject, obtained_marks: 15, total_marks: 50 })),
      overallPercent: 30,
      overallGrade: 'F',
      position: 2,
    },
  ];
  const subjectAverages = Object.fromEntries(subjects.map(s => [s, '60.0']));

  const doc = await generateResultSheetPDF({
    studentsResults,
    subjects,
    subjectAverages,
    className: 'Class 8-A',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    logo: null,
    skipSave: true,
  });

  // 2 students + 14 subjects => 1 data page (never horizontal column-split!) + 1 summary page = 2 pages
  assert.equal(doc.internal.getNumberOfPages(), 2);
});

test('generateResultSheetPDF handles empty student list cleanly without throwing', async () => {
  const doc = await generateResultSheetPDF({
    studentsResults: [],
    subjects: ['English', 'Urdu'],
    subjectAverages: {},
    className: 'Class 1-A',
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    logo: null,
    skipSave: true,
  });
  assert.equal(doc.internal.getNumberOfPages(), 1);
});
