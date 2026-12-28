import { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import AssessmentNav from '../../components/AssessmentNav';
import { supabase } from '../../utils/supabaseClient';
import { parentMessage, messageDate, rupees } from '../../utils/parentMessages';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Copy,
  FileDown,
  Loader2,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { downloadDatesheetsPDF } from '../../utils/datesheetPDF';
import { summarizeDatesheetAttendance } from '../../utils/datesheetAttendance.mjs';
import { getClassAccess } from '../../utils/classAccess';
import { queueClassTeacherAlerts } from '../../utils/staffNotifications';
import {
  createScheduleTrack,
  emptyPaperRow,
  findScheduleClassConflicts,
  getAllSelectedClassIds,
  getAvailableSubjectsForClasses,
  getClassScheduleMap,
  getExamDateRange,
  getScheduleCounts,
  getScheduleForClass,
  getValidRows,
  reconstructSchedulesFromBatch,
  validateSchedules,
} from '../../utils/datesheetSchedules.mjs';

import { loadClassSubjects } from '../../utils/subjects';
const today = () => new Date().toISOString().slice(0, 10);

async function loadAttendanceRecords(classIds, startDate, endDate) {
  const pageSize = 1000;
  const records = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('attendance')
      .select('studentid,class_id,date,status')
      .in('class_id', classIds)
      .gte('date', startDate)
      .lte('date', endDate)
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    records.push(...(data || []));
    if (!data || data.length < pageSize) break;
    offset += pageSize;
  }

  return records;
}

export default function DatesheetBuilder() {
  const [classSubjects, setClassSubjects] = useState({});
  const [classes, setClasses] = useState([]),
    [schedules, setSchedules] = useState(() => [createScheduleTrack({ label: 'Schedule 1' })]),
    [activeTrackKey, setActiveTrackKey] = useState('');
  const [title, setTitle] = useState('Terminal Examination'),
    [testType, setTestType] = useState('Terminal-1');
  const [invoiceStart, setInvoiceStart] = useState(
      new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10)
    ),
    [invoiceEnd, setInvoiceEnd] = useState(today());
  const [attendanceStart, setAttendanceStart] = useState(invoiceStart),
    [attendanceEnd, setAttendanceEnd] = useState(invoiceEnd),
    [ptmStart, setPtmStart] = useState(''),
    [ptmEnd, setPtmEnd] = useState('');
  const [students, setStudents] = useState([]),
    [batches, setBatches] = useState([]),
    [editingId, setEditingId] = useState(null),
    [loadedTestIds, setLoadedTestIds] = useState([]),
    [messageMode, setMessageMode] = useState('all'),
    [recipientIds, setRecipientIds] = useState([]),
    [showMessageSetup, setShowMessageSetup] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(''),
    [notice, setNotice] = useState('');
  const card =
    'rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 backdrop-blur-xl shadow-sm dark:shadow-xl';
  const input =
    'w-full bg-gray-50 dark:bg-white/10 border-gray-200 dark:border-white/10 text-gray-900 dark:text-slate-100 rounded-md';
  const label =
    'text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 block';
  useEffect(() => {
    (async () => {
      const access = await getClassAccess();
      setClassSubjects(await loadClassSubjects());
      let query = supabase.from('classes').select('id,name').order('id');
      if (access.role === 'teacher') query = query.in('id', access.classIds || []);
      const { data } = await query;
      setClasses(data || []);
      // Choosing classes is deliberate: a new datesheet must never silently include everyone.
      const initialTrack = createScheduleTrack({ label: 'Schedule 1' });
      setSchedules([initialTrack]);
      setActiveTrackKey(initialTrack.key);
      await loadBatches(data || []);
      setLoading(false);
    })().catch(error => {
      setNotice(error.message || 'Unable to load your classes.');
      setLoading(false);
    });
  }, []);
  async function loadBatches(allowedClasses = classes) {
    const { data, error } = await supabase
      .from('datesheet_batches')
      .select(
        'id,title,exam_start_date,exam_end_date,is_active,datesheet_batch_schedules(id,label,sort_order),datesheet_batch_classes(class_id,schedule_id,classes(name))'
      )
      .order('created_at', { ascending: false });
    if (error) throw error;
    const allowed = new Set(allowedClasses.map(c => String(c.id)));
    setBatches(
      (data || []).filter(
        b =>
          b.datesheet_batch_classes.length &&
          b.datesheet_batch_classes.every(c => allowed.has(String(c.class_id)))
      )
    );
  }
  const classNamesById = Object.fromEntries(classes.map(item => [String(item.id), item.name]));
  const selected = getAllSelectedClassIds(schedules);
  const selectedKey = selected.map(String).sort().join(',');
  const scheduleCounts = getScheduleCounts(schedules);
  const scheduleComplete = scheduleCounts.complete;
  const examRange = getExamDateRange(schedules);
  const classConflicts = findScheduleClassConflicts(schedules);
  const scheduleError = validateSchedules(schedules, classSubjects, classNamesById);
  const activeTrack = schedules.find(track => track.key === activeTrackKey) || schedules[0] || null;
  const activeTrackIndex = activeTrack
    ? schedules.findIndex(track => track.key === activeTrack.key)
    : -1;
  const unassignedClasses = classes.filter(
    item => !selected.some(id => String(id) === String(item.id))
  );
  const draftReady = Boolean(
    title.trim() &&
      selected.length &&
      scheduleComplete &&
      !scheduleError &&
      invoiceStart &&
      invoiceEnd >= invoiceStart &&
      attendanceStart &&
      attendanceEnd >= attendanceStart &&
      (!ptmStart || !ptmEnd || ptmEnd >= ptmStart)
  );
  const updateTrack = (trackKey, updater) =>
    setSchedules(previous =>
      previous.map(track => (track.key === trackKey ? updater(track) : track))
    );
  const updateTrackLabel = (trackKey, value) =>
    updateTrack(trackKey, track => ({ ...track, label: value }));
  const toggleTrackClass = (trackKey, classId) =>
    updateTrack(trackKey, track => ({
      ...track,
      classIds: track.classIds.some(id => String(id) === String(classId))
        ? track.classIds.filter(id => String(id) !== String(classId))
        : [...track.classIds, classId],
    }));
  const updateTrackRow = (trackKey, rowIndex, key, value) =>
    updateTrack(trackKey, track => ({
      ...track,
      rows: track.rows.map((row, i) => (i === rowIndex ? { ...row, [key]: value } : row)),
    }));
  const addTrackRow = trackKey =>
    updateTrack(trackKey, track => ({ ...track, rows: [...track.rows, emptyPaperRow()] }));
  const removeTrackRow = (trackKey, rowIndex) =>
    updateTrack(trackKey, track => ({
      ...track,
      rows: track.rows.filter((_, i) => i !== rowIndex),
    }));
  const addScheduleTrack = () => {
    const nextTrack = createScheduleTrack({ label: `Schedule ${schedules.length + 1}` });
    setSchedules(previous => [...previous, nextTrack]);
    setActiveTrackKey(nextTrack.key);
  };
  const duplicateScheduleTrack = track => {
    const nextTrack = createScheduleTrack({
      label: `${track.label || 'Schedule'} (copy)`,
      classIds: [],
      rows: track.rows.map(row => ({
        subject: row.subject,
        test_name: row.test_name,
        date: row.date,
        ids: {},
      })),
    });
    setSchedules(previous => [...previous, nextTrack]);
    setActiveTrackKey(nextTrack.key);
  };
  const removeScheduleTrack = async trackKey => {
    const target = schedules.find(track => track.key === trackKey);
    if (!target) return;
    if (schedules.length <= 1) {
      setNotice('An examination period must keep at least one schedule.');
      return;
    }
    if (editingId && target.id) {
      const ok = window.confirm(
        `Delete schedule "${target.label || 'Schedule'}"?\n\nAny tests in this schedule with NO marks entered will be permanently deleted. Tests that already have marks will be kept safely as standalone tests.`
      );
      if (!ok) return;
      setBusy(`delete-schedule-${target.id}`);
      try {
        const { data: result, error } = await supabase.rpc('delete_unmarked_datesheet_schedule', {
          p_batch_id: editingId,
          p_schedule_id: target.id,
        });
        if (error) throw error;
        await loadBatches();
        await loadBatch({ id: editingId });
        const deletedCount = Number(result?.deleted_tests || 0);
        const preservedCount = Number(result?.preserved_tests || 0);
        setNotice(
          `Schedule "${target.label}" deleted. ${deletedCount} unmarked test${deletedCount === 1 ? '' : 's'} removed${
            preservedCount
              ? `; ${preservedCount} test${preservedCount === 1 ? '' : 's'} with existing marks preserved.`
              : '.'
          }`
        );
      } catch (error) {
        setNotice(error.message || 'Unable to delete schedule.');
      } finally {
        setBusy('');
      }
      return;
    }
    setSchedules(previous => {
      const next = previous.filter(track => track.key !== trackKey);
      if (trackKey === activeTrack?.key && next.length) {
        setActiveTrackKey(next[0].key);
      }
      return next;
    });
  };
  const assignRemainingToTrack = trackKey => {
    const taken = new Set(
      schedules.filter(track => track.key !== trackKey).flatMap(track => track.classIds.map(String))
    );
    const available = classes.map(item => item.id).filter(id => !taken.has(String(id)));
    updateTrack(trackKey, track => ({
      ...track,
      classIds: track.classIds.length === available.length ? [] : available,
    }));
  };
  const resetDraft = () => {
    const initialTrack = createScheduleTrack({ label: 'Schedule 1' });
    setEditingId(null);
    setLoadedTestIds([]);
    setSchedules([initialTrack]);
    setActiveTrackKey(initialTrack.key);
    setTitle('Terminal Examination');
    setTestType('Terminal-1');
    setAttendanceStart(invoiceStart);
    setAttendanceEnd(invoiceEnd);
    setPtmStart('');
    setPtmEnd('');
    setStudents([]);
    setShowMessageSetup(false);
    setNotice('New examination period ready. Add one or more class schedules below.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  useEffect(() => {
    setStudents([]);
    setShowMessageSetup(false);
    setRecipientIds([]);
  }, [selectedKey, invoiceStart, invoiceEnd, attendanceStart, attendanceEnd]);
  async function loadStudents() {
    if (
      !selected.length ||
      !invoiceStart ||
      !invoiceEnd ||
      !attendanceStart ||
      !attendanceEnd ||
      invoiceEnd < invoiceStart ||
      attendanceEnd < attendanceStart
    )
      return setNotice('Select classes and valid invoice and attendance periods first.');
    setBusy('preview');
    try {
      const { data: studentRows, error } = await supabase
        .from('active_students')
        .select('studentid,name,fathername,mobilenumber,class_id,classes(name)')
        .in('class_id', selected)
        .order('name');
      if (error) throw error;
      const ids = (studentRows || []).map(item => item.studentid);
      const { data: invoices, error: invoiceError } = ids.length
        ? await supabase
            .from('fee_invoices')
            .select(
              'id,student_id,total_amount,status,fee_invoice_details(fee_type,amount),fee_payments(amount)'
            )
            .in('student_id', ids)
            .gte('invoice_date', invoiceStart)
            .lte('invoice_date', invoiceEnd)
            .neq('status', 'expired')
        : { data: [] };
      if (invoiceError) throw invoiceError;
      const attendanceRecords = ids.length
        ? await loadAttendanceRecords(selected, attendanceStart, attendanceEnd)
        : [];
      const summaries = new Map();
      (invoices || []).forEach(invoice => {
        const key = String(invoice.student_id);
        const entry = summaries.get(key) || {
          totalAmount: 0,
          paidAmount: 0,
          balance: 0,
          itemsMap: new Map(),
        };
        const invTotal = Number(invoice.total_amount || 0);
        const invPaid = (invoice.fee_payments || []).reduce(
          (sum, payment) => sum + Number(payment.amount || 0),
          0
        );
        entry.totalAmount += invTotal;
        entry.paidAmount += invPaid;
        entry.balance += Math.max(0, invTotal - invPaid);
        for (const detail of invoice.fee_invoice_details || []) {
          const label = detail.fee_type || 'Fee';
          entry.itemsMap.set(label, (entry.itemsMap.get(label) || 0) + Number(detail.amount || 0));
        }
        summaries.set(key, entry);
      });
      const attendanceByStudent = summarizeDatesheetAttendance(
        attendanceRecords,
        studentRows || []
      );
      setStudents(
        (studentRows || []).map(student => {
          const entry = summaries.get(String(student.studentid));
          const items = entry
            ? [...entry.itemsMap.entries()].map(([fee_type, amount]) => ({ fee_type, amount }))
            : [];
          return {
            ...student,
            className: student.classes?.name || '',
            balance: entry ? entry.balance : 0,
            feeBreakdown: {
              items,
              totalAmount: entry ? entry.totalAmount : 0,
              paidAmount: entry ? entry.paidAmount : 0,
              balance: entry ? entry.balance : 0,
            },
            attendance: attendanceByStudent.get(String(student.studentid)),
          };
        })
      );
      setRecipientIds((studentRows || []).map(student => student.studentid));
      setNotice(`${studentRows?.length || 0} students loaded with balances and attendance stats.`);
    } catch (error) {
      setNotice(error.message || 'Could not load student balances and attendance.');
    } finally {
      setBusy('');
    }
  }
  async function createTests() {
    if (!selected.length || !scheduleCounts.validPapers)
      return setNotice('Add at least one dated subject and select classes in a schedule.');
    setBusy('tests');
    try {
      const validationMessage = validateSchedules(schedules, classSubjects, classNamesById);
      if (validationMessage) throw new Error(validationMessage);
      if (
        !title.trim() ||
        !invoiceStart ||
        invoiceEnd < invoiceStart ||
        !attendanceStart ||
        attendanceEnd < attendanceStart ||
        (ptmStart && ptmEnd && ptmEnd < ptmStart)
      )
        throw new Error(
          'Complete the exam period title and check invoice, attendance and PTM dates.'
        );

      const range = getExamDateRange(schedules);
      const batchData = {
        title: title.trim(),
        exam_start_date: range.start,
        exam_end_date: range.end,
        invoice_start_date: invoiceStart,
        invoice_end_date: invoiceEnd,
        attendance_start_date: attendanceStart,
        attendance_end_date: attendanceEnd,
        ptm_start_date: ptmStart || null,
        ptm_end_date: ptmEnd || null,
      };

      let batchId = editingId;
      if (editingId) {
        const { error: updateError } = await supabase
          .from('datesheet_batches')
          .update(batchData)
          .eq('id', editingId);
        if (updateError) throw updateError;
        const [{ error: oldClassesError }, { error: oldTestsError }, { error: oldSchedulesError }] =
          await Promise.all([
            supabase.from('datesheet_batch_classes').delete().eq('batch_id', editingId),
            supabase.from('datesheet_batch_tests').delete().eq('batch_id', editingId),
            supabase.from('datesheet_batch_schedules').delete().eq('batch_id', editingId),
          ]);
        if (oldClassesError || oldTestsError || oldSchedulesError)
          throw oldClassesError || oldTestsError || oldSchedulesError;
      } else {
        const { data: auth } = await supabase.auth.getUser();
        const { data: batch, error: batchError } = await supabase
          .from('datesheet_batches')
          .insert({ ...batchData, created_by: auth.user?.id || null })
          .select('id')
          .single();
        if (batchError) throw batchError;
        batchId = batch.id;
      }

      const scheduleRowsToInsert = schedules.map((track, sort_order) => ({
        batch_id: batchId,
        label: track.label.trim(),
        sort_order,
      }));
      const { data: insertedSchedules, error: insertSchedulesError } = await supabase
        .from('datesheet_batch_schedules')
        .insert(scheduleRowsToInsert)
        .select('id,sort_order')
        .order('sort_order');
      if (insertSchedulesError) throw insertSchedulesError;

      const classLinks = [];
      const testLinks = [];
      let totalTests = 0;

      for (let i = 0; i < schedules.length; i += 1) {
        const track = schedules[i];
        const savedSchedule = insertedSchedules.find(item => item.sort_order === i);
        const scheduleId = savedSchedule?.id || null;
        const valid = getValidRows(track.rows);
        const payload = track.classIds.flatMap(classId => {
          const className = classes.find(item => String(item.id) === String(classId))?.name || '';
          return valid.map(row => ({
            ...(editingId && row.ids?.[classId] ? { id: row.ids[classId] } : {}),
            subject: row.subject,
            date: row.date,
            test_name: row.test_name || `${title.trim()} – ${row.subject}`,
            test_type: testType,
            class_id: classId,
            class_name: className,
          }));
        });
        totalTests += payload.length;

        const updates = payload.filter(item => item.id);
        for (const { id, ...paper } of updates) {
          const { error } = await supabase
            .from('tests')
            .update(paper)
            .eq('id', id)
            .select('id')
            .single();
          if (error) throw error;
          testLinks.push({ batch_id: batchId, test_id: id, schedule_id: scheduleId });
        }
        const additions = payload.filter(item => !item.id);
        if (additions.length) {
          const { data: created, error } = await supabase
            .from('tests')
            .insert(additions)
            .select('id');
          if (error) throw error;
          for (const test of created || []) {
            testLinks.push({ batch_id: batchId, test_id: test.id, schedule_id: scheduleId });
          }
        }
        for (const classId of track.classIds) {
          classLinks.push({ batch_id: batchId, class_id: classId, schedule_id: scheduleId });
        }
      }

      const [{ error: classesError }, { error: testsError }] = await Promise.all([
        supabase.from('datesheet_batch_classes').insert(classLinks),
        supabase.from('datesheet_batch_tests').insert(testLinks),
      ]);
      if (classesError || testsError) throw classesError || testsError;

      let cleanupSummary = { deleted_tests: 0, preserved_tests: 0 };
      if (editingId && loadedTestIds.length) {
        const keptTestIds = new Set(testLinks.map(link => Number(link.test_id)));
        const removedTestIds = loadedTestIds
          .map(Number)
          .filter(id => Number.isFinite(id) && !keptTestIds.has(id));
        if (removedTestIds.length) {
          const { data: cleanupData, error: cleanupError } = await supabase.rpc(
            'cleanup_unmarked_tests',
            { p_test_ids: removedTestIds }
          );
          if (!cleanupError && cleanupData) {
            cleanupSummary = cleanupData;
          }
        }
      }

      let alerts = 0;
      let alertFailed = false;
      if (!editingId) {
        const classNames = classes
          .filter(item => selected.map(String).includes(String(item.id)))
          .map(item => item.name)
          .join(', ');
        try {
          alerts = await queueClassTeacherAlerts(
            selected,
            teacher =>
              `*New Datesheet Created*\n\nDear ${teacher.name || 'Teacher'}, a datesheet has been created for your assigned class(es).\n\n*${title.trim()}*\nSchedules: ${schedules.length}\nClasses: ${classNames || 'Assigned classes'}\nExams: ${range.start} to ${range.end}\n\nPlease sign in to review the schedule.`
          );
        } catch (error) {
          console.error('Unable to queue datesheet alerts:', error);
          alertFailed = true;
        }
      }
      await loadBatches();
      await loadBatch({ id: batchId });
      const deletedRemoved = Number(cleanupSummary.deleted_tests || 0);
      const preservedRemoved = Number(cleanupSummary.preserved_tests || 0);
      const cleanupNote =
        deletedRemoved || preservedRemoved
          ? ` ${deletedRemoved} removed unmarked test${deletedRemoved === 1 ? '' : 's'} deleted${
              preservedRemoved
                ? `, ${preservedRemoved} test${preservedRemoved === 1 ? '' : 's'} with marks preserved.`
                : '.'
            }`
          : '';
      setNotice(
        editingId
          ? `Examination period updated across ${schedules.length} schedule${schedules.length === 1 ? '' : 's'}. Existing papers retain their marks.${cleanupNote}`
          : `${totalTests} tests created across ${schedules.length} schedule${schedules.length === 1 ? '' : 's'} and saved as inactive. ${alertFailed ? 'Teacher alerts could not be queued.' : `${alerts} teacher alert${alerts === 1 ? '' : 's'} queued.`} Activate it below when ready for parents.`
      );
    } catch (error) {
      setNotice(error.message || 'Unable to create tests.');
    } finally {
      setBusy('');
    }
  }
  async function loadBatch(batch, reuse = false) {
    setBusy(`load-${batch.id}`);
    try {
      const { data, error } = await supabase
        .from('datesheet_batches')
        .select(
          'id,title,exam_start_date,exam_end_date,invoice_start_date,invoice_end_date,attendance_start_date,attendance_end_date,ptm_start_date,ptm_end_date,datesheet_batch_schedules(id,label,sort_order),datesheet_batch_classes(class_id,schedule_id),datesheet_batch_tests(schedule_id,tests(id,class_id,subject,test_name,date,test_type))'
        )
        .eq('id', batch.id)
        .single();
      if (error) throw error;
      const reconstructed = reconstructSchedulesFromBatch(data, reuse);
      setTitle(reuse ? `${data.title} (copy)` : data.title);
      setInvoiceStart(data.invoice_start_date);
      setInvoiceEnd(data.invoice_end_date);
      setAttendanceStart(
        data.attendance_start_date || data.exam_start_date || data.invoice_start_date
      );
      setAttendanceEnd(data.attendance_end_date || data.exam_end_date || data.invoice_end_date);
      setPtmStart(data.ptm_start_date || '');
      setPtmEnd(data.ptm_end_date || '');
      setSchedules(reconstructed.schedules);
      setActiveTrackKey(reconstructed.schedules[0]?.key || '');
      setTestType(reconstructed.testType || 'Terminal-1');
      setEditingId(reuse ? null : data.id);
      setLoadedTestIds(
        reuse
          ? []
          : (data.datesheet_batch_tests || [])
              .map(row => Number(row.tests?.id))
              .filter(id => Number.isFinite(id) && id > 0)
      );
      setNotice(
        reuse
          ? 'Examination period loaded as a new inactive copy. Adjust any class schedule and save when ready.'
          : 'Examination period loaded for update. Existing papers keep their marks; deleting a schedule or removing a paper deletes its tests only if no marks are entered.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setNotice(error.message || 'Unable to load datesheet.');
    } finally {
      setBusy('');
    }
  }
  async function toggleBatch(batch) {
    setBusy(`batch-${batch.id}`);
    try {
      const { error } = await supabase
        .from('datesheet_batches')
        .update({ is_active: !batch.is_active })
        .eq('id', batch.id);
      if (error) throw error;
      await loadBatches();
      setNotice(
        `${batch.title} is now ${batch.is_active ? 'hidden from parents' : 'active for parents'}.`
      );
    } catch (error) {
      setNotice(error.message || 'Unable to update datesheet visibility.');
    } finally {
      setBusy('');
    }
  }
  async function pdf() {
    if (!students.length) return setNotice('Load students, balances, and attendance first.');
    setBusy('pdf');
    try {
      const scheduleByClass = getClassScheduleMap(schedules);
      await downloadDatesheetsPDF({
        title,
        schedule: [],
        scheduleByClass,
        students,
        invoiceStart,
        invoiceEnd,
      });
    } catch (error) {
      setNotice(error.message || 'Could not generate PDF.');
    } finally {
      setBusy('');
    }
  }
  function chooseRecipients(mode) {
    setMessageMode(mode);
    if (mode === 'all') setRecipientIds(students.map(student => student.studentid));
    if (mode === 'clear')
      setRecipientIds(
        students.filter(student => Number(student.balance) <= 0).map(student => student.studentid)
      );
    if (mode === 'pending')
      setRecipientIds(
        students.filter(student => Number(student.balance) > 0).map(student => student.studentid)
      );
  }
  function toggleRecipient(id) {
    setRecipientIds(previous =>
      previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]
    );
  }
  async function messageParents() {
    const recipients = students.filter(student => recipientIds.includes(student.studentid));
    if (!recipients.length) return setNotice('Choose at least one recipient first.');
    setBusy('messages');
    try {
      if (!scheduleComplete || scheduleError)
        throw new Error(scheduleError || 'Complete every exam schedule before preparing notices.');
      const payload = recipients
        .filter(student => student.mobilenumber)
        .map(student => {
          const studentSchedule = getScheduleForClass(schedules, student.class_id);
          const scheduleText = studentSchedule
            .map(row => `${row.subject} — ${messageDate(row.date)}`)
            .join('\n');
          return {
            student_id: student.studentid,
            class_id: student.class_id,
            number: student.mobilenumber,
            sent: false,
            text: parentMessage(
              'Examination datesheet',
              [
                `Student: ${student.name} · ${student.className}`,
                `Examination: ${title}`,
                '',
                '*Exam schedule*',
                scheduleText || 'Schedule will be shared by the school office.',
                `Outstanding fees for the selected period: ${rupees(student.balance)}`,
              ],
              'Please arrive on time with the required stationery. For exam or fee queries, contact the school office.'
            ),
          };
        });
      if (!payload.length) throw new Error('None of the selected students has a mobile number.');
      const { error } = await supabase.from('messages').insert(payload);
      if (error) throw error;
      setNotice(
        `${payload.length} professional datesheet notice${payload.length === 1 ? '' : 's'} queued.${recipients.length - payload.length ? ` ${recipients.length - payload.length} skipped because no mobile number is recorded.` : ''}`
      );
      setShowMessageSetup(false);
    } catch (error) {
      setNotice(error.message || 'Unable to queue messages.');
    } finally {
      setBusy('');
    }
  }
  return (
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-gray-200 dark:from-[#0b1220] dark:to-[#05070c] text-gray-900 dark:text-slate-100">
      <Navbar />
      <main className="container mx-auto max-w-6xl p-4 md:p-8 space-y-6">
        <AssessmentNav />
        <div className="flex justify-end">
          <Link
            href="/rechecking"
            className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50 dark:border-indigo-800 dark:bg-slate-950 dark:text-indigo-300"
          >
            Open rechecking control centre
          </Link>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-indigo-200/70 bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-700 p-6 text-white shadow-xl shadow-indigo-500/20 md:p-8">
          <div className="relative max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-indigo-200">
              Examination workspace
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">
              Datesheet builder
            </h1>
            <p className="mt-3 text-sm leading-6 text-indigo-100">
              Create one examination period with multiple class-specific datesheets so rechecking
              duties, reports, parent PDFs, and notices stay grouped together.
            </p>
          </div>
          <div className="pointer-events-none absolute -right-10 -top-14 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
          <div className="relative mt-5 flex flex-wrap items-center gap-2">
            {editingId ? (
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold">
                <CalendarDays className="h-3.5 w-3.5" />
                Editing saved examination period #{editingId}
                <button type="button" onClick={resetDraft} className="underline">
                  Create new instead
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-400/20 px-3 py-1.5 text-xs font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-200/30">
                <Plus className="h-3.5 w-3.5" />
                Creating new examination period
              </div>
            )}
          </div>
        </div>
        {notice && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
            {notice}
          </div>
        )}
        <section className={`${card} overflow-hidden`}>
          <div className="grid divide-y divide-gray-100 dark:divide-white/10 md:grid-cols-3 md:divide-x md:divide-y-0">
            {[
              [
                '1',
                'Add class schedules',
                `${schedules.length} schedule${schedules.length === 1 ? '' : 's'} · ${selected.length} class${selected.length === 1 ? '' : 'es'}`,
              ],
              [
                '2',
                'Add papers',
                scheduleComplete
                  ? `${scheduleCounts.validPapers} papers (${scheduleCounts.classPapers} class tests)`
                  : `${scheduleCounts.validPapers}/${scheduleCounts.totalPapers} ready`,
              ],
              [
                '3',
                'Save & share',
                editingId
                  ? examRange.start
                    ? `${examRange.start} → ${examRange.end}`
                    : 'Updating saved draft'
                  : 'Publish when ready',
              ],
            ].map(([step, name, status], index) => {
              const done =
                index === 0
                  ? selected.length > 0 && !scheduleError
                  : index === 1
                    ? scheduleComplete
                    : false;
              return (
                <div key={step} className="flex items-center gap-3 px-5 py-4">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-emerald-500 text-white' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'}`}
                  >
                    {done ? <CheckCircle2 className="h-4 w-4" /> : step}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{name}</p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">{status}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <section className={`${card} p-5 grid grid-cols-1 gap-4 md:grid-cols-3`}>
          <div>
            <label className={label}>Datesheet title</label>
            <Input className={input} value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div>
            <label className={label}>Test type</label>
            <select
              className={`${input} h-10 px-3`}
              value={testType}
              onChange={e => setTestType(e.target.value)}
            >
              {['Midterm-1', 'Midterm-2', 'Terminal-1', 'Terminal-2', 'Monthly'].map(value => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={label}>Invoice date range</label>
            <div className="flex gap-2">
              <Input
                type="date"
                className={input}
                value={invoiceStart}
                onChange={e => setInvoiceStart(e.target.value)}
              />
              <Input
                type="date"
                className={input}
                value={invoiceEnd}
                onChange={e => setInvoiceEnd(e.target.value)}
              />
            </div>
          </div>
        </section>
        <section className={`${card} p-5`}>
          <div className="mb-4">
            <h2 className="font-semibold">Linked review windows</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
              Save the attendance period and optional parent-meeting period with this datesheet so
              reports and result cards use the same academic context.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 dark:border-indigo-500/20 dark:bg-indigo-500/5">
              <label className={label}>Attendance duration</label>
              <div className="flex gap-2">
                <Input
                  type="date"
                  className={input}
                  value={attendanceStart}
                  onChange={e => setAttendanceStart(e.target.value)}
                />
                <Input
                  type="date"
                  className={input}
                  value={attendanceEnd}
                  onChange={e => setAttendanceEnd(e.target.value)}
                />
              </div>
            </div>
            <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-4 dark:border-violet-500/20 dark:bg-violet-500/5">
              <label className={label}>
                PTM duration <span className="normal-case font-normal">(optional)</span>
              </label>
              <div className="flex gap-2">
                <Input
                  type="date"
                  className={input}
                  value={ptmStart}
                  onChange={e => setPtmStart(e.target.value)}
                />
                <Input
                  type="date"
                  className={input}
                  value={ptmEnd}
                  onChange={e => setPtmEnd(e.target.value)}
                />
              </div>
            </div>
          </div>
        </section>
        <section className={`${card} overflow-hidden`}>
          <div className="flex flex-col gap-4 border-b border-gray-200 bg-gray-50/70 p-5 dark:border-white/10 dark:bg-white/[.03] lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">Schedules in this examination period</h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {schedules.length} schedule{schedules.length === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-sm text-gray-500 dark:text-slate-400">
                Pick a schedule from the dropdown or cards below to edit it, or create a new one.
                Each class should belong to only one schedule in the same period.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="sm:w-72">
                <label className={label}>Active schedule</label>
                <select
                  className={`${input} h-10 px-3 font-medium`}
                  value={activeTrack?.key || ''}
                  onChange={e => {
                    if (e.target.value === '__new__') {
                      addScheduleTrack();
                    } else {
                      setActiveTrackKey(e.target.value);
                    }
                  }}
                >
                  {schedules.map((track, idx) => {
                    const trackValid = getValidRows(track.rows);
                    const names = track.classIds
                      .map(id => classNamesById[String(id)])
                      .filter(Boolean);
                    const isSaved = Boolean(editingId && track.id);
                    return (
                      <option key={track.key} value={track.key}>
                        {track.label || `Schedule ${idx + 1}`} ({isSaved ? 'Saved' : 'New'} ·{' '}
                        {names.length ? names.join(', ') : 'No classes'} · {trackValid.length} paper
                        {trackValid.length === 1 ? '' : 's'})
                      </option>
                    );
                  })}
                  <option value="__new__">+ Create new schedule…</option>
                </select>
              </div>
              <Button
                type="button"
                onClick={addScheduleTrack}
                className="h-10 bg-indigo-600 text-white hover:bg-indigo-700"
              >
                <Plus className="mr-1.5 h-4 w-4" />
                New schedule
              </Button>
            </div>
          </div>

          <div className="border-b border-gray-100 p-4 dark:border-white/5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {schedules.map((track, idx) => {
                const isActive = activeTrack?.key === track.key;
                const isSaved = Boolean(editingId && track.id);
                const trackValid = getValidRows(track.rows);
                const trackComplete =
                  trackValid.length === track.rows.length && trackValid.length > 0;
                const dates = trackValid.map(row => row.date).sort();
                const classNames = track.classIds.map(id => ({
                  id,
                  name: classNamesById[String(id)] || `Class ${id}`,
                }));
                const hasConflict = track.classIds.some(id =>
                  classConflicts.some(conflict => String(conflict.classId) === String(id))
                );
                return (
                  <div
                    key={track.key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveTrackKey(track.key)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveTrackKey(track.key);
                      }
                    }}
                    className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-50/70 shadow-sm ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/10'
                        : hasConflict
                          ? 'border-amber-300 bg-amber-50/50 hover:border-amber-400 dark:border-amber-500/40 dark:bg-amber-500/5'
                          : 'border-gray-200 bg-white hover:border-indigo-300 dark:border-white/10 dark:bg-white/[.02]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold">
                            {track.label || `Schedule ${idx + 1}`}
                          </p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                              isSaved
                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                            }`}
                          >
                            {isSaved ? 'Saved' : 'New'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-slate-400">
                          <span
                            className={
                              trackComplete
                                ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                : ''
                            }
                          >
                            {trackValid.length}/{track.rows.length} papers
                          </span>
                          {dates.length ? ` · ${dates[0]} → ${dates.at(-1)}` : ''}
                        </p>
                      </div>
                      <div
                        className="flex shrink-0 items-center gap-0.5"
                        onClick={e => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title="Duplicate schedule"
                          onClick={() => duplicateScheduleTrack(track)}
                          className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {schedules.length > 1 && (
                          <button
                            type="button"
                            title="Delete schedule"
                            onClick={() => removeScheduleTrack(track.key)}
                            className="rounded-md p-1 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {classNames.length ? (
                        classNames.map(item => {
                          const conflicted = classConflicts.some(
                            conflict => String(conflict.classId) === String(item.id)
                          );
                          return (
                            <span
                              key={item.id}
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                conflicted
                                  ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-500/30 dark:text-amber-200'
                                  : 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-slate-200'
                              }`}
                            >
                              {item.name}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-[11px] italic text-gray-400">
                          No classes assigned yet
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {unassignedClasses.length > 0 && (
              <p className="mt-3 text-xs text-gray-500 dark:text-slate-400">
                <span className="font-semibold">Not scheduled in this period:</span>{' '}
                {unassignedClasses.map(item => item.name).join(', ')}
              </p>
            )}
          </div>

          {classConflicts.length > 0 && (
            <div className="flex items-start gap-2.5 border-b border-amber-200 bg-amber-50 px-5 py-3.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">
                  Duplicate class assignment detected in this examination period
                </p>
                <p className="mt-0.5 text-xs">
                  {classConflicts
                    .map(conflict => {
                      const name =
                        classNamesById[String(conflict.classId)] || `Class ${conflict.classId}`;
                      return `${name} is selected in both ${conflict.scheduleLabels.join(' and ')}`;
                    })
                    .join(' · ')}
                  . Remove duplicate classes so each class has one clean schedule.
                </p>
              </div>
            </div>
          )}

          {activeTrack &&
            (() => {
              const otherOwners = new Map();
              schedules.forEach(other => {
                if (other.key === activeTrack.key) return;
                other.classIds.forEach(id => {
                  const list = otherOwners.get(String(id)) || [];
                  list.push(other.label || 'another schedule');
                  otherOwners.set(String(id), list);
                });
              });
              const trackSubjects = getAvailableSubjectsForClasses(
                activeTrack.classIds,
                classSubjects
              );
              const trackValid = getValidRows(activeTrack.rows);
              const isSaved = Boolean(editingId && activeTrack.id);
              const remainingCount = classes.filter(
                item => !otherOwners.has(String(item.id))
              ).length;
              return (
                <div>
                  <div className="flex flex-col gap-3 border-b border-gray-200 p-5 dark:border-white/10 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex flex-1 flex-col gap-1.5 sm:max-w-md">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                          Schedule {activeTrackIndex + 1} name
                        </label>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            isSaved
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                          }`}
                        >
                          {isSaved ? 'Editing existing schedule' : 'Creating new schedule'}
                        </span>
                      </div>
                      <Input
                        className={input}
                        placeholder="e.g. Primary (Classes 1–3)"
                        value={activeTrack.label}
                        onChange={e => updateTrackLabel(activeTrack.key, e.target.value)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => duplicateScheduleTrack(activeTrack)}
                      >
                        <Copy className="mr-1.5 h-3.5 w-3.5" />
                        Duplicate as new
                      </Button>
                      {schedules.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-red-500"
                          onClick={() => removeScheduleTrack(activeTrack.key)}
                        >
                          <Trash2 className="mr-1 h-4 w-4" />
                          Delete schedule
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="border-b border-gray-100 p-5 dark:border-white/5">
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className={label}>Classes included in this schedule</span>
                        <p className="text-xs text-gray-500 dark:text-slate-400">
                          Only selected classes receive these papers. Selecting a class already in
                          another schedule shows a warning.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => assignRemainingToTrack(activeTrack.key)}
                        className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-300"
                      >
                        {remainingCount > 0 &&
                        activeTrack.classIds.every(id => !otherOwners.has(String(id))) &&
                        activeTrack.classIds.length === remainingCount
                          ? 'Clear classes'
                          : 'Select unassigned classes'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {classes.map(item => {
                        const isChecked = activeTrack.classIds.some(
                          id => String(id) === String(item.id)
                        );
                        const owners = otherOwners.get(String(item.id)) || [];
                        const isOverlap = isChecked && owners.length > 0;
                        return (
                          <label
                            key={item.id}
                            title={owners.length ? `Also in: ${owners.join(', ')}` : undefined}
                            className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm transition ${
                              isOverlap
                                ? 'border-amber-500 bg-amber-500 text-white'
                                : isChecked
                                  ? 'border-blue-500 bg-blue-600 text-white'
                                  : owners.length
                                    ? 'border-dashed border-amber-300 bg-amber-50/40 text-gray-600 hover:border-amber-400 dark:border-amber-500/30 dark:bg-amber-500/5 dark:text-slate-300'
                                    : 'border-gray-200 hover:border-blue-300 dark:border-white/10'
                            }`}
                          >
                            <input
                              className="sr-only"
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleTrackClass(activeTrack.key, item.id)}
                            />
                            {item.name}
                            {owners.length > 0 ? (
                              <span className="ml-1 text-[11px] opacity-85">
                                ({isOverlap ? 'duplicate · ' : 'in '}
                                {owners.join(', ')})
                              </span>
                            ) : null}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="divide-y divide-gray-100 dark:divide-white/5">
                    {activeTrack.rows.map((row, index) => (
                      <div key={index} className="grid grid-cols-1 gap-3 p-4 md:grid-cols-12">
                        <select
                          className={`${input} h-10 px-3 md:col-span-3`}
                          value={row.subject}
                          onChange={e =>
                            updateTrackRow(activeTrack.key, index, 'subject', e.target.value)
                          }
                        >
                          <option value="">
                            {activeTrack.classIds.length ? 'Subject…' : 'Select class first…'}
                          </option>
                          {trackSubjects.map(subject => (
                            <option key={subject}>{subject}</option>
                          ))}
                          {row.subject && !trackSubjects.includes(row.subject) && (
                            <option value={row.subject}>
                              {row.subject} (check class subjects)
                            </option>
                          )}
                        </select>
                        <Input
                          className={`md:col-span-5 ${input}`}
                          placeholder="Test name (optional)"
                          value={row.test_name}
                          onChange={e =>
                            updateTrackRow(activeTrack.key, index, 'test_name', e.target.value)
                          }
                        />
                        <Input
                          type="date"
                          className={`md:col-span-3 ${input}`}
                          value={row.date}
                          onChange={e =>
                            updateTrackRow(activeTrack.key, index, 'date', e.target.value)
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          className="md:col-span-1 text-red-500"
                          disabled={activeTrack.rows.length === 1}
                          onClick={() => removeTrackRow(activeTrack.key, index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-5 py-3 dark:border-white/5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => addTrackRow(activeTrack.key)}
                    >
                      <Plus className="mr-1 h-4 w-4" />
                      Add paper to {activeTrack.label || `Schedule ${activeTrackIndex + 1}`}
                    </Button>
                    <span className="text-xs text-gray-500 dark:text-slate-400">
                      {trackValid.length}/{activeTrack.rows.length} papers ready
                    </span>
                  </div>
                </div>
              );
            })()}

          {scheduleError && !classConflicts.length && selected.length > 0 && (
            <div className="border-t border-amber-200 bg-amber-50/70 px-5 py-3 text-xs font-medium text-amber-800 dark:border-amber-500/20 dark:bg-amber-950/20 dark:text-amber-300">
              {scheduleError}
            </div>
          )}
        </section>
        <section
          className={`${card} flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between`}
        >
          <div>
            <p className="font-semibold">Ready to save?</p>
            <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
              Save the timetable first. Parent PDFs and notices are prepared afterwards.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {editingId && (
              <Button variant="outline" onClick={resetDraft} disabled={!!busy}>
                <RotateCcw className="mr-2 h-4 w-4" /> New datesheet
              </Button>
            )}
            <Button
              onClick={createTests}
              disabled={!!busy || !draftReady}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              {busy === 'tests' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              {editingId ? 'Update datesheet & tests' : 'Create datesheet & tests'}
            </Button>
          </div>
        </section>
        <section className={`${card} p-5`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" />
                <h2 className="font-semibold">Parent pack</h2>
              </div>
              <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
                Load active students, balances, and attendance once, then download PDFs or queue
                notices.
              </p>
            </div>
            <Button variant="outline" onClick={loadStudents} disabled={!!busy || !editingId}>
              {busy === 'preview' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <CalendarDays className="mr-2 h-4 w-4" />
              )}
              {students.length ? 'Refresh parent pack' : 'Prepare parent pack'}
            </Button>
          </div>
          {students.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-3 border-t border-gray-100 pt-4 dark:border-white/10">
              <Button variant="outline" onClick={pdf} disabled={!!busy || !students.length}>
                <FileDown className="mr-2 h-4 w-4" />
                PDF datesheets
              </Button>
              <Button
                variant="outline"
                onClick={() => setShowMessageSetup(true)}
                disabled={!!busy || !students.length}
              >
                <MessageSquare className="mr-2 h-4 w-4" />
                Prepare parent messages
              </Button>
              <span className="self-center text-sm text-gray-500">
                {students.length} active student{students.length === 1 ? '' : 's'} loaded
              </span>
            </div>
          )}
        </section>
        {showMessageSetup && students.length > 0 && (
          <section className={`${card} overflow-hidden`}>
            <div className="border-b border-gray-200 bg-gradient-to-r from-blue-50 to-white p-5 dark:border-white/10 dark:from-blue-950/20 dark:to-transparent">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="font-semibold">Parent message recipients</h2>
                  <p className="mt-1 text-sm text-gray-500 dark:text-slate-400">
                    Choose who receives the datesheet notice. Balances are shown before messages are
                    queued.
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setShowMessageSetup(false)}>
                  Close
                </Button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                {[
                  ['all', 'All students'],
                  ['clear', 'All clear'],
                  ['pending', 'All pending'],
                  ['custom', 'Choose students'],
                ].map(([mode, label]) => (
                  <button
                    key={mode}
                    onClick={() => chooseRecipients(mode)}
                    className={`rounded-xl border px-3 py-3 text-left text-sm font-semibold transition ${messageMode === mode ? 'border-blue-500 bg-blue-600 text-white shadow-lg shadow-blue-500/20' : 'border-gray-200 bg-white text-gray-700 hover:border-blue-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-200'}`}
                  >
                    <span className="block text-xs opacity-75">
                      {mode === 'all'
                        ? students.length
                        : mode === 'clear'
                          ? students.filter(s => Number(s.balance) <= 0).length
                          : mode === 'pending'
                            ? students.filter(s => Number(s.balance) > 0).length
                            : recipientIds.length}{' '}
                      recipients
                    </span>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-80 overflow-auto divide-y divide-gray-100 dark:divide-white/5">
              {students
                .filter(
                  student =>
                    messageMode === 'custom' ||
                    messageMode === 'all' ||
                    (messageMode === 'clear'
                      ? Number(student.balance) <= 0
                      : Number(student.balance) > 0)
                )
                .map(student => (
                  <label
                    key={student.studentid}
                    className="flex cursor-pointer items-center gap-3 px-5 py-3 hover:bg-gray-50 dark:hover:bg-white/[.02]"
                  >
                    <input
                      type="checkbox"
                      checked={recipientIds.includes(student.studentid)}
                      onChange={() => toggleRecipient(student.studentid)}
                      className="h-4 w-4 accent-blue-600"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {student.name}{' '}
                        <span className="text-sm font-normal text-gray-500">
                          · {student.className}
                        </span>
                      </p>
                      <p className="text-xs text-gray-500">
                        {student.mobilenumber || 'No mobile number'}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${Number(student.balance) > 0 ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'}`}
                    >
                      Rs. {Number(student.balance).toLocaleString('en-PK')}
                    </span>
                  </label>
                ))}
            </div>
            <div className="flex flex-col gap-3 border-t border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
              <p className="text-sm text-gray-500">
                {recipientIds.length} selected · Notices are queued, not sent immediately.
              </p>
              <Button
                onClick={messageParents}
                disabled={!!busy || !recipientIds.length}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                {busy === 'messages' ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <MessageSquare className="mr-2 h-4 w-4" />
                )}
                Queue selected notices
              </Button>
            </div>
          </section>
        )}
        <section className={card}>
          <div className="p-4 border-b border-gray-200 dark:border-white/10">
            <h2 className="font-semibold">Saved datesheets</h2>
            <p className="text-sm text-gray-500">
              Activate a saved datesheet to show it to parents in the datesheets portal.
            </p>
          </div>
          {batches.length ? (
            <div className="divide-y divide-gray-100 dark:divide-white/5">
              {batches.map(batch => (
                <div
                  key={batch.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {batch.title}
                      {String(editingId) === String(batch.id) && (
                        <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                          Editing
                        </span>
                      )}
                      {(batch.datesheet_batch_schedules || []).length > 1 && (
                        <span className="ml-1.5 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {batch.datesheet_batch_schedules.length} schedules
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-gray-500">
                      {batch.exam_start_date} — {batch.exam_end_date}
                    </p>
                    {(batch.datesheet_batch_schedules || []).length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[...(batch.datesheet_batch_schedules || [])]
                          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                          .map(schedule => {
                            const names = (batch.datesheet_batch_classes || [])
                              .filter(row => String(row.schedule_id) === String(schedule.id))
                              .map(row => row.classes?.name)
                              .filter(Boolean);
                            return (
                              <span
                                key={schedule.id}
                                className="rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-700 dark:bg-white/10 dark:text-slate-200"
                              >
                                <span className="font-semibold">{schedule.label}:</span>{' '}
                                {names.length ? names.join(', ') : 'No classes'}
                              </span>
                            );
                          })}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-500">
                        {(batch.datesheet_batch_classes || [])
                          .map(row => row.classes?.name)
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant={batch.is_active ? 'outline' : 'default'}
                    disabled={!!busy}
                    onClick={() => toggleBatch(batch)}
                    className={
                      batch.is_active
                        ? 'border-emerald-300 text-emerald-700 dark:text-emerald-300'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }
                  >
                    {busy === `batch-${batch.id}` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : batch.is_active ? (
                      'Active · hide'
                    ) : (
                      'Make active'
                    )}
                  </Button>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => loadBatch(batch)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => loadBatch(batch, true)}
                    >
                      Reuse
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-6 text-sm text-gray-500">
              Saved datesheets will appear after you create the tests.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
