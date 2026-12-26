import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSuperAdminReport, getPresetRange, pktRangeBounds } from './superAdminReport.mjs';

test('getPresetRange and pktRangeBounds stay aligned to Asia/Karachi dates', () => {
  const now = new Date('2026-12-26T10:00:00Z'); // 15:00 PKT
  assert.deepEqual(getPresetRange('today', now), {
    startDate: '2026-12-26',
    endDate: '2026-12-26',
  });
  assert.deepEqual(getPresetRange('last7', now), {
    startDate: '2026-12-20',
    endDate: '2026-12-26',
  });
  assert.deepEqual(getPresetRange('lastMonth', now), {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  });
  assert.deepEqual(pktRangeBounds('2026-11-01', '2026-11-30'), {
    startIso: '2026-11-01T00:00:00.000+05:00',
    endIso: '2026-11-30T23:59:59.999+05:00',
  });
});

test('buildSuperAdminReport deduplicates attendance, avoids double-counted arrears, separates adjustments, and tracks test coverage', () => {
  const classes = [
    { id: 1, name: 'Grade 5' },
    { id: 2, name: 'Grade 6' },
  ];
  const students = [
    {
      studentid: 'S1',
      name: 'Ali Raza',
      fathername: 'Raza Khan',
      class_id: 1,
      status: 'active',
      gender: 'Male',
      joining_date: '2026-11-05',
      mobilenumber: '03001234567',
    },
    {
      studentid: 'S2',
      name: 'Ayesha Noor',
      fathername: 'Noor Ahmed',
      class_id: 1,
      status: 'active',
      gender: 'Female',
      joining_date: '2025-04-01',
      mobilenumber: '03007654321',
    },
    {
      studentid: 'S3',
      name: 'Bilal Asim',
      fathername: 'Asim Malik',
      class_id: 2,
      status: 'active',
      gender: 'Male',
      joining_date: '2025-04-01',
      mobilenumber: '',
    },
    {
      studentid: 'S4',
      name: 'Left Student',
      fathername: 'Old',
      class_id: 1,
      status: 'inactive',
      gender: 'Male',
    },
  ];

  const payments = [
    {
      id: 10,
      amount: 3000,
      paid_at: '2026-11-10T05:00:00Z',
      payment_method: 'cash',
      fee_invoice_details: { fee_type: 'Tuition Fee' },
      cashier: { name: 'Cashier A' },
      fee_invoices: {
        student_id: 'S1',
        students: { studentid: 'S1', class_id: 1, status: 'active' },
      },
    },
    {
      id: 11,
      amount: 500,
      paid_at: '2026-11-11T05:00:00Z',
      payment_method: 'adjustment',
      fee_invoice_details: { fee_type: 'Payment Mode Adjustment' },
      cashier: { name: 'Cashier A' },
      fee_invoices: {
        student_id: 'S1',
        students: { studentid: 'S1', class_id: 1, status: 'active' },
      },
    },
    {
      id: 12,
      amount: 2000,
      paid_at: '2026-11-15T05:00:00Z',
      payment_method: 'jazzcash',
      fee_invoice_details: { fee_type: 'Annual Charges' },
      cashier: { name: 'Cashier B' },
      fee_invoices: {
        student_id: 'S3',
        students: { studentid: 'S3', class_id: 2, status: 'active' },
      },
    },
  ];

  const invoices = [
    // S1 has two unpaid invoices in range — latest (102) carries forward arrears and MUST be the only one counted for pending
    {
      id: 101,
      student_id: 'S1',
      invoice_date: '2026-11-01',
      due_date: '2026-11-10',
      status: 'unpaid',
      total_amount: 3000,
      fee_invoice_details: [
        { id: 1, fee_type: 'Tuition Fee - October - 2026', description: '', amount: 3000 },
      ],
      fee_payments: [],
    },
    {
      id: 102,
      student_id: 'S1',
      invoice_date: '2026-11-20',
      due_date: '2026-11-25',
      status: 'partial',
      total_amount: 5200,
      fee_invoice_details: [
        { id: 2, fee_type: 'Tuition Fee - November - 2026', description: '', amount: 2500 },
        { id: 3, fee_type: 'Tuition Fee - October - 2026', description: '', amount: 2500 },
        { id: 4, fee_type: 'Late Payment Fine', description: 'Overdue fine', amount: 200 },
      ],
      fee_payments: [{ invoice_detail_id: 2, amount: 1500 }],
    },
    // S4 is inactive and should be excluded when activeOnly = true
    {
      id: 103,
      student_id: 'S4',
      invoice_date: '2026-11-01',
      status: 'unpaid',
      total_amount: 4000,
      fee_invoice_details: [{ id: 5, fee_type: 'Tuition Fee', description: '', amount: 4000 }],
      fee_payments: [],
    },
  ];

  // Attendance includes duplicate row for S1 on 2026-11-02 (latest id=20 overrides id=19)
  const attendance = [
    { id: 19, studentid: 'S1', class_id: 1, date: '2026-11-02', status: 'Absent' },
    { id: 20, studentid: 'S1', class_id: 1, date: '2026-11-02', status: 'Present' },
    { id: 21, studentid: 'S2', class_id: 1, date: '2026-11-02', status: 'Absent' },
    { id: 22, studentid: 'S2', class_id: 1, date: '2026-11-03', status: 'Absent' },
  ];

  const tests = [
    {
      id: 1,
      class_id: 1,
      subject: 'Math',
      test_name: 'Unit 1',
      test_type: 'Monthly',
      date: '2026-11-10',
    },
    {
      id: 2,
      class_id: 1,
      subject: 'English',
      test_name: 'Unit 1',
      test_type: 'Monthly',
      date: '2026-11-12',
    },
    {
      id: 3,
      class_id: 2,
      subject: 'Science',
      test_name: 'Mid',
      test_type: 'Midterm-1',
      date: '2026-11-14',
    },
  ];

  const marks = [
    { test_id: 1, studentid: 'S1', total_marks: 100, obtained_marks: 90 },
    { test_id: 1, studentid: 'S2', total_marks: 100, obtained_marks: 30 },
    // Test 2 has 0 results entered (pending!)
    // Test 3 has 1 mark for S3
    { test_id: 3, studentid: 'S3', total_marks: 50, obtained_marks: 40 },
  ];

  const report = buildSuperAdminReport({
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    activeOnly: true,
    classes,
    students,
    invoices,
    payments,
    attendance,
    tests,
    marks,
    leaves: [{ student_id: 'S2', class_id: 1, leave_date: '2026-11-03', status: 'approved' }],
    shortLeaves: [{ student_id: 'S1', class_id: 1, leave_date: '2026-11-05' }],
    inquiries: [{ id: 1, date: '2026-11-08' }],
    complaints: [{ id: 'c1', status: 'Open', created_at: '2026-11-09T06:00:00Z' }],
    payrollRuns: [{ period: '2026-11-01' }],
  });

  // Overview
  assert.equal(report.overview.totalStudents, 3);
  assert.equal(report.overview.netCollected, 5000);
  assert.equal(report.overview.adjustmentTotal, 500);
  assert.equal(report.overview.totalPending, 3700); // 1000 current + 2500 prev + 200 late fine (NOT 3000 from older inv!)
  assert.equal(report.overview.defaulterCount, 1);

  // Defaulters breakdown
  assert.equal(report.defaulters.list[0].currentTuition, 1000);
  assert.equal(report.defaulters.list[0].prevTuition, 2500);
  assert.equal(report.defaulters.list[0].lateFine, 200);
  assert.equal(report.defaulters.list[0].paidInRange, 3000);

  // Fees reconciliation
  assert.equal(report.fees.lateFinesAddedInRange, 200);
  assert.equal(report.fees.byFeeType.length, 2);
  assert.equal(report.fees.byCashier.length, 2);

  // Attendance dedup & alerts
  assert.equal(report.attendance.totalPresent, 1);
  assert.equal(report.attendance.totalAbsent, 2);
  assert.equal(report.attendance.overallPct, 33.3);
  assert.equal(report.attendance.shortAttendanceCount, 1); // S2 is 0%
  assert.equal(report.attendance.leaveDays, 1);
  assert.equal(report.attendance.shortLeaves, 1);

  // Academics & test tracking
  assert.equal(report.academics.testsConducted, 3);
  assert.equal(report.academics.testsWithResults, 2);
  assert.equal(report.academics.testsPendingResults, 1);
  assert.equal(report.academics.resultsEntered, 3);
  assert.equal(report.academics.expectedEntries, 5); // Grade 5: 2 tests * 2 students = 4, Grade 6: 1*1 = 1
  assert.equal(report.academics.entryCoveragePct, 60);

  const g5Acad = report.academics.byClass.find(c => c.classId === '1');
  assert.equal(g5Acad.testsConducted, 2);
  assert.equal(g5Acad.testsWithResults, 1);
  assert.equal(g5Acad.resultsEntered, 2);
  assert.equal(g5Acad.avgPct, 60);
  assert.equal(g5Acad.passRatePct, 50);

  const s1Row = report.academics.studentsList.find(s => s.studentid === 'S1');
  assert.equal(s1Row.classRank, 1);
  assert.equal(s1Row.grade, 'A+');
  assert.equal(s1Row.testsEntered, 1);
  assert.equal(s1Row.classTestsConducted, 2);
  assert.equal(s1Row.attendancePct, 100);
  assert.equal(s1Row.pendingFee, 3700);

  // Operations
  assert.equal(report.operations.admissionsInRange, 1);
  assert.equal(report.operations.inquiriesInRange, 1);
  assert.equal(report.operations.openComplaints, 1);
  assert.equal(report.operations.payrollRunsInRange, 1);
});

test('buildSuperAdminReport handles empty inputs cleanly and supports class scoping', () => {
  const empty = buildSuperAdminReport({
    startDate: '2026-11-01',
    endDate: '2026-11-30',
  });
  assert.equal(empty.overview.totalStudents, 0);
  assert.equal(empty.overview.attendancePct, null);
  assert.equal(empty.overview.avgMarksPct, null);
  assert.equal(empty.defaulters.count, 0);
  assert.equal(empty.academics.testsConducted, 0);
  assert.equal(empty.checking.totalDuties, 0);
  assert.equal(empty.engagement.diary.totalEntries, 0);
});

test('buildSuperAdminReport aggregates checking/rechecking audit, subject academics, engagement, and holistic at-risk flags', () => {
  const report = buildSuperAdminReport({
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    classes: [{ id: 1, name: 'Five' }],
    students: [
      { studentid: 'S1', name: 'Amina', fathername: 'Tariq', class_id: 1, status: 'active' },
      { studentid: 'S2', name: 'Hamza', fathername: 'Usman', class_id: 1, status: 'active' },
    ],
    profiles: [
      { id: 'u1', name: 'Ms. Sana' },
      { id: 'u2', name: 'Mr. Bilal' },
    ],
    attendance: [
      { id: 1, studentid: 'S1', class_id: 1, date: '2026-12-02', status: 'Present' },
      { id: 2, studentid: 'S2', class_id: 1, date: '2026-12-02', status: 'Absent' },
    ],
    tests: [
      {
        id: 10,
        class_id: 1,
        subject: 'Math',
        test_name: 'Unit 1',
        test_type: 'Monthly',
        date: '2026-12-05',
      },
      {
        id: 11,
        class_id: 1,
        subject: 'Math',
        test_name: 'Mid',
        test_type: 'Midterm-1',
        date: '2026-12-12',
      },
    ],
    marks: [
      { test_id: 10, studentid: 'S1', total_marks: 100, obtained_marks: 92 },
      { test_id: 10, studentid: 'S2', total_marks: 100, obtained_marks: 38 },
      { test_id: 11, studentid: 'S1', total_marks: 100, obtained_marks: 88 },
    ],
    recheckingDuties: [
      {
        id: 'd1',
        duty_type: 'routine',
        class_id: 1,
        subject: 'Math',
        title: 'December Routine Checking',
        materials: ['notebook'],
        checker_id: 'u1',
        rechecker_id: 'u2',
        checking_deadline: '2026-12-10',
        rechecking_deadline: '2026-12-15',
        status: 'completed',
        checking_round: 1,
        completed_at: '2026-12-14T08:00:00Z',
        created_at: '2026-12-01T08:00:00Z',
      },
      {
        id: 'd2',
        duty_type: 'routine',
        class_id: 1,
        subject: 'English',
        title: 'English Checking',
        checker_id: 'u1',
        rechecker_id: 'u2',
        checking_deadline: '2026-12-05',
        rechecking_deadline: '2026-12-08',
        status: 'awaiting_recheck',
        checking_round: 1,
        created_at: '2026-12-02T08:00:00Z',
      },
    ],
    recheckingStudentEntries: [
      {
        duty_id: 'd1',
        review_round: 1,
        student_id: 'S1',
        entry_status: 'checked',
        is_checked: true,
        unchecked_count: 0,
        no_correction_count: 0,
        poor_checking_count: 0,
        wrong_answer_count: 0,
        worked_on: '2026-12-13',
      },
      {
        duty_id: 'd1',
        review_round: 1,
        student_id: 'S2',
        entry_status: 'checked',
        is_checked: true,
        unchecked_count: 1,
        no_correction_count: 2,
        poor_checking_count: 1,
        wrong_answer_count: 0,
        worked_on: '2026-12-13',
      },
    ],
    diaryEntries: [{ id: 1, date: '2026-12-02', class_id: 1, diary: 'Ch 4' }],
    dailyRounds: [
      {
        id: 'r1',
        class_id: 1,
        visit_date: '2026-12-03',
        subject: 'Math',
        teacher_id: 'u1',
        score: 4.2,
      },
    ],
    syllabusTracking: [
      {
        id: 'sy1',
        class_id: 1,
        teacher_id: 'u1',
        week_or_fortnight: 12,
        subject: 'Math',
        avg_score: 80,
        created_at: '2026-12-04T06:00:00Z',
      },
    ],
    ptmMeetings: [{ id: 5, title: 'Term PTM', class_id: 1, starts_at: '2026-12-10T06:00:00Z' }],
    ptmParticipants: [
      { meeting_id: 5, student_id: 'S1', attendance: 'present' },
      { meeting_id: 5, student_id: 'S2', attendance: 'pending' },
    ],
    schoolActivities: [
      { id: 1, title: 'Science Fair', start_date: '2026-12-15', end_date: '2026-12-15' },
    ],
  });

  // Checking & rechecking metrics
  assert.equal(report.checking.totalDuties, 2);
  assert.equal(report.checking.completed, 1);
  assert.equal(report.checking.awaitingRecheck, 1);
  assert.equal(report.checking.studentsChecked, 2);
  assert.equal(report.checking.cleanCount, 1);
  assert.equal(report.checking.cleanRatePct, 50);
  assert.equal(report.checking.totalIssues, 4);
  assert.equal(
    report.checking.byStaff.find(s => s.name === 'Ms. Sana' && s.role === 'Checker').totalIssues,
    4
  );

  // Subject & test-type academics
  assert.equal(report.academics.bySubject[0].subject, 'Math');
  assert.equal(report.academics.bySubject[0].checkingIssues, 4);
  assert.equal(report.academics.byTestType.length, 2);
  assert.equal(report.academics.topPerformers[0].studentid, 'S1');

  // Holistic at-risk flags for S2 (<50% avg, <75% att, >=3 checking issues)
  const s2Risk = report.academics.atRiskStudents.find(s => s.studentid === 'S2');
  assert.ok(s2Risk);
  assert.equal(s2Risk.riskFlags.length, 3);
  assert.equal(s2Risk.checkingIssuesCount, 4);

  // Engagement metrics
  assert.equal(report.engagement.diary.coveragePct, 100);
  assert.equal(report.engagement.dailyRounds.avgScore, 4.2);
  assert.equal(report.engagement.dailyRounds.byClass.length, 1);
  assert.equal(report.engagement.dailyRounds.byClass[0].visits, 1);
  assert.equal(report.engagement.dailyRounds.byClass[0].totalScore, 4.2);
  assert.equal(report.engagement.dailyRounds.list, undefined);
  assert.equal(report.engagement.syllabus.count, 1);
  assert.equal(report.engagement.ptm.attendancePct, 50);
  assert.equal(report.engagement.activities.count, 1);
});
