import { useEffect, useMemo, useState } from 'react';
import Navbar from '../components/Navbar';
import Breadcrumbs from '../components/Breadcrumbs';
import Loader from '../components/Loader';
import { supabase } from '../utils/supabaseClient';
import { getClassAccess } from '../utils/classAccess';
import { useToast } from '../hooks/use-toast';
import {
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  Download,
  FileText,
  LayoutGrid,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import RecheckingPlanner from '../components/RecheckingPlanner';
import RecheckingWorkspace from '../components/RecheckingWorkspace';
import RecheckingDutyDrawer from '../components/RecheckingDutyDrawer';
import RecheckingDailyLog from '../components/RecheckingDailyLog';
import { canAssignRechecking } from '../utils/recheckingAccess.mjs';
import {
  getDutyUrgency,
  logItemsCount,
  pktDate,
  summarizeDutyProgress,
} from '../utils/recheckingProgress.mjs';
import {
  buildDutyFormSnapshot,
  buildFormFileName,
  exportRecheckingFormsPdf,
} from '../utils/recheckingFormPdf';

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-900 dark:focus:ring-indigo-950';
const card =
  'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-5';

export default function RecheckingPage() {
  const { toast } = useToast();
  const [catalogue, setCatalogue] = useState({
    classes: [],
    staff: [],
    subjects: [],
    lessons: [],
    batches: [],
    tests: [],
    students: [],
  });
  const [duties, setDuties] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [progressLogs, setProgressLogs] = useState([]);
  const [studentEntries, setStudentEntries] = useState([]);
  const [incharges, setIncharges] = useState([]);
  const [databaseCanManage, setDatabaseCanManage] = useState(false);
  const [roleName, setRoleName] = useState('');
  const [userId, setUserId] = useState('');
  const [inchargeChoice, setInchargeChoice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('work');
  const [selected, setSelected] = useState(null);
  const [reportClassId, setReportClassId] = useState('');
  const [reportStatusScope, setReportStatusScope] = useState('completed');
  const [reportTypeFilter, setReportTypeFilter] = useState('all');
  const [exportingForms, setExportingForms] = useState(false);

  async function load() {
    try {
      const [authRes, role] = await Promise.all([supabase.auth.getUser(), getClassAccess()]);
      if (authRes.error) throw authRes.error;
      if (!['admin', 'superadmin', 'teacher'].includes(role.role)) {
        throw Error('Staff access is required.');
      }
      const [cat, dutyRows, reviewRows, logRows, studentEntryRows, inchargeRows, permission] =
        await Promise.all([
          supabase.rpc('rechecking_catalogue'),
          supabase.from('rechecking_duties').select('*').order('updated_at', { ascending: false }),
          supabase.from('rechecking_reviews').select('*').order('created_at', { ascending: false }),
          supabase
            .from('rechecking_progress_logs')
            .select('*')
            .order('worked_on', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase
            .from('rechecking_student_entries')
            .select('*')
            .order('roll_order', { ascending: true })
            .order('student_name', { ascending: true }),
          supabase.from('rechecking_incharges').select('profile_id'),
          supabase.rpc('rechecking_can_manage', { p_class_id: 0 }),
        ]);
      for (const r of [
        cat,
        dutyRows,
        reviewRows,
        logRows,
        studentEntryRows,
        inchargeRows,
        permission,
      ]) {
        if (r.error) throw r.error;
      }
      setUserId(authRes.data?.user?.id || '');
      setCatalogue(
        cat.data || {
          classes: [],
          staff: [],
          subjects: [],
          lessons: [],
          batches: [],
          tests: [],
          students: [],
        }
      );
      setDuties(dutyRows.data || []);
      setReviews(reviewRows.data || []);
      setProgressLogs(logRows.data || []);
      setStudentEntries(studentEntryRows.data || []);
      setIncharges(inchargeRows.data || []);
      setDatabaseCanManage(permission.data === true);
      setRoleName(role.role);
      return true;
    } catch (e) {
      setDatabaseCanManage(false);
      toast({ variant: 'destructive', title: 'Unable to load rechecking', description: e.message });
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    let active = true;
    const refreshPermission = async () => {
      try {
        const [access, permission] = await Promise.all([
          getClassAccess(),
          supabase.rpc('rechecking_can_manage', { p_class_id: 0 }),
        ]);
        if (permission.error) throw permission.error;
        if (active) {
          setRoleName(access.role || '');
          setDatabaseCanManage(permission.data === true);
        }
      } catch {
        if (active) setDatabaseCanManage(false);
      }
    };
    window.addEventListener('focus', refreshPermission);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshPermission);
    };
  }, []);

  const classes = useMemo(
    () => new Map(catalogue.classes.map(c => [String(c.id), c.name])),
    [catalogue.classes]
  );
  const staff = useMemo(
    () => new Map(catalogue.staff.map(s => [String(s.id), s.name])),
    [catalogue.staff]
  );
  const isAdmin = ['admin', 'superadmin'].includes(roleName);
  const canManage = canAssignRechecking(roleName, databaseCanManage);

  useEffect(() => {
    if (
      (!canManage && (tab === 'assign' || tab === 'insights')) ||
      (!isAdmin && tab === 'incharges')
    ) {
      setTab('work');
    }
  }, [canManage, isAdmin, tab]);

  async function setIncharge(profileId, enabled) {
    if (!isAdmin || busy || !profileId) return;
    setBusy('incharge');
    try {
      const { error } = await supabase.rpc('set_rechecking_incharge', {
        p_profile_id: profileId,
        p_enabled: enabled,
      });
      if (error) throw error;
      setInchargeChoice('');
      toast({ title: enabled ? 'Rechecking incharge assigned' : 'Rechecking incharge removed' });
      await load();
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Could not update incharge',
        description: error.message,
      });
    } finally {
      setBusy('');
    }
  }

  async function removeDuty(duty) {
    if (
      !canManage ||
      busy ||
      !window.confirm(
        `Remove the ${duty.subject} rechecking duty? Its review history will be retained.`
      )
    ) {
      return;
    }
    setBusy('save');
    try {
      const { error } = await supabase.rpc('cancel_rechecking_duty', {
        p_id: duty.id,
        p_revision: duty.revision,
      });
      if (error) throw error;
      toast({ title: 'Duty removed', description: 'Review history has been retained.' });
      return await load();
    } catch (error) {
      toast({ variant: 'destructive', title: 'Could not remove duty', description: error.message });
      return false;
    } finally {
      setBusy('');
    }
  }

  async function saveDuty(candidate) {
    if (!canManage || busy) return;
    const checkerId = String(candidate.checker_id || '').trim();
    const recheckerId = String(candidate.rechecker_id || '').trim();
    if (!candidate.class_id || !checkerId || !recheckerId) {
      return toast({
        variant: 'destructive',
        title: 'Incomplete grid row',
        description: `${!checkerId ? 'Select a checker. ' : ''}${!recheckerId ? 'Select a rechecker. ' : ''}Pick both staff members in this row, then save it.`,
      });
    }
    if (checkerId === recheckerId) {
      return toast({
        variant: 'destructive',
        title: 'Choose two different staff members',
        description: 'The checker and rechecker cannot be the same person.',
      });
    }
    setBusy('save');
    try {
      const { id, revision, ...duty } = candidate;
      const payload = {
        ...duty,
        checker_id: checkerId,
        rechecker_id: recheckerId,
        class_id: Number(candidate.class_id),
        batch_id: candidate.batch_id || null,
        test_id: candidate.test_id || null,
        materials: candidate.materials || [],
      };
      const { error } = await supabase.rpc('save_rechecking_duty', {
        p_duty: payload,
        p_id: id || null,
        p_revision: id ? revision : null,
      });
      if (error) throw error;
      toast({
        title: id ? 'Duty updated' : 'Duty assigned',
        description: id
          ? 'The assignment changes have been saved.'
          : 'Checker and rechecker notifications have been queued.',
      });
      return await load();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not save duty', description: e.message });
    } finally {
      setBusy('');
    }
  }

  async function handover(duty, checkingData) {
    if (!checkingData.total_items && checkingData.total_items !== 0) {
      const msg = 'Please enter the total number of scripts or items handed over.';
      toast({
        variant: 'destructive',
        title: 'Enter total scripts',
        description: msg,
      });
      return { ok: false, error: msg };
    }
    setBusy(duty.id);
    try {
      const { error } = await supabase.rpc('complete_rechecking_check', {
        p_id: duty.id,
        p_total_items: Number(checkingData.total_items),
        p_completed_on: checkingData.completed_on,
        p_handed_over_at: new Date(checkingData.handed_over_at).toISOString(),
        p_notes: checkingData.notes || '',
      });
      if (error) throw error;
      toast({ title: 'Bundle handed over', description: 'The rechecker has been notified.' });
      setSelected(null);
      await load();
      return { ok: true };
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not record handover', description: e.message });
      return { ok: false, error: e.message };
    } finally {
      setBusy('');
    }
  }

  async function logProgress(duty, progressPayload) {
    setBusy('log');
    try {
      const { data, error } = await supabase.rpc('log_rechecking_progress', {
        p_id: duty.id,
        p_progress: progressPayload,
      });
      if (error) throw error;
      const studentsLogged = Number(data?.students_checked || 0);
      const studentsNotPresent = Number(data?.students_not_present || 0);
      const checked = Number(data?.items_checked || 0);
      const description =
        studentsLogged > 0 || studentsNotPresent > 0
          ? `Saved ${[
              studentsLogged > 0
                ? `${studentsLogged} checked student${studentsLogged === 1 ? '' : 's'}`
                : '',
              studentsNotPresent > 0
                ? `${studentsNotPresent} book${studentsNotPresent === 1 ? '' : 's'} not present`
                : '',
            ]
              .filter(Boolean)
              .join(' and ')} for ${progressPayload.worked_on}.`
          : Array.isArray(progressPayload.student_entries)
            ? `Updated student entries for ${progressPayload.worked_on}.`
            : checked > 0
              ? `Logged ${checked} item${checked === 1 ? '' : 's'} for ${progressPayload.worked_on}.`
              : `Saved progress update for ${progressPayload.worked_on}.`;
      toast({
        title: 'Partial progress saved',
        description,
      });
      await load();
      return { ok: true, message: description };
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Could not save partial progress',
        description: e.message,
      });
      return { ok: false, error: e.message };
    } finally {
      setBusy('');
    }
  }

  async function deleteProgressLog(logId) {
    setBusy('delete-log');
    try {
      const { error } = await supabase.rpc('delete_rechecking_progress_log', {
        p_log_id: logId,
      });
      if (error) throw error;
      toast({ title: 'Progress entry removed' });
      await load();
      return { ok: true };
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Could not remove progress entry',
        description: e.message,
      });
      return { ok: false, error: e.message };
    } finally {
      setBusy('');
    }
  }

  async function submitReview(duty, outcome, reviewPayload) {
    setBusy(duty.id);
    try {
      const payload = Array.isArray(reviewPayload.student_entries)
        ? { ...reviewPayload, outcome }
        : {
            ...reviewPayload,
            outcome,
            ...Object.fromEntries(
              [
                'very_poor_count',
                'poor_count',
                'slightly_poor_count',
                'satisfactory_count',
                'incomplete_or_absent_count',
              ].map(k => [k, Number(reviewPayload[k] || 0)])
            ),
          };
      const { error } = await supabase.rpc('submit_rechecking_review', {
        p_id: duty.id,
        p_review: payload,
      });
      if (error) throw error;
      toast({
        title: outcome === 'returned' ? 'Bundle returned' : 'Rechecking completed',
        description: 'Student rechecking report saved and the checker has been notified.',
      });
      setSelected(null);
      await load();
      return { ok: true };
    } catch (e) {
      toast({ variant: 'destructive', title: 'Could not save review', description: e.message });
      return { ok: false, error: e.message };
    } finally {
      setBusy('');
    }
  }

  async function downloadDutyForm(duty) {
    if (!duty || exportingForms) return;
    setExportingForms(true);
    try {
      const form = buildDutyFormSnapshot({
        duty,
        reviews,
        progressLogs,
        studentEntries,
        students: catalogue.students || [],
        classes,
        staff,
      });
      const fileName = buildFormFileName({
        className: form.className,
        subject: form.subject,
        dateIso: form.dateIso,
      });
      await exportRecheckingFormsPdf({ forms: [form], fileName });
      toast({
        title: 'Work Books Rechecking Form downloaded',
        description: `${form.className} · ${form.subject}`,
      });
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Could not generate PDF form',
        description: e.message,
      });
    } finally {
      setExportingForms(false);
    }
  }

  const reportMatchingDuties = useMemo(() => {
    const active = duties.filter(d => d.status !== 'cancelled');
    return active
      .filter(d => {
        if (reportClassId && String(d.class_id) !== String(reportClassId)) return false;
        if (reportTypeFilter !== 'all' && d.duty_type !== reportTypeFilter) return false;
        if (reportStatusScope === 'completed') {
          return d.status === 'completed';
        }
        if (reportStatusScope === 'with_entries') {
          return (
            d.status === 'completed' ||
            d.status === 'in_progress' ||
            reviews.some(r => r.duty_id === d.id) ||
            studentEntries.some(e => e.duty_id === d.id)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const classA = String(classes.get(String(a.class_id)) || a.class_id);
        const classB = String(classes.get(String(b.class_id)) || b.class_id);
        const cCmp = Number(a.class_id) - Number(b.class_id) || classA.localeCompare(classB);
        if (cCmp !== 0) return cCmp;
        return String(a.subject || '').localeCompare(String(b.subject || ''));
      });
  }, [
    duties,
    reportClassId,
    reportTypeFilter,
    reportStatusScope,
    reviews,
    studentEntries,
    classes,
  ]);

  async function downloadClassFormsPdf() {
    if (!reportMatchingDuties.length || exportingForms) return;
    setExportingForms(true);
    try {
      const forms = reportMatchingDuties.map(duty =>
        buildDutyFormSnapshot({
          duty,
          reviews,
          progressLogs,
          studentEntries,
          students: catalogue.students || [],
          classes,
          staff,
        })
      );
      const selectedClassName = reportClassId
        ? classes.get(String(reportClassId)) || reportClassId
        : 'All_Classes';
      const fileName = buildFormFileName({
        className: selectedClassName,
        subject: reportTypeFilter === 'all' ? 'All_Subjects' : reportTypeFilter,
      });
      await exportRecheckingFormsPdf({ forms, fileName });
      toast({
        title: 'Work Books Rechecking Forms downloaded',
        description: `Exported ${forms.length} form${forms.length === 1 ? '' : 's'} for ${selectedClassName}.`,
      });
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Could not generate class forms PDF',
        description: e.message,
      });
    } finally {
      setExportingForms(false);
    }
  }

  const today = pktDate();

  const todayLoggedItems = useMemo(
    () =>
      progressLogs.filter(l => l.worked_on === today).reduce((sum, l) => sum + logItemsCount(l), 0),
    [progressLogs, today]
  );

  const inProgressCount = useMemo(
    () => duties.filter(d => d.status === 'in_progress').length,
    [duties]
  );

  const aggregates = useMemo(() => {
    const result = new Map();
    reviews.forEach(r => {
      const d = duties.find(x => x.id === r.duty_id);
      if (!d) return;
      const key = d.checker_id;
      const item = result.get(key) || {
        id: key,
        name: staff.get(key) || 'Staff',
        reviews: 0,
        unchecked: 0,
        noCorrection: 0,
        poor: 0,
        wrongAnswer: 0,
        returned: 0,
      };
      item.reviews++;
      item.unchecked += Number(r.unchecked_count ?? r.incomplete_or_absent_count ?? 0);
      item.noCorrection += Number(r.no_correction_count ?? r.slightly_poor_count ?? 0);
      item.poor += Number(r.poor_checking_count ?? r.poor_count ?? 0);
      item.wrongAnswer += Number(r.wrong_answer_count ?? r.very_poor_count ?? 0);
      if (r.outcome === 'returned') item.returned++;
      result.set(key, item);
    });
    return [...result.values()].sort((a, b) => b.wrongAnswer + b.poor - (a.wrongAnswer + a.poor));
  }, [reviews, duties, staff]);

  const heatmap = useMemo(() => {
    const m = new Map();
    reviews.forEach(r => {
      const d = duties.find(x => x.id === r.duty_id);
      if (!d) return;
      const key = `${d.class_id}|${d.subject}`;
      const x = m.get(key) || {
        className: classes.get(String(d.class_id)) || d.class_id,
        subject: d.subject,
        wrongAnswer: 0,
        poor: 0,
        noCorrection: 0,
        unchecked: 0,
        sampled: 0,
        reviews: 0,
      };
      const wa = Number(r.wrong_answer_count ?? r.very_poor_count ?? 0);
      const pc = Number(r.poor_checking_count ?? r.poor_count ?? 0);
      const nc = Number(r.no_correction_count ?? r.slightly_poor_count ?? 0);
      const u = Number(r.unchecked_count ?? r.incomplete_or_absent_count ?? 0);
      const clean = Number(r.satisfactory_count || 0);
      x.wrongAnswer += wa;
      x.poor += pc;
      x.noCorrection += nc;
      x.unchecked += u;
      x.sampled += Math.max(Number(r.students_checked_count || 0), wa + pc + nc + u + clean);
      x.reviews++;
      m.set(key, x);
    });
    return [...m.values()]
      .map(x => ({
        ...x,
        concern: x.sampled
          ? Math.round(
              ((100 * (x.wrongAnswer * 3 + x.poor * 2 + x.noCorrection + x.unchecked * 2)) /
                (x.sampled * 3)) *
                (x.sampled / (x.sampled + 5))
            )
          : 0,
      }))
      .sort((a, b) => b.concern - a.concern);
  }, [reviews, duties, classes]);

  const coverage = useMemo(() => {
    const result = new Map();
    catalogue.subjects.forEach(subject => {
      const key = `${subject.class_id}|${subject.name}`;
      result.set(key, {
        key,
        className: classes.get(String(subject.class_id)) || subject.class_id,
        subject: subject.name,
        rechecks: 0,
        lastReviewed: null,
        syllabusWeek: null,
      });
    });
    reviews.forEach(reviewRow => {
      const duty = duties.find(d => d.id === reviewRow.duty_id);
      if (!duty || duty.duty_type !== 'routine' || reviewRow.outcome !== 'completed') return;
      const key = `${duty.class_id}|${duty.subject}`;
      const item = result.get(key) || {
        key,
        className: classes.get(String(duty.class_id)) || duty.class_id,
        subject: duty.subject,
        rechecks: 0,
        lastReviewed: null,
        syllabusWeek: null,
      };
      item.rechecks++;
      if (!item.lastReviewed || reviewRow.reviewed_on > item.lastReviewed) {
        item.lastReviewed = reviewRow.reviewed_on;
        item.syllabusWeek = reviewRow.syllabus_week;
      }
      result.set(key, item);
    });
    const todayDate = new Date(`${today}T00:00:00`);
    return [...result.values()]
      .map(item => ({
        ...item,
        daysSince: item.lastReviewed
          ? Math.max(
              0,
              Math.floor((todayDate - new Date(`${item.lastReviewed}T00:00:00`)) / 86400000)
            )
          : null,
      }))
      .sort(
        (a, b) => a.rechecks - b.rechecks || (b.daysSince ?? Infinity) - (a.daysSince ?? Infinity)
      );
  }, [catalogue.subjects, duties, reviews, classes, today]);

  const overdue = useMemo(() => {
    return duties
      .map(duty => {
        const urgency = getDutyUrgency(duty, today);
        return urgency.isOverdue ? { ...duty, deadline: urgency.deadline, urgency } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.deadline.localeCompare(b.deadline));
  }, [duties, today]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader />
        </div>
      </div>
    );
  }

  const selectedDuty = selected ? duties.find(d => d.id === selected) : null;

  const tabs = [
    { id: 'work', label: 'My workbench', icon: ClipboardCheck },
    {
      id: 'daily',
      label: 'Daily work',
      icon: CalendarClock,
      badge: todayLoggedItems > 0 ? `${todayLoggedItems} today` : null,
    },
    ...(canManage ? [{ id: 'assign', label: 'Assign duties', icon: LayoutGrid }] : []),
    ...(canManage
      ? [
          {
            id: 'insights',
            label: 'Reports & heatmap',
            icon: BarChart3,
            badge: overdue.length > 0 ? `${overdue.length} overdue` : null,
            badgeTone: 'rose',
          },
        ]
      : []),
    ...(isAdmin ? [{ id: 'incharges', label: 'Incharges', icon: ShieldCheck }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-12 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl space-y-5 px-4 pb-10 pt-24 sm:px-6">
        <Breadcrumbs
          items={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Rechecking', href: '/rechecking' },
          ]}
        />

        {/* Compact Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-700 via-indigo-700 to-violet-700 p-5 text-white shadow-lg sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-200">
                Academic quality assurance
              </p>
              <h1 className="mt-1.5 text-2xl font-bold sm:text-3xl">Rechecking control centre</h1>
              <p className="mt-1.5 max-w-2xl text-sm text-indigo-100/90">
                Log partial rechecking progress day by day, finish exam and routine reviews cleanly,
                and monitor daily throughput across classes and subjects.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-sm">
                <p className="text-[11px] font-medium text-indigo-200">Logged today</p>
                <p className="text-lg font-extrabold">{todayLoggedItems} items</p>
              </div>
              <div className="rounded-xl bg-white/10 px-3.5 py-2 backdrop-blur-sm">
                <p className="text-[11px] font-medium text-indigo-200">In progress</p>
                <p className="text-lg font-extrabold">{inProgressCount} duties</p>
              </div>
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {tabs.map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-slate-600 shadow-sm hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
                {t.badge && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : t.badgeTone === 'rose'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-200'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={load}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 shadow-sm hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>

        {/* WORKBENCH TAB */}
        {tab === 'work' && (
          <RecheckingWorkspace
            duties={duties}
            progressLogs={progressLogs}
            studentEntries={studentEntries}
            classes={classes}
            staff={staff}
            userId={userId}
            canManage={canManage}
            onSelectDuty={setSelected}
            onOpenDailyLog={() => setTab('daily')}
          />
        )}

        {/* DAILY WORK LOG TAB */}
        {tab === 'daily' && (
          <RecheckingDailyLog
            progressLogs={progressLogs}
            studentEntries={studentEntries}
            duties={duties}
            classes={classes}
            staff={staff}
            canManage={canManage}
            onSelectDuty={setSelected}
          />
        )}

        {/* ASSIGN DUTIES TAB */}
        {tab === 'assign' && canManage && (
          <RecheckingPlanner
            catalogue={catalogue}
            duties={duties}
            reviews={reviews}
            progressLogs={progressLogs}
            classNames={classes}
            onAssign={saveDuty}
            onRemove={removeDuty}
            busy={busy === 'save'}
          />
        )}

        {/* INCHARGES TAB */}
        {tab === 'incharges' && isAdmin && (
          <section className={card}>
            <h2 className="text-lg font-bold">Rechecking incharges</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Incharges can assign, edit and remove rechecking duties for all classes. This is
              separate from class incharges.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <select
                className={field + ' max-w-sm'}
                value={inchargeChoice}
                onChange={e => setInchargeChoice(e.target.value)}
                aria-label="Choose a rechecking incharge"
              >
                <option value="">Choose an active teacher</option>
                {catalogue.staff
                  .filter(
                    s =>
                      s.role?.toLowerCase() === 'teacher' &&
                      !incharges.some(i => i.profile_id === s.id)
                  )
                  .map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!inchargeChoice || !!busy}
                onClick={() => setIncharge(inchargeChoice, true)}
              >
                Assign incharge
              </button>
            </div>
            <div className="mt-4 space-y-2">
              {incharges.map(i => (
                <div
                  key={i.profile_id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm"
                >
                  <span>
                    {staff.get(String(i.profile_id)) || 'Inactive or unavailable teacher'}
                  </span>
                  <button
                    type="button"
                    className="text-rose-600 disabled:opacity-50"
                    disabled={!!busy}
                    onClick={() => {
                      if (window.confirm('Remove this teacher as rechecking incharge?')) {
                        setIncharge(i.profile_id, false);
                      }
                    }}
                  >
                    Remove access
                  </button>
                </div>
              ))}
              {!incharges.length && (
                <p className="text-sm text-muted-foreground">No rechecking incharges assigned.</p>
              )}
            </div>
          </section>
        )}

        {/* REPORTS & HEATMAP TAB */}
        {tab === 'insights' && canManage && (
          <section className="grid gap-5 lg:grid-cols-2">
            {/* CLASS WORK BOOKS RECHECKING FORMS PDF EXPORTER */}
            <div className={`${card} lg:col-span-2`}>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                    <h2 className="text-base font-bold">
                      Work Books Rechecking Report (Class PDF)
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Download the official Monitoring Department Work Books Rechecking Report form
                    (per-student Unchecked, No correction, Poor checking, Wrong answer by the
                    teacher, Remarks &amp; signature block) for all recheckings of a class in one
                    printable PDF.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!reportMatchingDuties.length || exportingForms}
                  onClick={downloadClassFormsPdf}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {exportingForms
                    ? 'Preparing PDF…'
                    : `Download ${reportMatchingDuties.length} Form${reportMatchingDuties.length === 1 ? '' : 's'} (PDF)`}
                </button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Class
                  <select
                    aria-label="Filter PDF report by class"
                    value={reportClassId}
                    onChange={e => setReportClassId(e.target.value)}
                    className={`${field} mt-1`}
                  >
                    <option value="">All classes</option>
                    {catalogue.classes.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Include recheckings
                  <select
                    aria-label="Include recheckings status filter"
                    value={reportStatusScope}
                    onChange={e => setReportStatusScope(e.target.value)}
                    className={`${field} mt-1`}
                  >
                    <option value="completed">Completed rechecks only</option>
                    <option value="with_entries">Completed &amp; in-progress (with entries)</option>
                    <option value="all">All assigned subjects</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Rechecking type
                  <select
                    aria-label="Filter PDF report by type"
                    value={reportTypeFilter}
                    onChange={e => setReportTypeFilter(e.target.value)}
                    className={`${field} mt-1`}
                  >
                    <option value="all">All (Routine &amp; Exam)</option>
                    <option value="routine">Routine only</option>
                    <option value="exam">Exam only</option>
                  </select>
                </label>
              </div>

              <div className="mt-3">
                {reportMatchingDuties.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Included forms:
                    </span>
                    {reportMatchingDuties.map(d => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => downloadDutyForm(d)}
                        title="Click to download just this subject's form"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-700"
                      >
                        <Download className="h-3 w-3 text-indigo-500" />
                        <span>
                          {classes.get(String(d.class_id)) || d.class_id} · {d.subject}
                        </span>
                        <span className="text-[10px] font-normal uppercase text-slate-400">
                          {d.status === 'completed' ? 'done' : d.status.replace('_', ' ')}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                    No recheckings match this filter yet. Switch &ldquo;Include recheckings&rdquo;
                    to include in-progress or all assigned subjects, or pick another class.
                  </p>
                )}
              </div>
            </div>

            <div className={card}>
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Overdue assignments</h2>
                <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-200">
                  {overdue.length}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Open items whose current checking or rechecking deadline has passed.
              </p>
              <div className="mt-3 space-y-2">
                {overdue.map(duty => {
                  const prog = summarizeDutyProgress(duty, progressLogs, studentEntries);
                  return (
                    <button
                      type="button"
                      key={duty.id}
                      onClick={() => setSelected(duty.id)}
                      className="w-full rounded-xl border border-rose-200 p-3 text-left transition hover:border-rose-400 hover:bg-rose-50/40 dark:border-rose-900 dark:hover:bg-rose-950/20"
                    >
                      <div className="flex justify-between gap-3">
                        <b>
                          {classes.get(String(duty.class_id))} · {duty.subject}
                        </b>
                        <span className="text-xs font-bold text-rose-600">Due {duty.deadline}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {duty.status === 'in_progress'
                          ? `In progress (${prog.loggedItems}${duty.total_items ? `/${duty.total_items}` : ''} logged${prog.studentsNotPresent > 0 ? `, ${prog.studentsNotPresent} not present` : ''})`
                          : duty.duty_type === 'routine'
                            ? 'Awaiting recheck'
                            : 'Exam duty'}{' '}
                        · Rechecker: {staff.get(String(duty.rechecker_id))}
                      </p>
                    </button>
                  );
                })}
                {!overdue.length && (
                  <p className="py-5 text-center text-sm text-emerald-600">
                    No overdue assignments.
                  </p>
                )}
              </div>
            </div>

            <div className={card}>
              <div className="flex justify-between">
                <h2 className="font-bold">Checker quality report</h2>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="text-sm font-semibold text-indigo-600"
                >
                  Print report
                </button>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="p-2">Checker</th>
                      <th>Reviews</th>
                      <th>Unchecked</th>
                      <th>No corr.</th>
                      <th>Poor chk.</th>
                      <th>Wrong ans.</th>
                      <th>Returned</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregates.map(r => (
                      <tr key={r.id} className="border-b">
                        <td className="p-2 font-medium">{r.name}</td>
                        <td>{r.reviews}</td>
                        <td>{r.unchecked}</td>
                        <td>{r.noCorrection}</td>
                        <td className="text-amber-600">{r.poor}</td>
                        <td className="text-rose-600">{r.wrongAnswer}</td>
                        <td>{r.returned}</td>
                      </tr>
                    ))}
                    {!aggregates.length && (
                      <tr>
                        <td className="p-4 text-muted-foreground" colSpan="7">
                          No completed rechecks yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={card}>
              <h2 className="font-bold">Routine coverage queue</h2>
              <p className="text-sm text-muted-foreground">
                Least-rechecked subjects first; blank means no completed routine recheck yet.
              </p>
              <div className="mt-3 max-h-[26rem] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white text-left text-xs text-muted-foreground dark:bg-slate-950">
                    <tr className="border-b">
                      <th className="p-2">Class / subject</th>
                      <th>Rechecks</th>
                      <th>Through week</th>
                      <th>Last recheck</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coverage.map(row => (
                      <tr key={row.key} className="border-b">
                        <td className="p-2 font-medium">
                          {row.className} · {row.subject}
                        </td>
                        <td>{row.rechecks}</td>
                        <td>{row.syllabusWeek ? `Week ${row.syllabusWeek}` : '—'}</td>
                        <td
                          className={
                            row.daysSince === null || row.daysSince > 28
                              ? 'font-semibold text-rose-600'
                              : 'text-muted-foreground'
                          }
                        >
                          {row.daysSince === null ? 'Never' : `${row.daysSince} days ago`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={card}>
              <h2 className="font-bold">Class / subject heatmap</h2>
              <p className="text-sm text-muted-foreground">
                Concern score weights wrong answer ×3, poor checking ×2, unchecked ×2 and no
                correction ×1, then softens tiny samples.
              </p>
              <div className="mt-3 space-y-2">
                {heatmap.map(r => {
                  const tone =
                    r.concern >= 35
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                      : r.concern >= 15
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200';
                  return (
                    <div
                      key={`${r.className}${r.subject}`}
                      className={`rounded-lg border p-3 ${tone}`}
                    >
                      <div className="flex justify-between text-sm">
                        <b>
                          {r.className} · {r.subject}
                        </b>
                        <span className="font-bold">{r.concern}% concern</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {r.sampled} checked across {r.reviews} review{r.reviews === 1 ? '' : 's'} ·{' '}
                        {r.wrongAnswer} wrong ans. · {r.poor} poor chk. · {r.unchecked} unchecked
                      </p>
                    </div>
                  );
                })}
                {!heatmap.length && (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No reviewed subjects yet.
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* SLIDE-OVER DUTY WORKSPACE DRAWER */}
        {selectedDuty && (
          <RecheckingDutyDrawer
            duty={selectedDuty}
            progressLogs={progressLogs}
            reviews={reviews}
            studentEntries={studentEntries}
            students={catalogue.students || []}
            classes={classes}
            staff={staff}
            userId={userId}
            canManage={canManage}
            busy={busy}
            onClose={() => setSelected(null)}
            onHandover={handover}
            onLogProgress={logProgress}
            onDeleteProgressLog={deleteProgressLog}
            onSubmitReview={submitReview}
            onDownloadForm={downloadDutyForm}
          />
        )}
      </main>
    </div>
  );
}
