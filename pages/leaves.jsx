import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import {
  CalendarDays,
  Clock3,
  FileText,
  Pencil,
  Search,
  Send,
  Trash2,
  UserRoundCheck,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Breadcrumbs from '../components/Breadcrumbs';
import Loader from '../components/Loader';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Button } from '../components/ui/button';
import { supabase } from '../utils/supabaseClient';
import { getClassAccess } from '../utils/classAccess';
import {
  formatKarachiTime,
  formatLeaveMessageFeedback,
  summarizeLeaveMessages,
  toKarachiTimeInput,
} from '../utils/studentLeaves.mjs';
import { useToast } from '../hooks/use-toast';

const pktDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

const pktNowTime = () =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());

const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:bg-slate-900 dark:focus:ring-blue-950';
const panel =
  'rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950';

function emptyForm(today) {
  return {
    studentId: '',
    startDate: today,
    endDate: today,
    reason: '',
    application: '',
    status: 'approved',
    leftAt: pktNowTime(),
    notes: '',
  };
}

export default function LeavesPage() {
  const router = useRouter();
  const { toast } = useToast();
  const today = pktDate();
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [students, setStudents] = useState([]);
  const [applications, setApplications] = useState([]);
  const [shortLeaves, setShortLeaves] = useState([]);
  const [leaveMessages, setLeaveMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState('leave');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // { kind: 'leave' | 'short', id, studentId, studentName }
  const [deleteTarget, setDeleteTarget] = useState(null); // { kind: 'leave' | 'short', item, queuedCount }
  const [form, setForm] = useState(() => emptyForm(today));

  async function loadSetup() {
    setLoading(true);
    try {
      const roleAccess = await getClassAccess();
      if (!['admin', 'superadmin', 'teacher'].includes(roleAccess.role)) {
        throw Error('Staff access is required.');
      }
      let query = supabase.from('classes').select('id,name').order('id');
      if (roleAccess.role === 'teacher') {
        if (!roleAccess.classIds.length) query = null;
        else query = query.in('id', roleAccess.classIds);
      }
      const result = query ? await query : { data: [], error: null };
      if (result.error) throw result.error;
      const list = result.data || [];
      setClasses(list);
      const requested = typeof router.query.classId === 'string' ? router.query.classId : '';
      const matched = list.find(c => String(c.id) === String(requested));
      setClassId(String(matched?.id || list[0]?.id || ''));
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Unable to load leave desk',
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!router.isReady) return;
    void loadSetup();
  }, [router.isReady]);

  async function loadClassData() {
    if (!classId) {
      setStudents([]);
      setApplications([]);
      setShortLeaves([]);
      setLeaveMessages([]);
      return;
    }
    try {
      const [studentResult, applicationsResult, shortResult, messagesResult] = await Promise.all([
        supabase
          .from('active_students')
          .select('studentid,name,fathername')
          .eq('class_id', classId)
          .order('name'),
        supabase
          .from('student_leave_applications')
          .select('*')
          .eq('class_id', classId)
          .order('start_date', { ascending: false })
          .limit(100),
        supabase
          .from('student_short_leaves')
          .select('*')
          .eq('class_id', classId)
          .order('leave_date', { ascending: false })
          .limit(100),
        supabase
          .from('messages')
          .select('id,student_id,sent,leave_application_id,short_leave_id')
          .eq('class_id', classId)
          .eq('type', 'notice')
          .or('leave_application_id.not.is.null,short_leave_id.not.is.null'),
      ]);
      for (const result of [studentResult, applicationsResult, shortResult, messagesResult]) {
        if (result.error) throw result.error;
      }
      setStudents(studentResult.data || []);
      setApplications(applicationsResult.data || []);
      setShortLeaves(shortResult.data || []);
      setLeaveMessages(messagesResult.data || []);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Unable to load class leave records',
        description: error.message,
      });
    }
  }

  useEffect(() => {
    void loadClassData();
  }, [classId]);

  const messageCounts = useMemo(() => summarizeLeaveMessages(leaveMessages), [leaveMessages]);

  const visibleStudents = useMemo(
    () =>
      students.filter(student =>
        `${student.name} ${student.fathername} ${student.studentid}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ),
    [students, search]
  );

  const studentName = id => students.find(student => student.studentid === id)?.name || id;
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));

  function cancelEdit() {
    setEditing(null);
    setForm(emptyForm(today));
  }

  function startEditLeave(item) {
    setTab('leave');
    setEditing({
      kind: 'leave',
      id: item.id,
      studentId: item.student_id,
      studentName: studentName(item.student_id),
    });
    setForm({
      studentId: item.student_id,
      startDate: item.start_date,
      endDate: item.end_date,
      reason: item.reason || '',
      application: item.application_text || '',
      status: item.status || 'approved',
      leftAt: pktNowTime(),
      notes: '',
    });
  }

  function startEditShort(item) {
    setTab('short');
    setEditing({
      kind: 'short',
      id: item.id,
      studentId: item.student_id,
      studentName: studentName(item.student_id),
    });
    setForm({
      studentId: item.student_id,
      startDate: item.leave_date,
      endDate: item.leave_date,
      reason: item.reason || '',
      application: '',
      status: 'approved',
      leftAt: toKarachiTimeInput(item.left_at),
      notes: item.notes || '',
    });
  }

  async function save() {
    if (saving) return;
    if (!form.studentId || !form.reason.trim()) {
      return toast({
        variant: 'destructive',
        title: 'Complete the required fields',
        description: 'Select a student and enter the reason.',
      });
    }
    setSaving(true);
    try {
      const isEditingLeave = editing?.kind === 'leave';
      const isEditingShort = editing?.kind === 'short';
      const rpc = tab === 'leave' ? 'save_student_leave' : 'save_student_short_leave';
      const args =
        tab === 'leave'
          ? {
              p_student_id: form.studentId,
              p_start_date: form.startDate,
              p_end_date: form.endDate,
              p_reason: form.reason,
              p_application_text: form.application,
              p_status: form.status,
              p_application_id: isEditingLeave ? editing.id : null,
            }
          : {
              p_student_id: form.studentId,
              p_leave_date: form.startDate,
              p_left_at: form.leftAt,
              p_reason: form.reason,
              p_notes: form.notes,
              p_id: isEditingShort ? editing.id : null,
            };
      const { data, error } = await supabase.rpc(rpc, args);
      if (error) throw error;
      const title =
        tab === 'leave'
          ? isEditingLeave
            ? 'Leave updated'
            : 'Leave saved'
          : isEditingShort
            ? 'Short leave updated'
            : 'Short leave saved';
      toast({
        title,
        description: formatLeaveMessageFeedback(
          data,
          isEditingLeave || isEditingShort ? 'Record updated.' : 'Record saved.'
        ),
      });
      cancelEdit();
      await loadClassData();
    } catch (error) {
      toast({ variant: 'destructive', title: 'Could not save', description: error.message });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const rpc =
        deleteTarget.kind === 'leave' ? 'delete_student_leave' : 'delete_student_short_leave';
      const args =
        deleteTarget.kind === 'leave'
          ? { p_application_id: deleteTarget.item.id }
          : { p_id: deleteTarget.item.id };
      const { data, error } = await supabase.rpc(rpc, args);
      if (error) throw error;
      toast({
        title: deleteTarget.kind === 'leave' ? 'Leave deleted' : 'Short leave deleted',
        description: formatLeaveMessageFeedback(data, 'Record deleted.'),
      });
      if (editing?.id === deleteTarget.item.id) {
        cancelEdit();
      }
      setDeleteTarget(null);
      await loadClassData();
    } catch (error) {
      toast({ variant: 'destructive', title: 'Could not delete', description: error.message });
    } finally {
      setDeleting(false);
    }
  }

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

  const className = classes.find(item => String(item.id) === String(classId))?.name;
  const studentMissingInActive =
    editing &&
    form.studentId &&
    !visibleStudents.some(s => String(s.studentid) === String(form.studentId));

  return (
    <div className="min-h-screen bg-slate-50 pb-12 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl space-y-5 px-4 pb-10 pt-24 sm:px-6">
        <Breadcrumbs
          items={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Leave desk', href: '/leaves' },
          ]}
        />
        <section className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-medium text-blue-600 dark:text-blue-300">Student welfare</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">Leave desk</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Record, alter, or delete full-day leaves and short-leave notices while keeping queued
              parent messages updated.
            </p>
          </div>
          <label className="grid gap-1 text-sm font-semibold">
            Class
            <select
              className={`${field} min-w-[240px]`}
              value={classId}
              onChange={e => {
                setClassId(e.target.value);
                cancelEdit();
              }}
            >
              {!classes.length && <option value="">No assigned classes</option>}
              {classes.map(item => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </section>

        {!classId ? (
          <section className={panel}>
            <p className="text-sm text-muted-foreground">
              You do not have an assigned class for leave management.
            </p>
          </section>
        ) : (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
            <section className={`${panel} order-2 xl:order-1`}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div>
                  <h2 className="font-bold">Recent leave activity</h2>
                  <p className="text-sm text-muted-foreground">
                    {className} · applications and early departures
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-200">
                  {applications.length + shortLeaves.length} records
                </span>
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {applications.map(item => {
                  const counts = messageCounts.byApplicationId[item.id] || {
                    queuedCount: 0,
                    sentCount: 0,
                  };
                  const isBeingEdited = editing?.kind === 'leave' && editing.id === item.id;
                  return (
                    <article
                      className={`rounded-lg border p-3 transition-colors ${
                        isBeingEdited
                          ? 'border-blue-500 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                      key={item.id}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 gap-2">
                          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{studentName(item.student_id)}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.start_date}
                              {item.start_date !== item.end_date
                                ? ` to ${item.end_date}`
                                : ''} · <span className="capitalize">{item.status}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditLeave(item)}
                            title="Edit leave"
                            aria-label={`Edit leave for ${studentName(item.student_id)}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-blue-950"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'leave',
                                item,
                                queuedCount: counts.queuedCount,
                              })
                            }
                            title="Delete leave"
                            aria-label={`Delete leave for ${studentName(item.student_id)}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-red-950"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 text-sm">{item.reason}</p>
                      {item.application_text && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Application: {item.application_text}
                        </p>
                      )}
                      {(counts.queuedCount > 0 || counts.sentCount > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {counts.queuedCount > 0 && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {counts.queuedCount} queued notice
                              {counts.queuedCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {counts.sentCount > 0 && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {counts.sentCount} sent
                            </span>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}

                {shortLeaves.map(item => {
                  const counts = messageCounts.byShortLeaveId[item.id] || {
                    queuedCount: 0,
                    sentCount: 0,
                  };
                  const isBeingEdited = editing?.kind === 'short' && editing.id === item.id;
                  return (
                    <article
                      className={`rounded-lg border p-3 transition-colors ${
                        isBeingEdited
                          ? 'border-amber-500 bg-amber-50/70 dark:border-amber-500 dark:bg-amber-950/40'
                          : 'border-amber-200 bg-amber-50/30 dark:border-amber-900 dark:bg-amber-950/20'
                      }`}
                      key={item.id}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 gap-2">
                          <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{studentName(item.student_id)}</p>
                            <p className="text-xs text-muted-foreground">
                              Short leave · {item.leave_date} · {formatKarachiTime(item.left_at)}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditShort(item)}
                            title="Edit short leave"
                            aria-label={`Edit short leave for ${studentName(item.student_id)}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-200 bg-white/80 text-slate-600 hover:border-amber-400 hover:text-amber-800 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'short',
                                item,
                                queuedCount: counts.queuedCount,
                              })
                            }
                            title="Delete short leave"
                            aria-label={`Delete short leave for ${studentName(item.student_id)}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-200 bg-white/80 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-2 text-sm">{item.reason}</p>
                      {item.notes && (
                        <p className="mt-1 text-xs text-muted-foreground">Notes: {item.notes}</p>
                      )}
                      {(counts.queuedCount > 0 || counts.sentCount > 0) && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {counts.queuedCount > 0 && (
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {counts.queuedCount} queued notice
                              {counts.queuedCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {counts.sentCount > 0 && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {counts.sentCount} sent
                            </span>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}

                {!applications.length && !shortLeaves.length && (
                  <p className="py-8 text-center text-sm text-muted-foreground lg:col-span-2">
                    No leave activity has been recorded for this class.
                  </p>
                )}
              </div>
            </section>

            <aside className={`${panel} order-1 xl:order-2`}>
              <div className="flex rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    if (editing && editing.kind !== 'leave') cancelEdit();
                    setTab('leave');
                  }}
                  className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold ${
                    tab === 'leave'
                      ? 'bg-white shadow-sm dark:bg-slate-800'
                      : 'text-muted-foreground'
                  }`}
                >
                  <FileText className="mr-1 inline h-4 w-4" />
                  Full-day leave
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (editing && editing.kind !== 'short') cancelEdit();
                    setTab('short');
                  }}
                  className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold ${
                    tab === 'short'
                      ? 'bg-white shadow-sm dark:bg-slate-800'
                      : 'text-muted-foreground'
                  }`}
                >
                  <Clock3 className="mr-1 inline h-4 w-4" />
                  Short leave
                </button>
              </div>

              {editing && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-100">
                  <span className="font-semibold">
                    Editing {editing.kind === 'leave' ? 'leave' : 'short leave'} ·{' '}
                    {editing.studentName}
                  </span>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                </div>
              )}

              <div className="mt-4 space-y-3">
                {!editing && (
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <input
                      className={`${field} pl-9`}
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                      placeholder="Find a student"
                    />
                  </div>
                )}

                <label className="grid gap-1 text-sm font-semibold">
                  Student
                  <select
                    className={field}
                    value={form.studentId}
                    disabled={Boolean(editing)}
                    onChange={e => set('studentId', e.target.value)}
                  >
                    <option value="">Select student</option>
                    {studentMissingInActive && (
                      <option value={form.studentId}>
                        {editing.studentName} · {form.studentId}
                      </option>
                    )}
                    {visibleStudents.map(student => (
                      <option key={student.studentid} value={student.studentid}>
                        {student.name} · {student.studentid}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-sm font-semibold">
                    {tab === 'leave' ? 'From' : 'Date'}
                    <input
                      className={field}
                      type="date"
                      value={form.startDate}
                      onChange={e => set('startDate', e.target.value)}
                    />
                  </label>
                  {tab === 'leave' ? (
                    <label className="grid gap-1 text-sm font-semibold">
                      To
                      <input
                        className={field}
                        type="date"
                        value={form.endDate}
                        onChange={e => set('endDate', e.target.value)}
                      />
                    </label>
                  ) : (
                    <label className="grid gap-1 text-sm font-semibold">
                      Left at
                      <input
                        className={field}
                        type="time"
                        value={form.leftAt}
                        onChange={e => set('leftAt', e.target.value)}
                      />
                    </label>
                  )}
                </div>

                {tab === 'leave' && (
                  <label className="grid gap-1 text-sm font-semibold">
                    Status
                    <select
                      className={field}
                      value={form.status}
                      onChange={e => set('status', e.target.value)}
                    >
                      <option value="approved">Approved leave</option>
                      <option value="pending">Pending application</option>
                      <option value="rejected">Rejected</option>
                      {editing?.kind === 'leave' && <option value="cancelled">Cancelled</option>}
                    </select>
                  </label>
                )}

                <label className="grid gap-1 text-sm font-semibold">
                  Reason
                  <textarea
                    className={`${field} min-h-20 resize-y`}
                    value={form.reason}
                    onChange={e => set('reason', e.target.value)}
                    placeholder="Reason for leave"
                  />
                </label>

                <label className="grid gap-1 text-sm font-semibold">
                  {tab === 'leave'
                    ? 'Application details (optional)'
                    : 'Additional notes (optional)'}
                  <textarea
                    className={`${field} min-h-16 resize-y`}
                    value={tab === 'leave' ? form.application : form.notes}
                    onChange={e => set(tab === 'leave' ? 'application' : 'notes', e.target.value)}
                    placeholder="Supporting details"
                  />
                </label>

                <button
                  type="button"
                  disabled={saving}
                  onClick={save}
                  className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Send className="mr-2 h-4 w-4" />
                  {saving
                    ? 'Saving…'
                    : editing
                      ? 'Update & sync queued messages'
                      : tab === 'leave'
                        ? 'Save leave application'
                        : 'Save & queue parent notice'}
                </button>

                {tab === 'leave' && (
                  <p className="text-xs text-muted-foreground">
                    <UserRoundCheck className="mr-1 inline h-3.5 w-3.5" />
                    Approved leave is visible in attendance. Editing or deleting updates unsent
                    queued parent notices automatically.
                  </p>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={open => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <DialogContent className="z-[110] max-w-md rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>
              {deleteTarget?.kind === 'leave'
                ? 'Delete leave application?'
                : 'Delete short leave record?'}
            </DialogTitle>
            <DialogDescription>
              {deleteTarget && (
                <>
                  {studentName(deleteTarget.item.student_id)} ·{' '}
                  {deleteTarget.kind === 'leave'
                    ? `${deleteTarget.item.start_date}${
                        deleteTarget.item.start_date !== deleteTarget.item.end_date
                          ? ` to ${deleteTarget.item.end_date}`
                          : ''
                      }`
                    : `${deleteTarget.item.leave_date} (${formatKarachiTime(deleteTarget.item.left_at)})`}
                  .
                  {deleteTarget.queuedCount > 0
                    ? ` ${deleteTarget.queuedCount} unsent queued parent notice${
                        deleteTarget.queuedCount === 1 ? '' : 's'
                      } will also be removed.`
                    : ' Any unsent queued parent notices for this record will also be removed.'}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={deleting} onClick={confirmDelete}>
              {deleting ? 'Deleting…' : 'Delete & remove queued notices'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
