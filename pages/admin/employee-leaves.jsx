import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Download,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import Breadcrumbs from '../../components/Breadcrumbs';
import Loader from '../../components/Loader';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { useToast } from '../../hooks/use-toast';
import { useSchoolSession } from '../../utils/schoolSession';
import { supabase } from '../../utils/supabaseClient';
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
} from '../../utils/employeeLeaves.mjs';

const panel =
  'rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/80';
const field =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-indigo-950';
const thCls =
  'px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap';
const tdCls = 'px-3 py-2.5 text-sm text-slate-700 dark:text-slate-200 whitespace-nowrap';

function csvCell(v) {
  return `"${String(v ?? '').replaceAll('"', '""')}"`;
}

export default function AdminEmployeeLeavesPage() {
  const { access, loading: sessionLoading } = useSchoolSession();
  const { toast } = useToast();
  const today = pktToday();
  const currentYear = Number(today.slice(0, 4));
  const isSuperAdmin = access?.role === 'superadmin';

  const [profiles, setProfiles] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('requests'); // 'requests' | 'balances'
  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [employeeFilter, setEmployeeFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState(String(currentYear));
  const [search, setSearch] = useState('');

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState(null); // { item, decision }
  const [reviewNotes, setReviewNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Add on behalf modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    profileId: '',
    leaveType: 'casual',
    startDate: today,
    endDate: today,
    startTime: '',
    endTime: '',
    reason: '',
    notes: '',
    autoApprove: true,
  });

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [profRes, reqRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, name, email, role, mobilenumber, is_active')
          .order('name'),
        supabase
          .from('employee_leave_requests')
          .select('*')
          .order('created_at', { ascending: false }),
      ]);
      if (profRes.error) throw profRes.error;
      if (reqRes.error) throw reqRes.error;
      setProfiles(profRes.data || []);
      setRequests(reqRes.data || []);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Failed to load employee leaves',
        description: err.message,
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (!sessionLoading && isSuperAdmin) {
      void loadData();
    }
  }, [sessionLoading, isSuperAdmin, loadData]);

  const profileMap = useMemo(() => {
    const map = new Map();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [profiles]);

  const empName = id => {
    const p = profileMap.get(id);
    return p?.name || p?.email || 'Unknown staff';
  };

  const yearRequests = useMemo(
    () =>
      yearFilter === 'all'
        ? requests
        : requests.filter(r => String(r.start_date || '').slice(0, 4) === yearFilter),
    [requests, yearFilter]
  );

  const summary = useMemo(() => summarizeEmployeeLeaves(yearRequests), [yearRequests]);

  const onLeaveToday = useMemo(
    () =>
      requests.filter(r => r.status === 'approved' && r.start_date <= today && r.end_date >= today),
    [requests, today]
  );

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearRequests.filter(r => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (typeFilter !== 'all' && r.leave_type !== typeFilter) return false;
      if (employeeFilter !== 'all' && r.profile_id !== employeeFilter) return false;
      if (!q) return true;
      const p = profileMap.get(r.profile_id);
      return `${p?.name || ''} ${p?.email || ''} ${p?.role || ''} ${r.reason || ''} ${r.leave_type || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [yearRequests, statusFilter, typeFilter, employeeFilter, search, profileMap]);

  const employeeBalances = useMemo(() => {
    const activeStaff = profiles.filter(p => p.is_active !== false);
    const byProfile = new Map();
    for (const p of activeStaff) {
      byProfile.set(p.id, { profile: p, list: [] });
    }
    for (const r of yearRequests) {
      if (!byProfile.has(r.profile_id)) {
        const p = profileMap.get(r.profile_id) || {
          id: r.profile_id,
          name: 'Inactive staff',
          role: '',
        };
        byProfile.set(r.profile_id, { profile: p, list: [] });
      }
      byProfile.get(r.profile_id).list.push(r);
    }
    const q = search.trim().toLowerCase();
    return Array.from(byProfile.values())
      .map(({ profile, list }) => ({
        profile,
        ...summarizeEmployeeLeaves(list),
      }))
      .filter(row =>
        !q
          ? true
          : `${row.profile.name || ''} ${row.profile.email || ''} ${row.profile.role || ''}`
              .toLowerCase()
              .includes(q)
      )
      .sort(
        (a, b) =>
          b.approvedDays - a.approvedDays ||
          (a.profile.name || '').localeCompare(b.profile.name || '')
      );
  }, [profiles, yearRequests, profileMap, search]);

  const yearOptions = useMemo(() => {
    const years = new Set([String(currentYear), String(currentYear - 1), String(currentYear + 1)]);
    for (const r of requests) {
      if (r.start_date) years.add(String(r.start_date).slice(0, 4));
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [requests, currentYear]);

  const openReview = (item, decision) => {
    setReviewTarget({ item, decision });
    setReviewNotes(item.review_notes || '');
  };

  const submitReview = async () => {
    if (!reviewTarget || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('review_employee_leave_request', {
        p_request_id: reviewTarget.item.id,
        p_decision: reviewTarget.decision,
        p_review_notes: reviewNotes.trim(),
      });
      if (error) throw error;
      toast({
        title: reviewTarget.decision === 'approved' ? 'Leave approved' : 'Leave rejected',
        description: `${empName(reviewTarget.item.profile_id)} has been notified (if mobile is on file).`,
      });
      setReviewTarget(null);
      await loadData();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Review failed', description: err.message });
    } finally {
      setBusy(false);
    }
  };

  const submitOnBehalf = async e => {
    e.preventDefault();
    if (busy) return;
    if (!createForm.profileId || createForm.reason.trim().length < 2) {
      toast({
        variant: 'destructive',
        title: 'Complete required fields',
        description: 'Select an employee and enter a reason.',
      });
      return;
    }
    setBusy(true);
    try {
      const single = isSingleDayLeaveType(createForm.leaveType);
      const { error } = await supabase.rpc('submit_employee_leave_request', {
        p_leave_type: createForm.leaveType,
        p_start_date: createForm.startDate,
        p_end_date: single ? createForm.startDate : createForm.endDate,
        p_reason: createForm.reason.trim(),
        p_notes: createForm.notes.trim(),
        p_start_time: single && createForm.startTime ? createForm.startTime : null,
        p_end_time: single && createForm.endTime ? createForm.endTime : null,
        p_profile_id: createForm.profileId,
        p_auto_approve: createForm.autoApprove,
      });
      if (error) throw error;
      toast({
        title: createForm.autoApprove ? 'Leave recorded & approved' : 'Leave request created',
      });
      setCreateOpen(false);
      setCreateForm({
        profileId: '',
        leaveType: 'casual',
        startDate: today,
        endDate: today,
        startTime: '',
        endTime: '',
        reason: '',
        notes: '',
        autoApprove: true,
      });
      await loadData();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Could not create leave', description: err.message });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('delete_employee_leave_request', {
        p_request_id: deleteTarget.id,
      });
      if (error) throw error;
      toast({ title: 'Leave record deleted' });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Delete failed', description: err.message });
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const header = [
      'Employee',
      'Role',
      'Leave Type',
      'Start Date',
      'End Date',
      'Days',
      'Status',
      'Reason',
      'Reviewed By',
      'Review Notes',
    ];
    const rows = filteredRequests.map(r => [
      empName(r.profile_id),
      profileMap.get(r.profile_id)?.role || '',
      getLeaveTypeLabel(r.leave_type),
      r.start_date,
      r.end_date,
      r.total_days,
      r.status,
      r.reason,
      r.reviewed_by ? empName(r.reviewed_by) : '',
      r.review_notes || '',
    ]);
    const csv = [header, ...rows].map(row => row.map(csvCell).join(',')).join('\n');
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `employee-leaves-${yearFilter}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <Navbar />
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader />
        </div>
      </div>
    );
  }

  if (!isSuperAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
        <Navbar />
        <main className="mx-auto max-w-2xl px-4 py-20 text-center">
          <div className={`${panel} p-8`}>
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
            <h1 className="mt-4 text-xl font-bold">Super Admin Access Required</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Only super administrators can review, approve, or reject employee leave requests.
            </p>
            <div className="mt-6 flex justify-center gap-2">
              <Link
                href="/my-leaves"
                className="rounded-lg bg-[#282650] px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-900"
              >
                Go to My Leaves
              </Link>
              <Link
                href={access?.role === 'admin' ? '/admin' : '/dashboard'}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700"
              >
                Dashboard
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const createSingleDay = isSingleDayLeaveType(createForm.leaveType);
  const createPreviewDays = calculateLeaveDays(
    createForm.leaveType,
    createForm.startDate,
    createSingleDay ? createForm.startDate : createForm.endDate
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6">
        <Breadcrumbs
          items={[
            { label: 'Admin', href: '/admin' },
            { label: 'Employee leaves', href: '/admin/employee-leaves' },
          ]}
        />

        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Super Admin HR Control
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              <CalendarCheck2 className="h-7 w-7 text-[#282650] dark:text-indigo-400" />
              Employee Leave Management
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Review, approve, or reject staff leave requests. Notifications are queued
              automatically for superadmins on request and employees on decision.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={exportCsv}
              disabled={!filteredRequests.length}
            >
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
            <Button type="button" variant="outline" onClick={loadData} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="bg-[#282650] text-white hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <Plus className="mr-2 h-4 w-4" /> Record Leave
            </Button>
          </div>
        </section>

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: 'Pending Review',
              value: summary.pendingCount,
              tone: 'text-amber-600 dark:text-amber-400',
            },
            {
              label: 'Approved',
              value: summary.approvedCount,
              tone: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: 'Rejected',
              value: summary.rejectedCount,
              tone: 'text-rose-600 dark:text-rose-400',
            },
            {
              label: 'On Leave Today',
              value: onLeaveToday.length,
              tone: 'text-indigo-600 dark:text-indigo-400',
            },
            {
              label: 'Approved Days',
              value: summary.approvedDays,
              tone: 'text-blue-600 dark:text-blue-400',
            },
            {
              label: 'Total Requests',
              value: yearRequests.length,
              tone: 'text-slate-700 dark:text-slate-200',
            },
          ].map(card => (
            <div key={card.label} className={`${panel} p-4`}>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {card.label}
              </p>
              <p className={`mt-1.5 text-2xl font-extrabold tabular-nums ${card.tone}`}>
                {card.value}
              </p>
            </div>
          ))}
        </section>

        {onLeaveToday.length > 0 && (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-sm text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100">
            <strong className="mr-2">On leave today ({formatLeaveDate(today)}):</strong>
            {onLeaveToday
              .map(r => `${empName(r.profile_id)} (${getLeaveTypeLabel(r.leave_type)})`)
              .join(' · ')}
          </section>
        )}

        {/* View Toggle & Filters */}
        <section className={`${panel} space-y-3 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('requests')}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === 'requests'
                    ? 'bg-white shadow-sm dark:bg-slate-900'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Leave Requests ({filteredRequests.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('balances')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  viewMode === 'balances'
                    ? 'bg-white shadow-sm dark:bg-slate-900'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> Employee Summary
              </button>
            </div>

            {viewMode === 'requests' && (
              <div className="flex flex-wrap gap-1">
                {['pending', 'approved', 'rejected', 'cancelled', 'all'].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                      statusFilter === st
                        ? 'bg-[#282650] text-white dark:bg-indigo-600'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {st}
                    {st === 'pending' && summary.pendingCount > 0
                      ? ` (${summary.pendingCount})`
                      : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className={`${field} pl-8`}
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search employee or reason"
              />
            </div>
            <select
              className={field}
              value={yearFilter}
              onChange={e => setYearFilter(e.target.value)}
            >
              <option value="all">All years</option>
              {yearOptions.map(y => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            {viewMode === 'requests' && (
              <>
                <select
                  className={field}
                  value={typeFilter}
                  onChange={e => setTypeFilter(e.target.value)}
                >
                  <option value="all">All leave types</option>
                  {EMPLOYEE_LEAVE_TYPES.map(t => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  className={field}
                  value={employeeFilter}
                  onChange={e => setEmployeeFilter(e.target.value)}
                >
                  <option value="all">All employees</option>
                  {profiles.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name || p.email} ({p.role})
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </section>

        {loading ? (
          <div className={`${panel} flex justify-center py-14`}>
            <Loader />
          </div>
        ) : viewMode === 'requests' ? (
          <section className={`${panel} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70">
                  <tr>
                    <th className={thCls}>Employee</th>
                    <th className={thCls}>Type</th>
                    <th className={thCls}>Dates</th>
                    <th className={`${thCls} text-right`}>Duration</th>
                    <th className={thCls}>Status</th>
                    <th className={thCls}>Reason</th>
                    <th className={`${thCls} text-right`}>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-sm text-slate-500">
                        No leave requests match these filters.
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map(item => {
                      const p = profileMap.get(item.profile_id);
                      const meta =
                        EMPLOYEE_LEAVE_STATUS_META[item.status] ||
                        EMPLOYEE_LEAVE_STATUS_META.pending;
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                        >
                          <td className={tdCls}>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {empName(item.profile_id)}
                            </p>
                            <p className="text-[11px] capitalize text-slate-500">
                              {p?.role || 'staff'}
                            </p>
                          </td>
                          <td className={tdCls}>{getLeaveTypeLabel(item.leave_type)}</td>
                          <td className={`${tdCls} text-xs`}>
                            {formatLeaveDateRange(item.start_date, item.end_date)}
                            {item.start_time && (
                              <span className="block text-slate-500">
                                {String(item.start_time).slice(0, 5)}
                                {item.end_time ? `–${String(item.end_time).slice(0, 5)}` : ''}
                              </span>
                            )}
                          </td>
                          <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                            {formatLeaveDays(item.total_days)}
                          </td>
                          <td className={tdCls}>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${meta.badge}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="max-w-xs px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                            <p className="line-clamp-2">{item.reason}</p>
                            {item.review_notes && (
                              <p className="mt-0.5 text-[11px] italic text-slate-500">
                                Review: {item.review_notes}
                              </p>
                            )}
                          </td>
                          <td className={`${tdCls} text-right`}>
                            <div className="inline-flex items-center gap-1">
                              {item.status !== 'approved' && item.status !== 'cancelled' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => openReview(item, 'approved')}
                                  className="h-7 bg-emerald-600 px-2.5 text-xs text-white hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                                </Button>
                              )}
                              {item.status !== 'rejected' && item.status !== 'cancelled' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openReview(item, 'rejected')}
                                  className="h-7 border-rose-200 px-2.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                                >
                                  <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                                </Button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                title="Delete record"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className={`${panel} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-800/70">
                  <tr>
                    <th className={thCls}>Employee</th>
                    <th className={thCls}>Role</th>
                    <th className={`${thCls} text-right`}>Pending</th>
                    <th className={`${thCls} text-right`}>Approved Days</th>
                    <th className={`${thCls} text-right`}>Approved</th>
                    <th className={`${thCls} text-right`}>Rejected</th>
                    <th className={`${thCls} text-right`}>Casual</th>
                    <th className={`${thCls} text-right`}>Sick</th>
                    <th className={`${thCls} text-right`}>Half/Short</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {employeeBalances.map(row => (
                    <tr key={row.profile.id}>
                      <td className={`${tdCls} font-semibold`}>
                        {row.profile.name || row.profile.email}
                      </td>
                      <td className={`${tdCls} text-xs capitalize text-slate-500`}>
                        {row.profile.role}
                      </td>
                      <td className={`${tdCls} text-right tabular-nums`}>
                        {row.pendingCount > 0 ? (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                            <Clock className="h-3 w-3" /> {row.pendingCount}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td className={`${tdCls} text-right font-bold tabular-nums`}>
                        {row.approvedDays}
                      </td>
                      <td
                        className={`${tdCls} text-right tabular-nums text-emerald-700 dark:text-emerald-400`}
                      >
                        {row.approvedCount}
                      </td>
                      <td
                        className={`${tdCls} text-right tabular-nums text-rose-700 dark:text-rose-400`}
                      >
                        {row.rejectedCount}
                      </td>
                      <td className={`${tdCls} text-right tabular-nums`}>
                        {row.byType.casual || 0}
                      </td>
                      <td className={`${tdCls} text-right tabular-nums`}>{row.byType.sick || 0}</td>
                      <td className={`${tdCls} text-right tabular-nums`}>
                        {(row.byType.half_day || 0) + (row.byType.short_leave || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* Approve / Reject Modal */}
      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={open => !open && !busy && setReviewTarget(null)}
      >
        <DialogContent className="z-[110] max-w-md rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {reviewTarget && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {reviewTarget.decision === 'approved'
                    ? 'Approve Leave Request'
                    : 'Reject Leave Request'}
                </DialogTitle>
                <DialogDescription>
                  {empName(reviewTarget.item.profile_id)} ·{' '}
                  {getLeaveTypeLabel(reviewTarget.item.leave_type)} ·{' '}
                  {formatLeaveDateRange(reviewTarget.item.start_date, reviewTarget.item.end_date)} (
                  {formatLeaveDays(reviewTarget.item.total_days)})
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <label className="grid gap-1 text-xs font-semibold">
                  Remarks / Notes to employee (optional)
                  <textarea
                    className="min-h-20 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    value={reviewNotes}
                    onChange={e => setReviewNotes(e.target.value)}
                    placeholder="Add approval conditions or rejection reason"
                  />
                </label>
              </div>
              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setReviewTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={submitReview}
                  className={
                    reviewTarget.decision === 'approved'
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }
                >
                  {busy
                    ? 'Saving…'
                    : reviewTarget.decision === 'approved'
                      ? 'Confirm Approval'
                      : 'Confirm Rejection'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Record Leave on Behalf of Employee */}
      <Dialog open={createOpen} onOpenChange={open => !open && !busy && setCreateOpen(false)}>
        <DialogContent className="z-[110] max-w-lg rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>Record Employee Leave</DialogTitle>
            <DialogDescription>
              Log a leave directly on behalf of an employee (e.g., phone or emergency leave).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitOnBehalf} className="space-y-3">
            <label className="grid gap-1 text-xs font-semibold">
              Employee
              <select
                className={field}
                required
                value={createForm.profileId}
                onChange={e => setCreateForm(c => ({ ...c, profileId: e.target.value }))}
              >
                <option value="">Select employee</option>
                {profiles
                  .filter(p => p.is_active !== false)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name || p.email} ({p.role})
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Leave type
              <select
                className={field}
                value={createForm.leaveType}
                onChange={e => {
                  const type = e.target.value;
                  setCreateForm(c => ({
                    ...c,
                    leaveType: type,
                    endDate: isSingleDayLeaveType(type) ? c.startDate : c.endDate,
                  }));
                }}
              >
                {EMPLOYEE_LEAVE_TYPES.map(t => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <div className={createSingleDay ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-2 gap-3'}>
              <label className="grid gap-1 text-xs font-semibold">
                {createSingleDay ? 'Date' : 'From'}
                <input
                  type="date"
                  required
                  className={field}
                  value={createForm.startDate}
                  onChange={e =>
                    setCreateForm(c => ({
                      ...c,
                      startDate: e.target.value,
                      endDate:
                        createSingleDay || c.endDate < e.target.value ? e.target.value : c.endDate,
                    }))
                  }
                />
              </label>
              {!createSingleDay && (
                <label className="grid gap-1 text-xs font-semibold">
                  To
                  <input
                    type="date"
                    required
                    min={createForm.startDate}
                    className={field}
                    value={createForm.endDate}
                    onChange={e => setCreateForm(c => ({ ...c, endDate: e.target.value }))}
                  />
                </label>
              )}
            </div>
            <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              Duration: {formatLeaveDays(createPreviewDays)}
            </p>
            <label className="grid gap-1 text-xs font-semibold">
              Reason
              <textarea
                required
                className="min-h-20 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                value={createForm.reason}
                onChange={e => setCreateForm(c => ({ ...c, reason: e.target.value }))}
              />
            </label>
            <div className="flex flex-wrap gap-4 text-xs font-semibold">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={createForm.autoApprove}
                  onChange={e => setCreateForm(c => ({ ...c, autoApprove: e.target.checked }))}
                />
                Approve immediately
              </label>
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy}
                className="bg-[#282650] text-white hover:bg-indigo-900"
              >
                {busy ? 'Saving…' : 'Save Leave'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={open => !open && !busy && setDeleteTarget(null)}
      >
        <DialogContent className="z-[110] max-w-md rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>Delete employee leave record?</DialogTitle>
            <DialogDescription>
              {deleteTarget &&
                `${empName(deleteTarget.profile_id)} · ${getLeaveTypeLabel(deleteTarget.leave_type)} · ${formatLeaveDateRange(
                  deleteTarget.start_date,
                  deleteTarget.end_date
                )}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={confirmDelete}>
              {busy ? 'Deleting…' : 'Delete record'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
