import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  Clock,
  Pencil,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Breadcrumbs from '../components/Breadcrumbs';
import Loader from '../components/Loader';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { useToast } from '../hooks/use-toast';
import { supabase } from '../utils/supabaseClient';
import {
  EMPLOYEE_LEAVE_STATUS_META,
  EMPLOYEE_LEAVE_TYPES,
  calculateLeaveDays,
  formatLeaveDate,
  formatLeaveDateRange,
  formatLeaveDays,
  getLeaveTypeLabel,
  isSingleDayLeaveType,
  pktToday,
  summarizeEmployeeLeaves,
} from '../utils/employeeLeaves.mjs';

const panel =
  'rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80';
const field =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-indigo-950';

function emptyForm(today) {
  return {
    leaveType: 'casual',
    startDate: today,
    endDate: today,
    startTime: '',
    endTime: '',
    reason: '',
    notes: '',
  };
}

export default function MyLeavesPage() {
  const { toast } = useToast();
  const today = pktToday();
  const currentYear = Number(today.slice(0, 4));

  const [userId, setUserId] = useState(null);
  const [requests, setRequests] = useState([]);
  const [reviewerNames, setReviewerNames] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [confirmAction, setConfirmAction] = useState(null); // { mode: 'cancel' | 'delete', item }
  const [form, setForm] = useState(() => emptyForm(today));

  const loadRequests = useCallback(
    async uid => {
      const targetUid = uid || userId;
      if (!targetUid) return;
      const { data, error } = await supabase
        .from('employee_leave_requests')
        .select('*')
        .eq('profile_id', targetUid)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const rows = data || [];
      setRequests(rows);

      const reviewerIds = [...new Set(rows.map(r => r.reviewed_by).filter(Boolean))];
      if (reviewerIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, name, email')
          .in('id', reviewerIds);
        const map = {};
        for (const p of profiles || []) {
          map[p.id] = p.name || p.email || 'Super Admin';
        }
        setReviewerNames(map);
      }
    },
    [userId]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();
        if (error) throw error;
        if (!user) throw new Error('Please sign in to access your leave requests.');
        if (!active) return;
        setUserId(user.id);
        await loadRequests(user.id);
      } catch (err) {
        if (!active) return;
        toast({
          variant: 'destructive',
          title: 'Unable to load leaves',
          description: err.message,
        });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadRequests, toast]);

  const yearSummary = useMemo(
    () => summarizeEmployeeLeaves(requests, { year: currentYear }),
    [requests, currentYear]
  );

  const visibleRequests = useMemo(
    () => requests.filter(r => statusFilter === 'all' || String(r.status) === statusFilter),
    [requests, statusFilter]
  );

  const singleDay = isSingleDayLeaveType(form.leaveType);
  const previewDays = calculateLeaveDays(
    form.leaveType,
    form.startDate,
    singleDay ? form.startDate : form.endDate
  );

  const setField = (key, value) =>
    setForm(cur => {
      const next = { ...cur, [key]: value };
      if (key === 'leaveType' && isSingleDayLeaveType(value)) {
        next.endDate = cur.startDate;
      } else if (key === 'startDate' && (singleDay || cur.endDate < value)) {
        next.endDate = value;
      }
      return next;
    });

  const resetForm = () => {
    setEditingId(null);
    setForm(emptyForm(today));
  };

  const startEdit = item => {
    setEditingId(item.id);
    setForm({
      leaveType: item.leave_type,
      startDate: item.start_date,
      endDate: item.end_date,
      startTime: item.start_time ? String(item.start_time).slice(0, 5) : '',
      endTime: item.end_time ? String(item.end_time).slice(0, 5) : '',
      reason: item.reason || '',
      notes: item.notes || '',
    });
  };

  const handleSubmit = async e => {
    e.preventDefault();
    if (saving) return;
    if (!form.startDate || previewDays <= 0 || form.reason.trim().length < 2) {
      toast({
        variant: 'destructive',
        title: 'Complete required fields',
        description: 'Select valid dates and enter a reason.',
      });
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.rpc('submit_employee_leave_request', {
        p_leave_type: form.leaveType,
        p_start_date: form.startDate,
        p_end_date: singleDay ? form.startDate : form.endDate,
        p_reason: form.reason.trim(),
        p_notes: form.notes.trim(),
        p_start_time: singleDay && form.startTime ? form.startTime : null,
        p_end_time: singleDay && form.endTime ? form.endTime : null,
        p_request_id: editingId || null,
      });
      if (error) throw error;
      toast({
        title: editingId ? 'Leave request updated' : 'Leave request submitted',
        description: editingId
          ? 'Your pending request has been updated and Super Admin has been notified.'
          : 'Super Admin has been notified to review your request.',
      });
      resetForm();
      await loadRequests(userId);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Could not save request',
        description: err.message,
      });
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction || busyAction) return;
    setBusyAction(true);
    try {
      const rpc =
        confirmAction.mode === 'cancel'
          ? 'cancel_employee_leave_request'
          : 'delete_employee_leave_request';
      const { error } = await supabase.rpc(rpc, { p_request_id: confirmAction.item.id });
      if (error) throw error;
      toast({
        title: confirmAction.mode === 'cancel' ? 'Request cancelled' : 'Request deleted',
      });
      if (editingId === confirmAction.item.id) resetForm();
      setConfirmAction(null);
      await loadRequests(userId);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Action failed',
        description: err.message,
      });
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <Navbar />
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        <Breadcrumbs
          items={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'My leaves', href: '/my-leaves' },
          ]}
        />

        <section className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Staff self-service
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              <CalendarOff className="h-7 w-7 text-indigo-600 dark:text-indigo-400" />
              My Leave Requests
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Apply for full-day, half-day, or short leave. All requests are approved or rejected
              solely by a Super Admin.
            </p>
          </div>
        </section>

        {/* Summary KPI Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: 'Pending Requests',
              value: yearSummary.pendingCount,
              icon: Clock,
              tone: 'text-amber-600 dark:text-amber-400',
            },
            {
              label: `Approved (${currentYear})`,
              value: `${yearSummary.approvedDays} d`,
              icon: CheckCircle2,
              tone: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: `Approved Requests`,
              value: yearSummary.approvedCount,
              icon: CalendarCheck2,
              tone: 'text-blue-600 dark:text-blue-400',
            },
            {
              label: `Rejected (${currentYear})`,
              value: yearSummary.rejectedCount,
              icon: CalendarClock,
              tone: 'text-rose-600 dark:text-rose-400',
            },
          ].map(card => {
            const Icon = card.icon;
            return (
              <div key={card.label} className={panel}>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {card.label}
                  </span>
                  <Icon className={`h-4 w-4 ${card.tone}`} />
                </div>
                <p className="mt-2 text-2xl font-extrabold tabular-nums">{card.value}</p>
              </div>
            );
          })}
        </section>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
          {/* Requests History */}
          <section className={`${panel} order-2 xl:order-1`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="font-bold">Leave History</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {visibleRequests.length} request{visibleRequests.length === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {['all', 'pending', 'approved', 'rejected', 'cancelled'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                      statusFilter === st
                        ? 'bg-[#282650] text-white dark:bg-indigo-600'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {visibleRequests.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No leave requests found.</p>
              ) : (
                visibleRequests.map(item => {
                  const meta =
                    EMPLOYEE_LEAVE_STATUS_META[item.status] || EMPLOYEE_LEAVE_STATUS_META.pending;
                  const canEdit = item.status === 'pending';
                  const canCancel = item.status === 'pending';
                  const canDelete = item.status === 'pending' || item.status === 'cancelled';
                  return (
                    <article
                      key={item.id}
                      className={`rounded-xl border p-4 transition ${
                        editingId === item.id
                          ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold">{getLeaveTypeLabel(item.leave_type)}</span>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${meta.badge}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {formatLeaveDateRange(item.start_date, item.end_date)} ·{' '}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {formatLeaveDays(item.total_days)}
                            </strong>
                            {item.start_time
                              ? ` · ${String(item.start_time).slice(0, 5)}${item.end_time ? `–${String(item.end_time).slice(0, 5)}` : ''}`
                              : ''}
                          </p>
                        </div>

                        {(canEdit || canCancel || canDelete) && (
                          <div className="flex shrink-0 items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                title="Edit request"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ mode: 'cancel', item })}
                                title="Cancel request"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-amber-50 hover:text-amber-700 dark:border-slate-700 dark:text-slate-300"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setConfirmAction({ mode: 'delete', item })}
                                title="Delete request"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <p className="mt-2 text-sm text-slate-800 dark:text-slate-100">
                        {item.reason}
                      </p>
                      {item.notes && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Notes: {item.notes}
                        </p>
                      )}
                      {(item.reviewed_at || item.review_notes) && (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            Super Admin review
                            {item.reviewed_by && reviewerNames[item.reviewed_by]
                              ? ` · ${reviewerNames[item.reviewed_by]}`
                              : ''}
                            {item.reviewed_at ? ` · ${formatLeaveDate(item.reviewed_at)}` : ''}
                          </span>
                          {item.review_notes && (
                            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                              {item.review_notes}
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>

          {/* Apply / Edit Form */}
          <aside className={`${panel} order-1 xl:order-2`}>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <h2 className="font-bold">
                {editingId ? 'Edit Pending Request' : 'Apply for Leave'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  <X className="h-3.5 w-3.5" /> Cancel edit
                </button>
              )}
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <label className="grid gap-1 text-xs font-semibold">
                Leave type
                <select
                  className={field}
                  value={form.leaveType}
                  onChange={e => setField('leaveType', e.target.value)}
                >
                  {EMPLOYEE_LEAVE_TYPES.map(t => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className={singleDay ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
                <label className="grid gap-1 text-xs font-semibold">
                  {singleDay ? 'Date' : 'From'}
                  <input
                    type="date"
                    className={field}
                    value={form.startDate}
                    onChange={e => setField('startDate', e.target.value)}
                    required
                  />
                </label>
                {!singleDay && (
                  <label className="grid gap-1 text-xs font-semibold">
                    To
                    <input
                      type="date"
                      className={field}
                      value={form.endDate}
                      min={form.startDate}
                      onChange={e => setField('endDate', e.target.value)}
                      required
                    />
                  </label>
                )}
              </div>

              {singleDay && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-xs font-semibold">
                    From time (optional)
                    <input
                      type="time"
                      className={field}
                      value={form.startTime}
                      onChange={e => setField('startTime', e.target.value)}
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold">
                    To time (optional)
                    <input
                      type="time"
                      className={field}
                      value={form.endTime}
                      onChange={e => setField('endTime', e.target.value)}
                    />
                  </label>
                </div>
              )}

              <div className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
                Duration: {formatLeaveDays(previewDays)}
              </div>

              <label className="grid gap-1 text-xs font-semibold">
                Reason
                <textarea
                  className={`${field} min-h-24 resize-y`}
                  value={form.reason}
                  onChange={e => setField('reason', e.target.value)}
                  placeholder="Briefly explain the reason for your leave"
                  required
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold">
                Additional notes / handover (optional)
                <textarea
                  className={`${field} min-h-16 resize-y`}
                  value={form.notes}
                  onChange={e => setField('notes', e.target.value)}
                  placeholder="Substitute teacher or class handover details"
                />
              </label>

              <Button
                type="submit"
                disabled={saving}
                className="w-full bg-[#282650] text-white hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                <Send className="mr-2 h-4 w-4" />
                {saving ? 'Submitting…' : editingId ? 'Update Request' : 'Submit for Approval'}
              </Button>
            </form>
          </aside>
        </div>
      </main>

      <Dialog
        open={Boolean(confirmAction)}
        onOpenChange={open => !open && !busyAction && setConfirmAction(null)}
      >
        <DialogContent className="z-[110] max-w-md rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>
              {confirmAction?.mode === 'cancel' ? 'Cancel leave request?' : 'Delete leave request?'}
            </DialogTitle>
            <DialogDescription>
              {confirmAction &&
                `${getLeaveTypeLabel(confirmAction.item.leave_type)} · ${formatLeaveDateRange(
                  confirmAction.item.start_date,
                  confirmAction.item.end_date
                )}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busyAction}
              onClick={() => setConfirmAction(null)}
            >
              Back
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busyAction}
              onClick={executeConfirmAction}
            >
              {busyAction
                ? 'Processing…'
                : confirmAction?.mode === 'cancel'
                  ? 'Cancel request'
                  : 'Delete request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
