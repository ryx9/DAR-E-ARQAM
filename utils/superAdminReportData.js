import { supabase } from './supabaseClient';
import { pktRangeBounds } from './superAdminReport.mjs';

const PAGE_SIZE = 1000;

async function fetchAllPages(buildQuery) {
  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildQuery().range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

async function fetchOptionalPages(label, buildQuery) {
  try {
    return await fetchAllPages(buildQuery);
  } catch (err) {
    console.warn(`${label} unavailable for executive report:`, err?.message || err);
    return [];
  }
}

async function fetchByChunks(ids, chunkSize, buildQuery) {
  const rows = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    const part = await fetchAllPages(() => buildQuery(chunk));
    rows.push(...part);
  }
  return rows;
}

async function fetchOptionalByChunks(label, ids, chunkSize, buildQuery) {
  try {
    return await fetchByChunks(ids, chunkSize, buildQuery);
  } catch (err) {
    console.warn(`${label} unavailable for executive report:`, err?.message || err);
    return [];
  }
}

export async function fetchSuperAdminReportData({ startDate, endDate, onProgress }) {
  const { startIso, endIso } = pktRangeBounds(startDate, endDate);
  const reportProgress = msg => {
    if (typeof onProgress === 'function') onProgress(msg);
  };

  reportProgress('Loading classes, students, fees, attendance & tests…');

  const [
    classesRes,
    students,
    attendance,
    tests,
    invoices,
    payments,
    leaves,
    shortLeaves,
    inquiries,
    complaints,
    payrollRes,
    profiles,
    recheckingDuties,
    recheckingLogs,
    recheckingReviews,
    dailyRounds,
    diaryEntries,
    syllabusTracking,
    ptmMeetings,
    schoolActivities,
  ] = await Promise.all([
    supabase.from('classes').select('id, name, description').order('id'),
    fetchAllPages(() =>
      supabase
        .from('students')
        .select(
          'studentid, name, fathername, class_id, mobilenumber, gender, joining_date, monthly_fee, status'
        )
        .order('studentid')
    ),
    fetchAllPages(() =>
      supabase
        .from('attendance')
        .select('id, studentid, class_id, date, status')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('id')
    ),
    fetchAllPages(() =>
      supabase
        .from('tests')
        .select('id, class_id, class_name, subject, test_name, test_type, date')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: false })
        .order('id', { ascending: false })
    ),
    fetchAllPages(() =>
      supabase
        .from('fee_invoices')
        .select(
          `
          id, student_id, invoice_date, due_date, total_amount, status,
          fee_invoice_details ( id, fee_type, description, amount ),
          fee_payments ( invoice_detail_id, amount, paid_at )
        `
        )
        .gte('invoice_date', startDate)
        .lte('invoice_date', endDate)
        .order('id')
    ),
    fetchAllPages(() =>
      supabase
        .from('fee_payments')
        .select(
          `
          id, invoice_id, invoice_detail_id, amount, paid_at, payment_method, notes, cashier_profile_id,
          fee_invoice_details ( fee_type ),
          cashier:profiles!fee_payments_cashier_profile_id_fkey ( name, email ),
          fee_invoices ( student_id, students ( studentid, class_id, status ) )
        `
        )
        .lte('paid_at', endIso)
        .order('id')
    ),
    fetchAllPages(() =>
      supabase
        .from('student_leaves')
        .select('application_id, student_id, class_id, leave_date, reason, status')
        .gte('leave_date', startDate)
        .lte('leave_date', endDate)
        .eq('status', 'approved')
        .order('leave_date')
    ),
    fetchAllPages(() =>
      supabase
        .from('student_short_leaves')
        .select('id, student_id, class_id, leave_date, left_at, reason')
        .gte('leave_date', startDate)
        .lte('leave_date', endDate)
        .order('leave_date')
    ),
    fetchAllPages(() =>
      supabase
        .from('inquiries')
        .select('id, date, created_at, status')
        .or(
          `and(date.gte.${startDate},date.lte.${endDate}),and(created_at.gte.${startIso},created_at.lte.${endIso})`
        )
        .order('id')
    ),
    fetchAllPages(() =>
      supabase
        .from('complaints')
        .select('id, status, created_at')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('id')
    ),
    supabase.from('payroll_runs').select('id, period').order('period', { ascending: false }),
    fetchOptionalPages('Profiles', () =>
      supabase.from('profiles').select('id, name, email, role, is_active').order('name')
    ),
    fetchOptionalPages('Rechecking duties', () =>
      supabase
        .from('rechecking_duties')
        .select(
          'id, duty_type, class_id, subject, title, materials, checker_id, rechecker_id, checking_deadline, rechecking_deadline, status, checking_round, total_items, checking_completed_on, returned_at, completed_at, created_at'
        )
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
    ),
    fetchOptionalPages('Rechecking progress logs', () =>
      supabase
        .from('rechecking_progress_logs')
        .select(
          'id, duty_id, review_round, actor_id, worked_on, entry_type, unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count, students_checked_count, students_not_present_count, items_checked, syllabus_week, notes, created_at'
        )
        .order('worked_on', { ascending: false })
    ),
    fetchOptionalPages('Rechecking reviews', () =>
      supabase
        .from('rechecking_reviews')
        .select(
          'id, duty_id, review_round, reviewer_id, reviewed_on, outcome, syllabus_week, unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count, students_checked_count, students_not_present_count, notes_to_teacher, created_at'
        )
        .order('reviewed_on', { ascending: false })
    ),
    fetchOptionalPages('Daily rounds', () =>
      supabase
        .from('daily_rounds')
        .select(
          'id, class_id, class_name, visit_date, lecture, subject, teacher_id, teacher_name, score, notes, actionables, follow_up, attendance_average, diary_count'
        )
        .gte('visit_date', startDate)
        .lte('visit_date', endDate)
        .order('visit_date', { ascending: false })
    ),
    fetchOptionalPages('Daily diary', () =>
      supabase
        .from('diary')
        .select('id, date, class_id, diary')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: false })
    ),
    fetchOptionalPages('Syllabus tracking', () =>
      supabase
        .from('syllabus_tracking')
        .select(
          'id, class_id, teacher_id, week_or_fortnight, subject, description, avg_score, created_at'
        )
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: false })
    ),
    fetchOptionalPages('PTM meetings', () =>
      supabase
        .from('ptm_meetings')
        .select('id, title, starts_at, location, class_id, created_at')
        .gte('starts_at', startIso)
        .lte('starts_at', endIso)
        .order('starts_at', { ascending: false })
    ),
    fetchOptionalPages('School activities', () =>
      supabase
        .from('school_activities')
        .select('id, title, description, start_date, end_date, venue, responsible_name, status')
        .lte('start_date', endDate)
        .gte('end_date', startDate)
        .order('start_date', { ascending: false })
    ),
  ]);

  if (classesRes.error) throw classesRes.error;
  if (payrollRes.error) {
    console.warn('Payroll runs unavailable for executive report:', payrollRes.error.message);
  }

  reportProgress('Loading test marks, checking entries & PTM attendance…');

  const [marks, recheckingStudentEntries, ptmParticipants] = await Promise.all([
    tests.length > 0
      ? fetchByChunks(
          tests.map(t => t.id),
          100,
          chunk =>
            supabase
              .from('marks')
              .select('id, test_id, studentid, total_marks, obtained_marks, remarks')
              .in('test_id', chunk)
              .order('id')
        )
      : Promise.resolve([]),
    recheckingDuties.length > 0
      ? fetchOptionalByChunks(
          'Rechecking student entries',
          recheckingDuties.map(d => d.id),
          80,
          chunk =>
            supabase
              .from('rechecking_student_entries')
              .select(
                'id, duty_id, review_round, student_id, student_name, entry_status, is_checked, unchecked_count, no_correction_count, poor_checking_count, wrong_answer_count, remarks, worked_on'
              )
              .in('duty_id', chunk)
              .order('worked_on', { ascending: false })
        )
      : Promise.resolve([]),
    ptmMeetings.length > 0
      ? fetchOptionalByChunks(
          'PTM participants',
          ptmMeetings.map(m => m.id),
          100,
          chunk =>
            supabase
              .from('ptm_participants')
              .select('id, meeting_id, student_id, attendance')
              .in('meeting_id', chunk)
        )
      : Promise.resolve([]),
  ]);

  return {
    classes: classesRes.data || [],
    students,
    attendance,
    tests,
    marks,
    invoices,
    payments,
    leaves,
    shortLeaves,
    inquiries,
    complaints,
    payrollRuns: payrollRes.data || [],
    profiles,
    recheckingDuties,
    recheckingLogs,
    recheckingReviews,
    recheckingStudentEntries,
    dailyRounds,
    diaryEntries,
    syllabusTracking,
    ptmMeetings,
    ptmParticipants,
    schoolActivities,
  };
}
