import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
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
import { GRADE_SCALE, PASS_THRESHOLD } from '../../utils/reportingEngine';
import {
  REPORT_PRESETS,
  buildSuperAdminReport,
  fmtDate,
  fmtNum,
  fmtPKR,
  fmtPct,
  getPresetRange,
} from '../../utils/superAdminReport.mjs';
import { fetchSuperAdminReportData } from '../../utils/superAdminReportData';
import { exportSuperAdminReportPDF } from '../../utils/superAdminReportPDF';
import { exportSuperAdminReportExcel } from '../../utils/superAdminReportExcel';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

const TABS = [
  { key: 'overview', label: 'At a glance', icon: LayoutDashboard },
  { key: 'fees', label: 'Fee report', icon: Wallet },
  { key: 'attendance', label: 'Attendance', icon: UserCheck },
  { key: 'defaulters', label: 'Defaulters', icon: ShieldAlert },
  { key: 'academics', label: 'Academics & tests', icon: BookOpen },
  { key: 'checking', label: 'Checking & rechecking', icon: ClipboardCheck },
  { key: 'engagement', label: 'Engagement', icon: Sparkles },
  { key: 'students', label: 'Students', icon: Users },
];

const PDF_SECTION_OPTIONS = [
  { key: 'overview', label: '01 · School at a glance & scorecard' },
  { key: 'fees', label: '02 · Fee collection, methods & cashier audit' },
  { key: 'attendance', label: '03 · Attendance by class & <75% watchlist' },
  { key: 'defaulters', label: '04 · Fee defaulters summary & ledger' },
  { key: 'academics', label: '05 · Academics, subjects, top/at-risk & tests' },
  { key: 'checking', label: '06 · Checking & rechecking quality audit' },
  { key: 'engagement', label: '07 · Diary, daily rounds, syllabus & PTM' },
  { key: 'students', label: '08 · Student-specific performance directory' },
];

const GRADE_BADGE_CLASSES = {
  'A+': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  A: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  B: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  C: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  D: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  E: 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300',
  F: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  'N/A': 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
};

const cardCls =
  'rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/70';
const inputCls =
  'h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:ring-indigo-950';
const thCls =
  'px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap';
const tdCls = 'px-3 py-2.5 text-sm text-slate-700 dark:text-slate-200 whitespace-nowrap';

function pctPillClass(pct, high = 90, mid = 75) {
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) {
    return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  }
  if (pct >= high)
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
  if (pct >= mid) return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
  return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
}

function KpiCard({ icon: Icon, label, value, sub, tone = 'indigo' }) {
  const tones = {
    indigo: 'border-t-[#282650] dark:border-t-indigo-400 text-[#282650] dark:text-indigo-300',
    emerald: 'border-t-emerald-500 text-emerald-700 dark:text-emerald-400',
    blue: 'border-t-blue-500 text-blue-700 dark:text-blue-400',
    amber: 'border-t-amber-500 text-amber-700 dark:text-amber-400',
    rose: 'border-t-rose-500 text-rose-700 dark:text-rose-400',
    violet: 'border-t-violet-500 text-violet-700 dark:text-violet-400',
  };
  return (
    <div className={`${cardCls} border-t-[3px] p-4 ${tones[tone] || tones.indigo}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {label}
        </span>
        {Icon && <Icon className="h-4 w-4 opacity-80" />}
      </div>
      <div className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums">
        {value}
      </div>
      {sub && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
}

function SortHeader({ label, sortKey, current, onSort, align = 'left' }) {
  const active = current.key === sortKey;
  return (
    <th
      className={`${thCls} ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-300 ${active ? 'text-indigo-700 dark:text-indigo-300' : ''}`}
      >
        {label}
        <ArrowUpDown className="h-3 w-3 opacity-70" />
      </button>
    </th>
  );
}

function useSorter(defaultKey, defaultDir = 'desc') {
  const [sort, setSort] = useState({ key: defaultKey, dir: defaultDir });
  const toggle = useCallback(key => {
    setSort(cur =>
      cur.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }
    );
  }, []);
  return [sort, toggle];
}

function sortRows(rows, sort) {
  const copy = [...rows];
  copy.sort((a, b) => {
    const va = a[sort.key];
    const vb = b[sort.key];
    if (va === vb) return 0;
    if (va === null || va === undefined || va === '') return 1;
    if (vb === null || vb === undefined || vb === '') return -1;
    const cmp =
      typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb), undefined, { numeric: true });
    return sort.dir === 'asc' ? cmp : -cmp;
  });
  return copy;
}

export default function SuperAdminSchoolReportPage() {
  const { access, loading: sessionLoading } = useSchoolSession();
  const { toast } = useToast();

  const initialRange = useMemo(() => getPresetRange('thisMonth'), []);
  const [preset, setPreset] = useState('thisMonth');
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [selectedClassId, setSelectedClassId] = useState('all');
  const [activeOnly, setActiveOnly] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');

  const [rawData, setRawData] = useState(null);
  const [fetchedRange, setFetchedRange] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [pdfSections, setPdfSections] = useState({
    overview: true,
    fees: true,
    attendance: true,
    defaulters: true,
    academics: true,
    checking: true,
    engagement: true,
    students: true,
  });

  // Table search & filters
  const [attSearch, setAttSearch] = useState('');
  const [attShortOnly, setAttShortOnly] = useState(false);
  const [defSearch, setDefSearch] = useState('');
  const [defMinPending, setDefMinPending] = useState('');
  const [testSearch, setTestSearch] = useState('');
  const [testStatusFilter, setTestStatusFilter] = useState('all');
  const [dutySearch, setDutySearch] = useState('');
  const [dutyStatusFilter, setDutyStatusFilter] = useState('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFilter, setStudentFilter] = useState('all');
  const [selectedStudent, setSelectedStudent] = useState(null);

  const [defSort, toggleDefSort] = useSorter('totalPending', 'desc');
  const [attSort, toggleAttSort] = useSorter('attendancePct', 'asc');
  const [stuSort, toggleStuSort] = useSorter('avgPct', 'desc');

  const isSuperAdmin = access?.role === 'superadmin';

  const loadReport = useCallback(
    async (rangeStart = startDate, rangeEnd = endDate) => {
      if (!rangeStart || !rangeEnd || rangeEnd < rangeStart) {
        toast({
          variant: 'destructive',
          title: 'Invalid date range',
          description: 'End date must be on or after the start date.',
        });
        return;
      }
      setLoading(true);
      setError('');
      setProgress('Connecting to school records…');
      try {
        const data = await fetchSuperAdminReportData({
          startDate: rangeStart,
          endDate: rangeEnd,
          onProgress: setProgress,
        });
        setRawData(data);
        setFetchedRange({ startDate: rangeStart, endDate: rangeEnd });
      } catch (err) {
        console.error('Executive report load failed:', err);
        setError(err.message || 'Unable to load school report.');
        toast({
          variant: 'destructive',
          title: 'Failed to load report',
          description: err.message || 'Please try again.',
        });
      } finally {
        setLoading(false);
        setProgress('');
      }
    },
    [startDate, endDate, toast]
  );

  useEffect(() => {
    if (!sessionLoading && isSuperAdmin && !rawData && !loading && !error) {
      void loadReport(initialRange.startDate, initialRange.endDate);
    }
  }, [sessionLoading, isSuperAdmin, rawData, loading, error, loadReport, initialRange]);

  const report = useMemo(() => {
    if (!rawData || !fetchedRange) return null;
    return buildSuperAdminReport({
      startDate: fetchedRange.startDate,
      endDate: fetchedRange.endDate,
      selectedClassId,
      activeOnly,
      ...rawData,
    });
  }, [rawData, fetchedRange, selectedClassId, activeOnly]);

  const applyPreset = key => {
    setPreset(key);
    const range = getPresetRange(key);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    void loadReport(range.startDate, range.endDate);
  };

  const handleExportPdf = async () => {
    if (!report || exportingPdf) return;
    const anySelected = Object.values(pdfSections).some(Boolean);
    if (!anySelected) {
      toast({
        variant: 'destructive',
        title: 'Select at least one section',
        description: 'Choose which sections to include in the PDF.',
      });
      return;
    }
    setExportingPdf(true);
    try {
      await exportSuperAdminReportPDF(report, { sections: pdfSections });
      setPdfDialogOpen(false);
      toast({
        title: 'Branded PDF exported',
        description: `Executive report for ${report.meta.periodLabel} is downloading.`,
      });
    } catch (err) {
      console.error('PDF export error:', err);
      toast({
        variant: 'destructive',
        title: 'PDF export failed',
        description: err.message || 'Please try again.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = () => {
    if (!report) return;
    try {
      exportSuperAdminReportExcel(report);
      toast({
        title: 'Excel workbook exported',
        description: 'All report sections were saved as separate worksheets.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Excel export failed',
        description: err.message || 'Please try again.',
      });
    }
  };

  // Filtered lists
  const filteredAttendanceStudents = useMemo(() => {
    if (!report) return [];
    const q = attSearch.trim().toLowerCase();
    return sortRows(
      report.attendance.students.filter(s => {
        if (attShortOnly && !(s.attendancePct !== null && s.attendancePct < 75)) return false;
        if (!q) return true;
        return `${s.name} ${s.fathername} ${s.studentid} ${s.className}`.toLowerCase().includes(q);
      }),
      attSort
    );
  }, [report, attSearch, attShortOnly, attSort]);

  const filteredDefaulters = useMemo(() => {
    if (!report) return [];
    const q = defSearch.trim().toLowerCase();
    const min = Number(defMinPending || 0);
    return sortRows(
      report.defaulters.list.filter(d => {
        if (min > 0 && d.totalPending < min) return false;
        if (!q) return true;
        return `${d.name} ${d.fathername} ${d.studentid} ${d.className} ${d.mobilenumber}`
          .toLowerCase()
          .includes(q);
      }),
      defSort
    );
  }, [report, defSearch, defMinPending, defSort]);

  const filteredTests = useMemo(() => {
    if (!report) return [];
    const q = testSearch.trim().toLowerCase();
    return report.academics.testsList.filter(t => {
      if (testStatusFilter === 'pending_or_partial' && t.entryStatus === 'Complete') return false;
      if (testStatusFilter === 'no_results' && t.entryStatus !== 'No Results') return false;
      if (testStatusFilter === 'complete' && t.entryStatus !== 'Complete') return false;
      if (!q) return true;
      return `${t.className} ${t.subject} ${t.testName} ${t.testType}`.toLowerCase().includes(q);
    });
  }, [report, testSearch, testStatusFilter]);

  const filteredStudents = useMemo(() => {
    if (!report) return [];
    const q = studentSearch.trim().toLowerCase();
    return sortRows(
      report.academics.studentsList.filter(s => {
        if (studentFilter === 'low_att' && !(s.attendancePct !== null && s.attendancePct < 75))
          return false;
        if (studentFilter === 'defaulter' && s.pendingFee <= 0) return false;
        if (studentFilter === 'failing' && !(s.avgPct !== null && s.avgPct < PASS_THRESHOLD))
          return false;
        if (studentFilter === 'missing_marks' && !(s.classTestsConducted > s.testsEntered))
          return false;
        if (studentFilter === 'checking_issues' && !(s.checkingIssuesCount > 0)) return false;
        if (studentFilter === 'at_risk' && !(s.riskFlags && s.riskFlags.length > 0)) return false;
        if (!q) return true;
        return `${s.name} ${s.fathername} ${s.studentid} ${s.className}`.toLowerCase().includes(q);
      }),
      stuSort
    );
  }, [report, studentSearch, studentFilter, stuSort]);

  const filteredDuties = useMemo(() => {
    if (!report?.checking) return [];
    const q = dutySearch.trim().toLowerCase();
    return report.checking.dutiesList.filter(d => {
      if (dutyStatusFilter === 'overdue' && !d.isOverdue) return false;
      if (
        dutyStatusFilter !== 'all' &&
        dutyStatusFilter !== 'overdue' &&
        d.status !== dutyStatusFilter
      )
        return false;
      if (!q) return true;
      return `${d.className} ${d.subject} ${d.title} ${d.checkerName} ${d.recheckerName}`
        .toLowerCase()
        .includes(q);
    });
  }, [report, dutySearch, dutyStatusFilter]);

  const rangeDirty =
    fetchedRange && (fetchedRange.startDate !== startDate || fetchedRange.endDate !== endDate);

  // Chart datasets
  const classChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: 'top', labels: { boxWidth: 10, font: { size: 11 } } } },
    scales: {
      y: { beginAtZero: true, max: 100, grid: { color: 'rgba(148,163,184,0.14)' } },
      x: { grid: { display: false }, ticks: { font: { size: 10 } } },
    },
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
          <div className={`${cardCls} p-8`}>
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
              Super Admin Access Required
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              The Executive School Report combines fee collections, defaulters, attendance, and
              school-wide academic records and is restricted to super administrators.
            </p>
            <Link
              href={access?.role === 'admin' ? '/admin' : '/dashboard'}
              className="mt-6 inline-flex rounded-lg bg-[#282650] px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-900"
            >
              Return to dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const ov = report?.overview;
  const fees = report?.fees;
  const att = report?.attendance;
  const def = report?.defaulters;
  const acad = report?.academics;
  const chk = report?.checking;
  const eng = report?.engagement;
  const ops = report?.operations;

  return (
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        <Breadcrumbs
          items={[
            { label: 'Admin', href: '/admin' },
            { label: 'Executive School Report', href: '/admin/school-report' },
          ]}
        />

        {/* Header */}
        <section className="relative overflow-hidden rounded-2xl border border-indigo-900/20 bg-gradient-to-br from-[#282650] via-[#312e6b] to-slate-900 p-5 text-white shadow-lg sm:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-100">
                <FileBarChart2 className="h-3.5 w-3.5" /> Super Admin Master Report
              </span>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Executive School Report
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-indigo-100/85">
                Unified view of fee collection, defaulters, attendance, tests &amp; results entry,
                notebook checking &amp; rechecking audits, daily rounds, diary compliance, syllabus,
                PTMs, and student profiles.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!report || loading}
                onClick={handleExportExcel}
                className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4" />
                Export Excel
              </Button>
              <Button
                type="button"
                disabled={!report || loading}
                onClick={() => setPdfDialogOpen(true)}
                className="bg-white text-[#282650] hover:bg-indigo-50"
              >
                <Download className="mr-2 h-4 w-4" />
                Branded PDF
              </Button>
            </div>
          </div>
        </section>

        {/* Controls Bar */}
        <section className={`${cardCls} space-y-3 p-4`}>
          <div className="flex flex-wrap items-center gap-1.5">
            {REPORT_PRESETS.map(p => (
              <button
                key={p.key}
                type="button"
                onClick={() => applyPreset(p.key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  preset === p.key
                    ? 'bg-[#282650] text-white shadow-sm dark:bg-indigo-500'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
            {report && (
              <span className="ml-auto text-xs font-medium text-slate-500 dark:text-slate-400">
                Showing:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {report.meta.periodLabel}
                </strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.1fr_auto_auto] lg:items-end">
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Start date
              <input
                type="date"
                className={inputCls}
                value={startDate}
                onChange={e => {
                  setPreset('custom');
                  setStartDate(e.target.value);
                }}
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              End date
              <input
                type="date"
                className={inputCls}
                value={endDate}
                onChange={e => {
                  setPreset('custom');
                  setEndDate(e.target.value);
                }}
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Class scope
              <select
                className={inputCls}
                value={selectedClassId}
                onChange={e => setSelectedClassId(e.target.value)}
              >
                <option value="all">All Classes (Whole School)</option>
                {(rawData?.classes || []).map(c => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={e => setActiveOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Active students only
            </label>
            <Button
              type="button"
              disabled={loading}
              onClick={() => void loadReport(startDate, endDate)}
              className="h-9 bg-[#282650] text-white hover:bg-indigo-900 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {rangeDirty ? 'Update range' : 'Refresh'}
            </Button>
          </div>
        </section>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
            {error}
          </div>
        )}

        {loading && (
          <div className={`${cardCls} flex flex-col items-center justify-center py-16`}>
            <Loader />
            <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
              {progress || 'Building executive school report…'}
            </p>
          </div>
        )}

        {!loading && report && (
          <>
            {/* Navigation Tabs */}
            <nav
              aria-label="Report sections"
              className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              {TABS.map(tab => {
                const Icon = tab.icon;
                const active = activeTab === tab.key;
                const badge =
                  tab.key === 'defaulters'
                    ? def.count
                    : tab.key === 'academics'
                      ? acad.testsPendingResults > 0
                        ? `${acad.testsPendingResults} pend`
                        : acad.testsConducted
                      : tab.key === 'checking'
                        ? (chk?.totalDuties ?? 0)
                        : tab.key === 'students'
                          ? acad.studentsList.length
                          : null;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-[#282650] text-white shadow-sm dark:bg-indigo-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                    {badge !== null && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : tab.key === 'defaulters' && def.count > 0
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              : tab.key === 'academics' && acad.testsPendingResults > 0
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* ── TAB 1: SCHOOL AT A GLANCE ───────────────────────────────── */}
            {activeTab === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
                  <KpiCard
                    icon={Users}
                    label="Students"
                    value={fmtNum(ov.totalStudents)}
                    sub={`${ov.totalClasses} classes · M:${ov.genderBreakdown.male} F:${ov.genderBreakdown.female}`}
                    tone="indigo"
                  />
                  <KpiCard
                    icon={UserCheck}
                    label="Attendance"
                    value={fmtPct(ov.attendancePct)}
                    sub={`${ov.schoolDaysRecorded} days · ${ov.shortAttendanceCount} below 75%`}
                    tone={ov.attendancePct !== null && ov.attendancePct < 75 ? 'rose' : 'emerald'}
                  />
                  <KpiCard
                    icon={Wallet}
                    label="Net Collected"
                    value={fmtPKR(ov.netCollected)}
                    sub={`Adj: ${fmtPKR(ov.adjustmentTotal)} · ${fees.paymentCount} entries`}
                    tone="blue"
                  />
                  <KpiCard
                    icon={ShieldAlert}
                    label="Pending Dues"
                    value={fmtPKR(ov.totalPending)}
                    sub={`${def.count} defaulters · Rec ${fmtPct(ov.recoveryPct)}`}
                    tone="amber"
                  />
                  <KpiCard
                    icon={ClipboardList}
                    label="Tests & Results"
                    value={`${ov.testsWithResults}/${ov.testsConducted}`}
                    sub={`${fmtNum(ov.resultsEntered)} entries (${fmtPct(ov.entryCoveragePct)})`}
                    tone="violet"
                  />
                  <KpiCard
                    icon={GraduationCap}
                    label="Academic Avg"
                    value={fmtPct(ov.avgMarksPct)}
                    sub={`Pass rate ${fmtPct(ov.passRatePct)} (≥${PASS_THRESHOLD}%)`}
                    tone={ov.avgMarksPct !== null && ov.avgMarksPct >= 70 ? 'emerald' : 'rose'}
                  />
                </div>

                {/* Operations & Academic Quality Pulse Strip */}
                <div
                  className={`${cardCls} grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-10`}
                >
                  {[
                    ['Admissions', fmtNum(ops.admissionsInRange)],
                    ['Inquiries', fmtNum(ops.inquiriesInRange)],
                    ['Complaints (Open)', `${ops.complaintsInRange} (${ops.openComplaints})`],
                    ['Leaves / Short', `${att.leaveDays} / ${att.shortLeaves}`],
                    ['Late Fines', fmtPKR(fees.lateFinesAddedInRange)],
                    ['Checking Duties', `${chk.completed}/${chk.totalDuties}`],
                    ['Checking Issues', fmtNum(chk.totalIssues)],
                    ['Diary Compliance', fmtPct(eng.diary.coveragePct)],
                    [
                      'Daily Rounds',
                      eng.dailyRounds.count
                        ? `${eng.dailyRounds.count} (${eng.dailyRounds.avgScore}/5)`
                        : '0',
                    ],
                    ['PTMs / Events', `${eng.ptm.count} / ${eng.activities.count}`],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {k}
                      </p>
                      <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {v}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Charts */}
                {ov.classScorecard.length > 0 && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className={`${cardCls} p-4`}>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Class Attendance % vs Academic Average %
                      </h2>
                      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                        Side-by-side comparison across classes for {report.meta.periodLabel}
                      </p>
                      <div className="h-64">
                        <Bar
                          options={classChartOptions}
                          data={{
                            labels: ov.classScorecard.map(c => c.className),
                            datasets: [
                              {
                                label: 'Attendance %',
                                data: ov.classScorecard.map(c => c.attendancePct ?? 0),
                                backgroundColor: 'rgba(16, 185, 129, 0.78)',
                                borderRadius: 5,
                              },
                              {
                                label: 'Academic Avg %',
                                data: ov.classScorecard.map(c => c.avgPct ?? 0),
                                backgroundColor: 'rgba(40, 38, 80, 0.85)',
                                borderRadius: 5,
                              },
                            ],
                          }}
                        />
                      </div>
                    </div>

                    <div className={`${cardCls} p-4`}>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Fee Collection vs Pending by Class (PKR)
                      </h2>
                      <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                        Net collected in range vs latest unpaid/partial balance
                      </p>
                      <div className="h-64">
                        <Bar
                          options={{
                            responsive: true,
                            maintainAspectRatio: false,
                            plugins: {
                              legend: {
                                position: 'top',
                                labels: { boxWidth: 10, font: { size: 11 } },
                              },
                            },
                            scales: {
                              y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.14)' } },
                              x: { grid: { display: false }, ticks: { font: { size: 10 } } },
                            },
                          }}
                          data={{
                            labels: fees.byClass.map(c => c.className),
                            datasets: [
                              {
                                label: 'Collected',
                                data: fees.byClass.map(c => c.collected),
                                backgroundColor: 'rgba(37, 99, 235, 0.8)',
                                borderRadius: 5,
                              },
                              {
                                label: 'Pending',
                                data: fees.byClass.map(c => c.pending),
                                backgroundColor: 'rgba(225, 29, 72, 0.72)',
                                borderRadius: 5,
                              },
                            ],
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Unified Class Scorecard */}
                <section className={`${cardCls} overflow-hidden`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Class-by-Class Executive Scorecard
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Click any class row to filter the entire report to that class.
                      </p>
                    </div>
                    {selectedClassId !== 'all' && (
                      <Button size="sm" variant="outline" onClick={() => setSelectedClassId('all')}>
                        Show all classes
                      </Button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={`${thCls} text-right`}>Students</th>
                          <th className={`${thCls} text-right`}>Att %</th>
                          <th className={`${thCls} text-right`}>&lt;75%</th>
                          <th className={`${thCls} text-right`}>Collected</th>
                          <th className={`${thCls} text-right`}>Pending</th>
                          <th className={`${thCls} text-right`}>Def.</th>
                          <th className={`${thCls} text-right`}>Rec %</th>
                          <th className={`${thCls} text-right`}>Tests</th>
                          <th className={`${thCls} text-right`}>W/ Results</th>
                          <th className={`${thCls} text-right`}>Entries</th>
                          <th className={`${thCls} text-right`}>Cov %</th>
                          <th className={`${thCls} text-right`}>Avg %</th>
                          <th className={`${thCls} text-right`}>Pass %</th>
                          <th className={`${thCls} text-center`}>Checking</th>
                          <th className={`${thCls} text-right`}>Chk Iss.</th>
                          <th className={`${thCls} text-right`}>Diary %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ov.classScorecard.map(c => (
                          <tr
                            key={c.classId}
                            onClick={() => setSelectedClassId(c.classId)}
                            className="cursor-pointer transition hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30"
                          >
                            <td className={`${tdCls} font-semibold text-slate-900 dark:text-white`}>
                              {c.className}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(c.studentCount)}
                            </td>
                            <td className={`${tdCls} text-right`}>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(c.attendancePct, 90, 75)}`}
                              >
                                {fmtPct(c.attendancePct)}
                              </span>
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.shortAttendanceCount > 0 ? (
                                <span className="font-bold text-rose-600 dark:text-rose-400">
                                  {c.shortAttendanceCount}
                                </span>
                              ) : (
                                '0'
                              )}
                            </td>
                            <td
                              className={`${tdCls} text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400`}
                            >
                              {fmtNum(c.collected)}
                            </td>
                            <td
                              className={`${tdCls} text-right font-semibold tabular-nums text-rose-700 dark:text-rose-400`}
                            >
                              {fmtNum(c.pending)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.defaulterCount}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.recoveryPct)}
                            </td>
                            <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                              {c.testsConducted}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.testsWithResults}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(c.resultsEntered)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.entryCoveragePct)}
                            </td>
                            <td className={`${tdCls} text-right`}>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(c.avgPct, 75, 50)}`}
                              >
                                {fmtPct(c.avgPct)}
                              </span>
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.passRatePct)}
                            </td>
                            <td className={`${tdCls} text-center tabular-nums text-xs`}>
                              {c.checkingDutiesCompleted || 0}/{c.checkingDutiesTotal || 0}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.checkingIssues > 0 ? (
                                <span className="font-bold text-amber-700 dark:text-amber-400">
                                  {c.checkingIssues}
                                </span>
                              ) : (
                                '0'
                              )}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.diaryCoveragePct)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t-2 border-slate-200 bg-slate-100/80 font-bold dark:border-slate-700 dark:bg-slate-800">
                        <tr>
                          <td className={tdCls}>SCHOOL TOTAL</td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtNum(ov.totalStudents)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtPct(ov.attendancePct)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {ov.shortAttendanceCount}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtNum(ov.netCollected)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtNum(ov.totalPending)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {ov.defaulterCount}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtPct(ov.recoveryPct)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {ov.testsConducted}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {ov.testsWithResults}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtNum(ov.resultsEntered)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtPct(ov.entryCoveragePct)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtPct(ov.avgMarksPct)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtPct(ov.passRatePct)}
                          </td>
                          <td className={`${tdCls} text-center tabular-nums`}>
                            {chk.completed}/{chk.totalDuties}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtNum(chk.totalIssues)}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {fmtPct(eng.diary.coveragePct)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── TAB 2: FEE REPORT ───────────────────────────────────────── */}
            {activeTab === 'fees' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                  <KpiCard
                    icon={Wallet}
                    label="Net Collected"
                    value={fmtPKR(fees.netCollected)}
                    sub="Excludes payment adjustments"
                    tone="emerald"
                  />
                  <KpiCard
                    icon={TrendingUp}
                    label="Adjustments"
                    value={fmtPKR(fees.adjustmentTotal)}
                    sub={`Gross: ${fmtPKR(fees.grossPayments)}`}
                    tone="indigo"
                  />
                  <KpiCard
                    icon={ClipboardList}
                    label="Invoices Issued"
                    value={fmtNum(fees.invoicesIssued)}
                    sub={`Paid:${fees.invoiceCountsByStatus.paid} · Part:${fees.invoiceCountsByStatus.partial} · Unp:${fees.invoiceCountsByStatus.unpaid}`}
                    tone="blue"
                  />
                  <KpiCard
                    icon={AlertTriangle}
                    label="Late Fines Billed"
                    value={fmtPKR(fees.lateFinesAddedInRange)}
                    sub="On invoices dated in range"
                    tone="amber"
                  />
                  <KpiCard
                    icon={CheckCircle2}
                    label="Recovery Rate"
                    value={fmtPct(fees.recoveryPct)}
                    sub={`Pending: ${fmtPKR(fees.totalPending)}`}
                    tone="violet"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <section className={`${cardCls} p-4`}>
                    <h2 className="text-sm font-bold">Payment Method Split</h2>
                    <p className="mb-3 text-xs text-slate-500">All recorded entries in range</p>
                    <div className="mx-auto h-52 max-w-[260px]">
                      {fees.byMethod.length > 0 ? (
                        <Doughnut
                          options={{
                            maintainAspectRatio: false,
                            plugins: { legend: { position: 'bottom' } },
                          }}
                          data={{
                            labels: fees.byMethod.map(m => m.method),
                            datasets: [
                              {
                                data: fees.byMethod.map(m => m.amount),
                                backgroundColor: [
                                  '#282650',
                                  '#2563eb',
                                  '#16a34a',
                                  '#d97706',
                                  '#e11d48',
                                  '#64748b',
                                ],
                              },
                            ],
                          }}
                        />
                      ) : (
                        <p className="py-16 text-center text-xs text-slate-500">
                          No payments in range.
                        </p>
                      )}
                    </div>
                  </section>

                  <section className={`${cardCls} overflow-hidden lg:col-span-2`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">Collection by Fee Type (Net)</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70">
                          <tr>
                            <th className={thCls}>Fee Type</th>
                            <th className={`${thCls} text-right`}>Collected (PKR)</th>
                            <th className={`${thCls} text-right`}>Share</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {fees.byFeeType.length ? (
                            fees.byFeeType.map(ft => (
                              <tr key={ft.feeType}>
                                <td className={`${tdCls} font-medium`}>{ft.feeType}</td>
                                <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                                  {fmtNum(ft.amount)}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fees.netCollected > 0
                                    ? fmtPct((ft.amount / fees.netCollected) * 100)
                                    : '—'}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={3} className="p-6 text-center text-sm text-slate-500">
                                No fee collections found for this range.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {/* Cashier Reconciliation */}
                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">Cashier Handover Reconciliation</h2>
                    <p className="text-xs text-slate-500">
                      Separated by payment method for auditable shift/period handovers
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Cashier</th>
                          {fees.paymentMethodColumns.map(m => (
                            <th key={m} className={`${thCls} text-right`}>
                              {m}
                            </th>
                          ))}
                          <th className={`${thCls} text-right`}>Net (PKR)</th>
                          <th className={`${thCls} text-right`}>Total (PKR)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {fees.byCashier.length ? (
                          fees.byCashier.map(row => (
                            <tr key={row.cashier}>
                              <td className={`${tdCls} font-semibold`}>{row.cashier}</td>
                              {fees.paymentMethodColumns.map(m => (
                                <td key={m} className={`${tdCls} text-right tabular-nums`}>
                                  {fmtNum(row.methods[m] || 0)}
                                </td>
                              ))}
                              <td
                                className={`${tdCls} text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400`}
                              >
                                {fmtNum(row.net)}
                              </td>
                              <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                                {fmtNum(row.total)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td
                              colSpan={fees.paymentMethodColumns.length + 3}
                              className="p-6 text-center text-sm text-slate-500"
                            >
                              No cashier entries recorded in this range.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── TAB 3: ATTENDANCE REPORT ────────────────────────────────── */}
            {activeTab === 'attendance' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
                  <KpiCard
                    icon={UserCheck}
                    label="Overall Att %"
                    value={fmtPct(att.overallPct)}
                    tone={att.overallPct !== null && att.overallPct < 75 ? 'rose' : 'emerald'}
                  />
                  <KpiCard
                    icon={CheckCircle2}
                    label="Present Slots"
                    value={fmtNum(att.totalPresent)}
                    tone="emerald"
                  />
                  <KpiCard
                    icon={AlertTriangle}
                    label="Absent Slots"
                    value={fmtNum(att.totalAbsent)}
                    tone="rose"
                  />
                  <KpiCard
                    icon={CalendarDays}
                    label="Days Recorded"
                    value={fmtNum(att.schoolDaysRecorded)}
                    tone="indigo"
                  />
                  <KpiCard
                    icon={ClipboardList}
                    label="Leaves / Short"
                    value={`${att.leaveDays} / ${att.shortLeaves}`}
                    sub="Full-day / early out"
                    tone="blue"
                  />
                  <KpiCard
                    icon={ShieldAlert}
                    label="Below 75%"
                    value={fmtNum(att.shortAttendanceCount)}
                    sub="Alert watchlist"
                    tone="amber"
                  />
                </div>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">Attendance Summary by Class</h2>
                    <p className="text-xs text-slate-500">
                      Duplicate student/date records are automatically deduplicated.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={`${thCls} text-right`}>Students</th>
                          <th className={`${thCls} text-right`}>Marked</th>
                          <th className={`${thCls} text-right`}>Days</th>
                          <th className={`${thCls} text-right`}>Present</th>
                          <th className={`${thCls} text-right`}>Absent</th>
                          <th className={`${thCls} text-right`}>Leaves</th>
                          <th className={`${thCls} text-right`}>Short Leaves</th>
                          <th className={`${thCls} text-right`}>&lt;75%</th>
                          <th className={`${thCls} text-right`}>Attendance %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {att.byClass.map(c => (
                          <tr key={c.classId}>
                            <td className={`${tdCls} font-semibold`}>{c.className}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{c.studentCount}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.markedStudents}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>{c.daysRecorded}</td>
                            <td
                              className={`${tdCls} text-right tabular-nums text-emerald-700 dark:text-emerald-400`}
                            >
                              {fmtNum(c.present)}
                            </td>
                            <td
                              className={`${tdCls} text-right tabular-nums text-rose-700 dark:text-rose-400`}
                            >
                              {fmtNum(c.absent)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>{c.leaveDays}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{c.shortLeaves}</td>
                            <td className={`${tdCls} text-right font-bold tabular-nums`}>
                              {c.shortAttendanceCount}
                            </td>
                            <td className={`${tdCls} text-right`}>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(c.attendancePct, 90, 75)}`}
                              >
                                {fmtPct(c.attendancePct)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div>
                      <h2 className="text-sm font-bold">
                        Student Attendance Breakdown ({filteredAttendanceStudents.length})
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={attShortOnly}
                          onChange={e => setAttShortOnly(e.target.checked)}
                          className="h-3.5 w-3.5 rounded"
                        />
                        Only below 75%
                      </label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          className={`${inputCls} w-56 pl-8`}
                          value={attSearch}
                          onChange={e => setAttSearch(e.target.value)}
                          placeholder="Search student or class"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full text-left">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <SortHeader
                            label="Student"
                            sortKey="name"
                            current={attSort}
                            onSort={toggleAttSort}
                          />
                          <SortHeader
                            label="Class"
                            sortKey="className"
                            current={attSort}
                            onSort={toggleAttSort}
                          />
                          <SortHeader
                            label="Present"
                            sortKey="present"
                            current={attSort}
                            onSort={toggleAttSort}
                            align="right"
                          />
                          <SortHeader
                            label="Absent"
                            sortKey="absent"
                            current={attSort}
                            onSort={toggleAttSort}
                            align="right"
                          />
                          <SortHeader
                            label="Leaves"
                            sortKey="leaveDays"
                            current={attSort}
                            onSort={toggleAttSort}
                            align="right"
                          />
                          <SortHeader
                            label="Short"
                            sortKey="shortLeaves"
                            current={attSort}
                            onSort={toggleAttSort}
                            align="right"
                          />
                          <SortHeader
                            label="Att %"
                            sortKey="attendancePct"
                            current={attSort}
                            onSort={toggleAttSort}
                            align="right"
                          />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredAttendanceStudents.map(s => (
                          <tr
                            key={s.studentid}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className={tdCls}>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {s.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {s.studentid} · {s.fathername}
                              </p>
                            </td>
                            <td className={tdCls}>{s.className}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{s.present}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{s.absent}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{s.leaveDays}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{s.shortLeaves}</td>
                            <td className={`${tdCls} text-right`}>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(s.attendancePct, 90, 75)}`}
                              >
                                {fmtPct(s.attendancePct)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── TAB 4: FEE DEFAULTERS ───────────────────────────────────── */}
            {activeTab === 'defaulters' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <KpiCard
                    icon={ShieldAlert}
                    label="Total Defaulters"
                    value={fmtNum(def.count)}
                    tone="rose"
                  />
                  <KpiCard
                    icon={Wallet}
                    label="Total Pending"
                    value={fmtPKR(def.totalPending)}
                    sub="Latest unpaid/partial invoice"
                    tone="amber"
                  />
                  <KpiCard
                    icon={AlertTriangle}
                    label="Late Fines Pending"
                    value={fmtPKR(def.list.reduce((s, d) => s + d.lateFine, 0))}
                    tone="indigo"
                  />
                  <KpiCard
                    icon={TrendingUp}
                    label="Avg Pending / Student"
                    value={def.count ? fmtPKR(def.totalPending / def.count) : 'PKR 0'}
                    tone="blue"
                  />
                </div>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">Class-Wise Pending Dues</h2>
                    <p className="text-xs text-slate-500">
                      Uses each student&apos;s latest unpaid/partial invoice inside the period so
                      carried-forward arrears are never double-counted.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={`${thCls} text-right`}>Defaulters</th>
                          <th className={`${thCls} text-right`}>Curr. Tuition</th>
                          <th className={`${thCls} text-right`}>Prev. Tuition</th>
                          <th className={`${thCls} text-right`}>Annual</th>
                          <th className={`${thCls} text-right`}>Stationery</th>
                          <th className={`${thCls} text-right`}>Late Fine</th>
                          <th className={`${thCls} text-right`}>Arrears</th>
                          <th className={`${thCls} text-right`}>Total Pending</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {def.byClass.length ? (
                          def.byClass.map(c => (
                            <tr key={c.classId}>
                              <td className={`${tdCls} font-semibold`}>{c.className}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {c.defaulterCount}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.currentTuition)}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.prevTuition)}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.annualCharges)}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.stationeryCharges)}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.lateFine)}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.arrears)}
                              </td>
                              <td
                                className={`${tdCls} text-right font-bold tabular-nums text-rose-700 dark:text-rose-400`}
                              >
                                {fmtPKR(c.totalPending)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={9} className="p-6 text-center text-sm text-slate-500">
                              No pending fee defaulters in this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">
                      Defaulter Students ({filteredDefaulters.length})
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        className={`${inputCls} w-36`}
                        placeholder="Min pending"
                        value={defMinPending}
                        onChange={e => setDefMinPending(e.target.value)}
                      />
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          className={`${inputCls} w-56 pl-8`}
                          value={defSearch}
                          onChange={e => setDefSearch(e.target.value)}
                          placeholder="Search name, ID or phone"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="max-h-[540px] overflow-auto">
                    <table className="w-full text-left">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <SortHeader
                            label="Student"
                            sortKey="name"
                            current={defSort}
                            onSort={toggleDefSort}
                          />
                          <SortHeader
                            label="Class"
                            sortKey="className"
                            current={defSort}
                            onSort={toggleDefSort}
                          />
                          <th className={thCls}>Phone</th>
                          <SortHeader
                            label="Curr. Tuit."
                            sortKey="currentTuition"
                            current={defSort}
                            onSort={toggleDefSort}
                            align="right"
                          />
                          <SortHeader
                            label="Prev. Tuit."
                            sortKey="prevTuition"
                            current={defSort}
                            onSort={toggleDefSort}
                            align="right"
                          />
                          <th className={`${thCls} text-right`}>Ann./Stat.</th>
                          <SortHeader
                            label="Fine"
                            sortKey="lateFine"
                            current={defSort}
                            onSort={toggleDefSort}
                            align="right"
                          />
                          <SortHeader
                            label="Arrears"
                            sortKey="arrears"
                            current={defSort}
                            onSort={toggleDefSort}
                            align="right"
                          />
                          <SortHeader
                            label="Paid"
                            sortKey="paidInRange"
                            current={defSort}
                            onSort={toggleDefSort}
                            align="right"
                          />
                          <SortHeader
                            label="Pending"
                            sortKey="totalPending"
                            current={defSort}
                            onSort={toggleDefSort}
                            align="right"
                          />
                          <th className={thCls}>Last Paid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredDefaulters.map(d => (
                          <tr
                            key={d.studentid}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className={tdCls}>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {d.name}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {d.studentid} · {d.fathername}
                              </p>
                            </td>
                            <td className={tdCls}>{d.className}</td>
                            <td className={`${tdCls} text-xs tabular-nums`}>
                              {d.mobilenumber || '—'}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(d.currentTuition)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(d.prevTuition)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(d.annualCharges + d.stationeryCharges)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(d.lateFine)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(d.arrears)}
                            </td>
                            <td
                              className={`${tdCls} text-right tabular-nums text-emerald-700 dark:text-emerald-400`}
                            >
                              {fmtNum(d.paidInRange)}
                            </td>
                            <td
                              className={`${tdCls} text-right font-bold tabular-nums text-rose-700 dark:text-rose-400`}
                            >
                              {fmtPKR(d.totalPending)}
                            </td>
                            <td className={`${tdCls} text-xs text-slate-500`}>
                              {d.lastPaymentAt ? fmtDate(d.lastPaymentAt) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── TAB 5: ACADEMICS & TESTS ────────────────────────────────── */}
            {activeTab === 'academics' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
                  <KpiCard
                    icon={BookOpen}
                    label="Tests Conducted"
                    value={fmtNum(acad.testsConducted)}
                    sub={`${acad.testsWithResults} with results`}
                    tone="indigo"
                  />
                  <KpiCard
                    icon={AlertTriangle}
                    label="Pending Results"
                    value={fmtNum(acad.testsPendingResults)}
                    sub="0 entries recorded"
                    tone={acad.testsPendingResults > 0 ? 'amber' : 'emerald'}
                  />
                  <KpiCard
                    icon={ClipboardList}
                    label="Results Entered"
                    value={fmtNum(acad.resultsEntered)}
                    sub={`of ${fmtNum(acad.expectedEntries)} expected`}
                    tone="blue"
                  />
                  <KpiCard
                    icon={CheckCircle2}
                    label="Entry Coverage"
                    value={fmtPct(acad.entryCoveragePct)}
                    sub="Marks vs roster × tests"
                    tone="violet"
                  />
                  <KpiCard
                    icon={TrendingUp}
                    label="Mean / Median"
                    value={`${fmtPct(acad.avgPct)}`}
                    sub={`Median: ${fmtPct(acad.medianPct)}`}
                    tone="indigo"
                  />
                  <KpiCard
                    icon={GraduationCap}
                    label="Pass Rate"
                    value={fmtPct(acad.passRatePct)}
                    sub={`Scoring ≥${PASS_THRESHOLD}%`}
                    tone={acad.passRatePct !== null && acad.passRatePct >= 75 ? 'emerald' : 'rose'}
                  />
                </div>

                {/* Grade distribution strip */}
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {GRADE_SCALE.map(g => {
                    const count = acad.gradeCounts[g.label] || 0;
                    const share =
                      acad.resultsEntered > 0
                        ? ((count / acad.resultsEntered) * 100).toFixed(1)
                        : '0.0';
                    return (
                      <div
                        key={g.label}
                        className={`rounded-xl p-3 text-center ${GRADE_BADGE_CLASSES[g.label]}`}
                      >
                        <div className="text-sm font-extrabold">{g.label}</div>
                        <div className="text-xl font-extrabold tabular-nums">{fmtNum(count)}</div>
                        <div className="text-[10px] opacity-80">
                          ≥{g.min}% · {share}%
                        </div>
                      </div>
                    );
                  })}
                </div>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">
                      Class-Wise Academic &amp; Results Entry Summary
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={`${thCls} text-right`}>Students</th>
                          <th className={`${thCls} text-right`}>Tests Conducted</th>
                          <th className={`${thCls} text-right`}>W/ Results</th>
                          <th className={`${thCls} text-right`}>Pending</th>
                          <th className={`${thCls} text-right`}>Results Entered</th>
                          <th className={`${thCls} text-right`}>Expected</th>
                          <th className={`${thCls} text-right`}>Coverage %</th>
                          <th className={`${thCls} text-right`}>Avg %</th>
                          <th className={`${thCls} text-right`}>Median %</th>
                          <th className={`${thCls} text-right`}>High / Low</th>
                          <th className={`${thCls} text-right`}>Pass %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {acad.byClass.map(c => (
                          <tr key={c.classId}>
                            <td className={`${tdCls} font-semibold`}>{c.className}</td>
                            <td className={`${tdCls} text-right tabular-nums`}>{c.studentCount}</td>
                            <td className={`${tdCls} text-right font-bold tabular-nums`}>
                              {c.testsConducted}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.testsWithResults}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.testsPendingResults > 0 ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                  {c.testsPendingResults}
                                </span>
                              ) : (
                                '0'
                              )}
                            </td>
                            <td className={`${tdCls} text-right font-bold tabular-nums`}>
                              {fmtNum(c.resultsEntered)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtNum(c.expectedEntries)}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.entryCoveragePct)}
                            </td>
                            <td className={`${tdCls} text-right`}>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(c.avgPct, 75, 50)}`}
                              >
                                {fmtPct(c.avgPct)}
                              </span>
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.medianPct)}
                            </td>
                            <td className={`${tdCls} text-right text-xs tabular-nums`}>
                              {c.highestPct !== null
                                ? `${fmtPct(c.highestPct)} / ${fmtPct(c.lowestPct)}`
                                : '—'}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.passRatePct)}
                            </td>
                            <td className={`${tdCls} text-center tabular-nums text-xs`}>
                              {c.checkingDutiesCompleted || 0}/{c.checkingDutiesTotal || 0}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {c.checkingIssues > 0 ? (
                                <span className="font-bold text-amber-700 dark:text-amber-400">
                                  {c.checkingIssues}
                                </span>
                              ) : (
                                '0'
                              )}
                            </td>
                            <td className={`${tdCls} text-right tabular-nums`}>
                              {fmtPct(c.diaryCoveragePct)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Subject-Wise Academic Performance & Assessment Types */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <section className={`${cardCls} overflow-hidden lg:col-span-2`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">Subject-Wise Academic Performance</h2>
                      <p className="text-xs text-slate-500">
                        Paired with checking issues found per subject (weakest average first)
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70">
                          <tr>
                            <th className={thCls}>Subject</th>
                            <th className={`${thCls} text-right`}>Tests</th>
                            <th className={`${thCls} text-right`}>Entries</th>
                            <th className={`${thCls} text-right`}>Avg %</th>
                            <th className={`${thCls} text-right`}>Median %</th>
                            <th className={`${thCls} text-right`}>Pass %</th>
                            <th className={`${thCls} text-right`}>Chk Issues</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(acad.bySubject || []).length ? (
                            acad.bySubject.map(sub => (
                              <tr key={sub.subject}>
                                <td className={`${tdCls} font-semibold`}>{sub.subject}</td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {sub.testsWithResults}/{sub.testsConducted}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fmtNum(sub.resultsEntered)}
                                </td>
                                <td className={`${tdCls} text-right`}>
                                  <span
                                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(sub.avgPct, 75, 50)}`}
                                  >
                                    {fmtPct(sub.avgPct)}
                                  </span>
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fmtPct(sub.medianPct)}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fmtPct(sub.passRatePct)}
                                </td>
                                <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                                  {sub.checkingIssues || 0}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={7} className="p-6 text-center text-sm text-slate-500">
                                No subject test data in this period.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">Assessment Types</h2>
                      <p className="text-xs text-slate-500">
                        Monthly, Midterm &amp; Terminal split
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70">
                          <tr>
                            <th className={thCls}>Type</th>
                            <th className={`${thCls} text-right`}>Tests</th>
                            <th className={`${thCls} text-right`}>Avg %</th>
                            <th className={`${thCls} text-right`}>Pass %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {(acad.byTestType || []).length ? (
                            acad.byTestType.map(tt => (
                              <tr key={tt.testType}>
                                <td className={`${tdCls} font-semibold`}>{tt.testType}</td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {tt.testsWithResults}/{tt.testsConducted}
                                </td>
                                <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                  {fmtPct(tt.avgPct)}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fmtPct(tt.passRatePct)}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={4} className="p-6 text-center text-sm text-slate-500">
                                No tests recorded.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {/* Top Performers & Holistic At-Risk Students */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">Top 10 Performers</h2>
                      <p className="text-xs text-slate-500">Highest overall percentage in range</p>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(acad.topPerformers || []).length ? (
                        acad.topPerformers.map((s, idx) => (
                          <button
                            key={s.studentid}
                            type="button"
                            onClick={() => setSelectedStudent(s)}
                            className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-extrabold text-[#282650] dark:bg-indigo-950 dark:text-indigo-200">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold">{s.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {s.className} · {s.testsEntered} tests · Att{' '}
                                  {fmtPct(s.attendancePct)}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="font-extrabold tabular-nums">
                                {fmtPct(s.avgPct)}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${GRADE_BADGE_CLASSES[s.grade] || ''}`}
                              >
                                {s.grade}
                              </span>
                            </div>
                          </button>
                        ))
                      ) : (
                        <p className="p-6 text-center text-sm text-slate-500">
                          No scored students in this period.
                        </p>
                      )}
                    </div>
                  </section>

                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">
                        Students Needing Follow-Up ({(acad.atRiskStudents || []).length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Multi-factor flags: &lt;50% academics, &lt;75% att, ≥3 checking issues, or
                        pending fee
                      </p>
                    </div>
                    <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                      {(acad.atRiskStudents || []).length ? (
                        acad.atRiskStudents.slice(0, 30).map(s => (
                          <button
                            key={s.studentid}
                            type="button"
                            onClick={() => setSelectedStudent(s)}
                            className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-rose-50/40 dark:hover:bg-rose-950/20"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold">
                                {s.name}{' '}
                                <span className="text-xs font-normal text-slate-500">
                                  · {s.className}
                                </span>
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {s.riskFlags.map(flag => (
                                  <span
                                    key={flag}
                                    className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800 dark:bg-rose-950/70 dark:text-rose-300"
                                  >
                                    {flag}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <span className="shrink-0 text-xs font-bold text-slate-500">
                              {s.riskFlags.length} flag{s.riskFlags.length === 1 ? '' : 's'}
                            </span>
                          </button>
                        ))
                      ) : (
                        <p className="p-6 text-center text-sm text-slate-500">
                          No students flagged in this period.
                        </p>
                      )}
                    </div>
                  </section>
                </div>

                {/* Test-by-Test Register */}
                <section className={`${cardCls} overflow-hidden`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div>
                      <h2 className="text-sm font-bold">
                        Test-by-Test Register ({filteredTests.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Exact count of results entered against each class roster
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        className={inputCls}
                        value={testStatusFilter}
                        onChange={e => setTestStatusFilter(e.target.value)}
                      >
                        <option value="all">All statuses</option>
                        <option value="pending_or_partial">Incomplete (No / Partial)</option>
                        <option value="no_results">No results only</option>
                        <option value="complete">Complete only</option>
                      </select>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          className={`${inputCls} w-52 pl-8`}
                          value={testSearch}
                          onChange={e => setTestSearch(e.target.value)}
                          placeholder="Search subject or test"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full text-left">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <th className={thCls}>Date</th>
                          <th className={thCls}>Class</th>
                          <th className={thCls}>Subject</th>
                          <th className={thCls}>Test</th>
                          <th className={thCls}>Type</th>
                          <th className={`${thCls} text-right`}>Entered / Class</th>
                          <th className={`${thCls} text-right`}>Coverage</th>
                          <th className={`${thCls} text-right`}>Avg %</th>
                          <th className={`${thCls} text-right`}>Pass %</th>
                          <th className={`${thCls} text-center`}>Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredTests.length ? (
                          filteredTests.map(t => (
                            <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className={`${tdCls} text-xs`}>{fmtDate(t.date)}</td>
                              <td className={`${tdCls} font-semibold`}>{t.className}</td>
                              <td className={tdCls}>{t.subject}</td>
                              <td className={tdCls}>
                                <Link
                                  href={`/marks/${t.id}`}
                                  className="font-medium text-indigo-700 hover:underline dark:text-indigo-300"
                                >
                                  {t.testName}
                                </Link>
                              </td>
                              <td className={`${tdCls} text-xs`}>{t.testType}</td>
                              <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                                {t.resultsEntered} / {t.classSize}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtPct(t.coveragePct)}
                              </td>
                              <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                                {fmtPct(t.avgPct)}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtPct(t.passRatePct)}
                              </td>
                              <td className={`${tdCls} text-center`}>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    t.entryStatus === 'Complete'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : t.entryStatus === 'Partial'
                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                >
                                  {t.entryStatus}
                                </span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={10} className="p-6 text-center text-sm text-slate-500">
                              No tests match your filter for this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── TAB 6: CHECKING & RECHECKING AUDIT ──────────────────────── */}
            {activeTab === 'checking' && chk && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
                  <KpiCard
                    icon={ClipboardCheck}
                    label="Duties Done"
                    value={`${chk.completed} / ${chk.totalDuties}`}
                    sub={`Completion ${fmtPct(chk.completionPct)}`}
                    tone="emerald"
                  />
                  <KpiCard
                    icon={AlertTriangle}
                    label="Overdue"
                    value={fmtNum(chk.overdue)}
                    sub={`Ready: ${chk.awaitingRecheck} · Chk: ${chk.checking}`}
                    tone={chk.overdue > 0 ? 'rose' : 'indigo'}
                  />
                  <KpiCard
                    icon={Users}
                    label="Students Checked"
                    value={fmtNum(chk.studentsChecked)}
                    sub={`Not present: ${fmtNum(chk.studentsNotPresent)}`}
                    tone="blue"
                  />
                  <KpiCard
                    icon={CheckCircle2}
                    label="Clean Rate"
                    value={fmtPct(chk.cleanRatePct)}
                    sub={`${fmtNum(chk.cleanCount)} zero-issue`}
                    tone={chk.cleanRatePct !== null && chk.cleanRatePct >= 60 ? 'emerald' : 'amber'}
                  />
                  <KpiCard
                    icon={ShieldAlert}
                    label="Total Issues"
                    value={fmtNum(chk.totalIssues)}
                    sub={`Unchk:${chk.unchecked} · NoCorr:${chk.noCorrection}`}
                    tone={chk.totalIssues > 0 ? 'rose' : 'emerald'}
                  />
                  <KpiCard
                    icon={BookOpen}
                    label="Poor / Wrong Ans"
                    value={`${chk.poorChecking} / ${chk.wrongAnswer}`}
                    sub="Poor checking / wrong ans."
                    tone={chk.wrongAnswer > 0 ? 'rose' : 'amber'}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <section className={`${cardCls} p-4`}>
                    <h2 className="text-sm font-bold">4-Metric Issue Breakdown</h2>
                    <p className="mb-3 text-xs text-slate-500">
                      Checking quality findings across active duties
                    </p>
                    <div className="h-56">
                      <Bar
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: { legend: { display: false } },
                          scales: {
                            y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.14)' } },
                            x: { grid: { display: false } },
                          },
                        }}
                        data={{
                          labels: ['Unchecked', 'No correction', 'Poor checking', 'Wrong ans.'],
                          datasets: [
                            {
                              data: [
                                chk.unchecked,
                                chk.noCorrection,
                                chk.poorChecking,
                                chk.wrongAnswer,
                              ],
                              backgroundColor: ['#64748b', '#2563eb', '#d97706', '#e11d48'],
                              borderRadius: 6,
                            },
                          ],
                        }}
                      />
                    </div>
                  </section>

                  <section className={`${cardCls} overflow-hidden lg:col-span-2`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">Subject-Wise Checking Findings</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70">
                          <tr>
                            <th className={thCls}>Subject</th>
                            <th className={`${thCls} text-right`}>Duties</th>
                            <th className={`${thCls} text-right`}>Stu Chk</th>
                            <th className={`${thCls} text-right`}>Unchk</th>
                            <th className={`${thCls} text-right`}>No Corr.</th>
                            <th className={`${thCls} text-right`}>Poor Chk</th>
                            <th className={`${thCls} text-right`}>Wrong Ans</th>
                            <th className={`${thCls} text-right`}>Total Iss.</th>
                            <th className={`${thCls} text-right`}>Clean %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {chk.bySubject.length ? (
                            chk.bySubject.map(s => (
                              <tr key={s.subject}>
                                <td className={`${tdCls} font-semibold`}>{s.subject}</td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {s.completed}/{s.totalDuties}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {s.studentsChecked}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {s.unchecked}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {s.noCorrection}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {s.poorChecking}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {s.wrongAnswer}
                                </td>
                                <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                  {s.totalIssues}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fmtPct(s.cleanRatePct)}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={9} className="p-6 text-center text-sm text-slate-500">
                                No checking duties found for this date range.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">Class-Wise Checking &amp; Rechecking</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={`${thCls} text-right`}>Duties</th>
                          <th className={`${thCls} text-right`}>Done</th>
                          <th className={`${thCls} text-right`}>Ready</th>
                          <th className={`${thCls} text-right`}>Overdue</th>
                          <th className={`${thCls} text-right`}>Stu Chk</th>
                          <th className={`${thCls} text-right`}>Not Pres.</th>
                          <th className={`${thCls} text-right`}>Unchk</th>
                          <th className={`${thCls} text-right`}>No Corr.</th>
                          <th className={`${thCls} text-right`}>Poor Chk</th>
                          <th className={`${thCls} text-right`}>Wrong Ans</th>
                          <th className={`${thCls} text-right`}>Total Iss.</th>
                          <th className={`${thCls} text-right`}>Clean %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {chk.byClass.filter(c => c.totalDuties > 0).length ? (
                          chk.byClass
                            .filter(c => c.totalDuties > 0)
                            .map(c => (
                              <tr key={c.classId}>
                                <td className={`${tdCls} font-semibold`}>{c.className}</td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.totalDuties}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.completed}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.awaitingRecheck}
                                </td>
                                <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                  {c.overdue > 0 ? (
                                    <span className="text-rose-600 dark:text-rose-400">
                                      {c.overdue}
                                    </span>
                                  ) : (
                                    '0'
                                  )}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.studentsChecked}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.studentsNotPresent}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.unchecked}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.noCorrection}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.poorChecking}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {c.wrongAnswer}
                                </td>
                                <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                  {c.totalIssues}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {fmtPct(c.cleanRatePct)}
                                </td>
                              </tr>
                            ))
                        ) : (
                          <tr>
                            <td colSpan={13} className="p-6 text-center text-sm text-slate-500">
                              No checking duties in this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">
                      Staff Checking &amp; Rechecking Accountability
                    </h2>
                    <p className="text-xs text-slate-500">
                      Separated by Checker (teacher being checked) and Rechecker (reviewer)
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Staff Member</th>
                          <th className={thCls}>Role</th>
                          <th className={`${thCls} text-right`}>Duties</th>
                          <th className={`${thCls} text-right`}>Done</th>
                          <th className={`${thCls} text-right`}>Pending</th>
                          <th className={`${thCls} text-right`}>Overdue</th>
                          <th className={`${thCls} text-right`}>Stu Chk</th>
                          <th className={`${thCls} text-right`}>Unchk</th>
                          <th className={`${thCls} text-right`}>No Corr.</th>
                          <th className={`${thCls} text-right`}>Poor</th>
                          <th className={`${thCls} text-right`}>Wrong</th>
                          <th className={`${thCls} text-right`}>Total Iss.</th>
                          <th className={`${thCls} text-right`}>Clean %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {chk.byStaff.length ? (
                          chk.byStaff.map(st => (
                            <tr key={st.key}>
                              <td className={`${tdCls} font-semibold`}>{st.name}</td>
                              <td className={tdCls}>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    st.role === 'Checker'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                      : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  }`}
                                >
                                  {st.role}
                                </span>
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {st.totalDuties}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>{st.completed}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>{st.pending}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>{st.overdue}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {st.studentsChecked}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>{st.unchecked}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {st.noCorrection}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {st.poorChecking}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {st.wrongAnswer}
                              </td>
                              <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                {st.totalIssues}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtPct(st.cleanRatePct)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={13} className="p-6 text-center text-sm text-slate-500">
                              No staff checking assignments in this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <div>
                      <h2 className="text-sm font-bold">
                        Checking Duties Register ({filteredDuties.length})
                      </h2>
                      <Link
                        href="/rechecking"
                        className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Open Rechecking Workspace →
                      </Link>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        className={inputCls}
                        value={dutyStatusFilter}
                        onChange={e => setDutyStatusFilter(e.target.value)}
                      >
                        <option value="all">All statuses</option>
                        <option value="overdue">Overdue only</option>
                        <option value="awaiting_recheck">Ready to recheck</option>
                        <option value="in_progress">In progress</option>
                        <option value="checking">Checking</option>
                        <option value="completed">Completed</option>
                      </select>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          className={`${inputCls} w-52 pl-8`}
                          value={dutySearch}
                          onChange={e => setDutySearch(e.target.value)}
                          placeholder="Search class, subject or staff"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full text-left">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={thCls}>Subject</th>
                          <th className={thCls}>Duty</th>
                          <th className={thCls}>Checker</th>
                          <th className={thCls}>Rechecker</th>
                          <th className={thCls}>Deadline</th>
                          <th className={`${thCls} text-center`}>Status</th>
                          <th className={`${thCls} text-right`}>Stu Chk</th>
                          <th className={`${thCls} text-right`}>Issues</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredDuties.length ? (
                          filteredDuties.map(d => (
                            <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className={`${tdCls} font-semibold`}>{d.className}</td>
                              <td className={tdCls}>{d.subject}</td>
                              <td className={tdCls}>
                                <p className="font-medium">{d.title}</p>
                                {d.syllabusWeek && (
                                  <p className="text-[11px] text-slate-500">
                                    Week {d.syllabusWeek}
                                  </p>
                                )}
                              </td>
                              <td className={tdCls}>{d.checkerName}</td>
                              <td className={tdCls}>{d.recheckerName}</td>
                              <td className={`${tdCls} text-xs`}>
                                {d.recheckingDeadline
                                  ? fmtDate(d.recheckingDeadline)
                                  : d.checkingDeadline
                                    ? fmtDate(d.checkingDeadline)
                                    : '—'}
                              </td>
                              <td className={`${tdCls} text-center`}>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    d.status === 'completed'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : d.isOverdue
                                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                  }`}
                                >
                                  {d.isOverdue
                                    ? `${d.status.replace('_', ' ')} (overdue)`
                                    : d.status.replace('_', ' ')}
                                </span>
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {d.studentsChecked}
                              </td>
                              <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                {d.totalIssues}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={9} className="p-6 text-center text-sm text-slate-500">
                              No checking duties match your filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* ── TAB 7: ACADEMIC ENGAGEMENT ──────────────────────────────── */}
            {activeTab === 'engagement' && eng && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                  <KpiCard
                    icon={BookOpen}
                    label="Diary Compliance"
                    value={fmtPct(eng.diary.coveragePct)}
                    sub={`${eng.diary.totalEntries} entries · ${eng.diary.postedDays}/${eng.diary.expectedDays} class-days`}
                    tone={
                      eng.diary.coveragePct !== null && eng.diary.coveragePct >= 80
                        ? 'emerald'
                        : 'amber'
                    }
                  />
                  <KpiCard
                    icon={ClipboardCheck}
                    label="Daily Rounds"
                    value={fmtNum(eng.dailyRounds.count)}
                    sub={
                      eng.dailyRounds.avgScore !== null
                        ? `Avg ${eng.dailyRounds.avgScore}/5 (${fmtPct(eng.dailyRounds.avgPct)})`
                        : 'No visits recorded'
                    }
                    tone="indigo"
                  />
                  <KpiCard
                    icon={TrendingUp}
                    label="Syllabus Logs"
                    value={fmtNum(eng.syllabus.count)}
                    sub={
                      eng.syllabus.avgScore !== null
                        ? `Avg score ${fmtPct(eng.syllabus.avgScore)}`
                        : 'Week/fortnight entries'
                    }
                    tone="blue"
                  />
                  <KpiCard
                    icon={Users}
                    label="PTM Meetings"
                    value={fmtNum(eng.ptm.count)}
                    sub={`Parents: ${eng.ptm.present}/${eng.ptm.invited} (${fmtPct(eng.ptm.attendancePct)})`}
                    tone="violet"
                  />
                  <KpiCard
                    icon={Sparkles}
                    label="Activities"
                    value={fmtNum(eng.activities.count)}
                    sub="Co-curricular events"
                    tone="emerald"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">Daily Diary Compliance by Class</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70">
                          <tr>
                            <th className={thCls}>Class</th>
                            <th className={`${thCls} text-right`}>Entries</th>
                            <th className={`${thCls} text-right`}>Days Posted</th>
                            <th className={`${thCls} text-right`}>School Days</th>
                            <th className={`${thCls} text-right`}>Compliance %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {eng.diary.byClass.map(c => (
                            <tr key={c.classId}>
                              <td className={`${tdCls} font-semibold`}>{c.className}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>{c.entries}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>{c.daysPosted}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>{c.schoolDays}</td>
                              <td className={`${tdCls} text-right`}>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(c.coveragePct, 90, 70)}`}
                                >
                                  {fmtPct(c.coveragePct)}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">
                        Parent-Teacher Meetings ({eng.ptm.count})
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800/70">
                          <tr>
                            <th className={thCls}>Date</th>
                            <th className={thCls}>Meeting</th>
                            <th className={thCls}>Scope</th>
                            <th className={`${thCls} text-right`}>Present / Inv</th>
                            <th className={`${thCls} text-right`}>Att %</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {eng.ptm.list.length ? (
                            eng.ptm.list.map(p => (
                              <tr key={p.id}>
                                <td className={`${tdCls} text-xs`}>{fmtDate(p.startsAt)}</td>
                                <td className={`${tdCls} font-medium`}>{p.title}</td>
                                <td className={tdCls}>{p.className}</td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {p.present}/{p.invited}
                                </td>
                                <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                                  {fmtPct(p.attendancePct)}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="p-6 text-center text-sm text-slate-500">
                                No PTMs scheduled in this range.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                <section className={`${cardCls} overflow-hidden`}>
                  <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                    <h2 className="text-sm font-bold">
                      Daily Rounds Summary by Class ({eng.dailyRounds.count} visits)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Aggregated per class · Classroom visits scored out of 5
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/70">
                        <tr>
                          <th className={thCls}>Class</th>
                          <th className={`${thCls} text-right`}>Visits</th>
                          <th className={`${thCls} text-right`}>Total Score</th>
                          <th className={`${thCls} text-right`}>Avg / 5</th>
                          <th className={`${thCls} text-right`}>Score %</th>
                          <th className={`${thCls} text-right`}>High / Low</th>
                          <th className={`${thCls} text-right`}>Actionables</th>
                          <th className={thCls}>Subjects Observed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(eng.dailyRounds.byClass || []).length ? (
                          eng.dailyRounds.byClass.map(c => (
                            <tr key={c.classId}>
                              <td className={`${tdCls} font-semibold`}>{c.className}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>{c.visits}</td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {c.totalScore !== null ? fmtNum(c.totalScore) : '—'}
                              </td>
                              <td className={`${tdCls} text-right font-bold tabular-nums`}>
                                {c.avgScore !== null ? `${c.avgScore} / 5` : '—'}
                              </td>
                              <td className={`${tdCls} text-right`}>
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(c.avgPct, 80, 60)}`}
                                >
                                  {fmtPct(c.avgPct)}
                                </span>
                              </td>
                              <td className={`${tdCls} text-right text-xs tabular-nums`}>
                                {c.highestScore !== null
                                  ? `${c.highestScore} / ${c.lowestScore}`
                                  : '—'}
                              </td>
                              <td className={`${tdCls} text-right tabular-nums`}>
                                {fmtNum(c.actionablesCount)}
                              </td>
                              <td className="px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                                {c.subjects || '—'}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={8} className="p-6 text-center text-sm text-slate-500">
                              No daily rounds recorded in this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">
                        Syllabus Tracking ({eng.syllabus.count})
                      </h2>
                    </div>
                    <div className="max-h-80 overflow-auto">
                      <table className="w-full text-left">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                          <tr>
                            <th className={thCls}>Class</th>
                            <th className={thCls}>Subject</th>
                            <th className={thCls}>Teacher</th>
                            <th className={`${thCls} text-right`}>Week</th>
                            <th className={`${thCls} text-right`}>Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {eng.syllabus.list.length ? (
                            eng.syllabus.list.map(sy => (
                              <tr key={sy.id}>
                                <td className={`${tdCls} font-semibold`}>{sy.className}</td>
                                <td className={tdCls}>{sy.subject}</td>
                                <td className={tdCls}>{sy.teacherName}</td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {sy.week ?? '—'}
                                </td>
                                <td className={`${tdCls} text-right tabular-nums`}>
                                  {sy.avgScore !== null ? fmtPct(sy.avgScore) : '—'}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="p-6 text-center text-sm text-slate-500">
                                No syllabus entries in this period.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className={`${cardCls} overflow-hidden`}>
                    <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                      <h2 className="text-sm font-bold">
                        Co-Curricular Activities ({eng.activities.count})
                      </h2>
                    </div>
                    <div className="max-h-80 overflow-auto">
                      <table className="w-full text-left">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                          <tr>
                            <th className={thCls}>Event</th>
                            <th className={thCls}>Dates</th>
                            <th className={thCls}>Venue</th>
                            <th className={thCls}>Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {eng.activities.list.length ? (
                            eng.activities.list.map(a => (
                              <tr key={a.id}>
                                <td className={`${tdCls} font-semibold`}>{a.title}</td>
                                <td className={`${tdCls} text-xs`}>
                                  {fmtDate(a.startDate)}
                                  {a.endDate && a.endDate !== a.startDate
                                    ? ` – ${fmtDate(a.endDate)}`
                                    : ''}
                                </td>
                                <td className={tdCls}>{a.venue || '—'}</td>
                                <td className={`${tdCls} text-xs capitalize`}>{a.status || '—'}</td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={4} className="p-6 text-center text-sm text-slate-500">
                                No school activities scheduled in this range.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              </div>
            )}

            {/* ── TAB 8: STUDENT-SPECIFIC LIST ────────────────────────────── */}
            {activeTab === 'students' && (
              <section className={`${cardCls} overflow-hidden`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                  <div>
                    <h2 className="text-base font-bold">
                      Student-Specific Performance Directory ({filteredStudents.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Combines academic scores, test entry count, attendance %, leaves, and fee
                      status. Click any student for full test breakdown.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      className={inputCls}
                      value={studentFilter}
                      onChange={e => setStudentFilter(e.target.value)}
                    >
                      <option value="all">All students</option>
                      <option value="at_risk">At-risk (any flag)</option>
                      <option value="failing">Scoring below {PASS_THRESHOLD}%</option>
                      <option value="missing_marks">Missing test entries</option>
                      <option value="checking_issues">Has checking issues</option>
                      <option value="low_att">Low attendance (&lt;75%)</option>
                      <option value="defaulter">Fee defaulters</option>
                    </select>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                      <input
                        className={`${inputCls} w-56 pl-8`}
                        value={studentSearch}
                        onChange={e => setStudentSearch(e.target.value)}
                        placeholder="Search student, father or ID"
                      />
                    </div>
                  </div>
                </div>
                <div className="max-h-[640px] overflow-auto">
                  <table className="w-full text-left">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                      <tr>
                        <SortHeader
                          label="Rank"
                          sortKey="classRank"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="center"
                        />
                        <SortHeader
                          label="Student"
                          sortKey="name"
                          current={stuSort}
                          onSort={toggleStuSort}
                        />
                        <SortHeader
                          label="Class"
                          sortKey="className"
                          current={stuSort}
                          onSort={toggleStuSort}
                        />
                        <SortHeader
                          label="Tests (Ent/Cls)"
                          sortKey="testsEntered"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="center"
                        />
                        <th className={`${thCls} text-right`}>Obt. / Total</th>
                        <SortHeader
                          label="Avg %"
                          sortKey="avgPct"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="right"
                        />
                        <th className={`${thCls} text-center`}>Grade</th>
                        <th className={`${thCls} text-center`}>P / F</th>
                        <SortHeader
                          label="Chk Iss."
                          sortKey="checkingIssuesCount"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="right"
                        />
                        <SortHeader
                          label="Att %"
                          sortKey="attendancePct"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="right"
                        />
                        <SortHeader
                          label="Leaves"
                          sortKey="leaveDays"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="right"
                        />
                        <SortHeader
                          label="Pending Fee"
                          sortKey="pendingFee"
                          current={stuSort}
                          onSort={toggleStuSort}
                          align="right"
                        />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredStudents.map(s => (
                        <tr
                          key={s.studentid}
                          onClick={() => setSelectedStudent(s)}
                          className="cursor-pointer transition hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30"
                        >
                          <td className={`${tdCls} text-center font-bold tabular-nums`}>
                            {s.classRank ? `#${s.classRank}` : '—'}
                          </td>
                          <td className={tdCls}>
                            <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {s.studentid} · {s.fathername}
                            </p>
                          </td>
                          <td className={tdCls}>{s.className}</td>
                          <td className={`${tdCls} text-center tabular-nums`}>
                            <span
                              className={
                                s.testsEntered < s.classTestsConducted
                                  ? 'font-bold text-amber-700 dark:text-amber-400'
                                  : ''
                              }
                            >
                              {s.testsEntered} / {s.classTestsConducted}
                            </span>
                          </td>
                          <td className={`${tdCls} text-right tabular-nums text-xs`}>
                            {s.maxTotal > 0
                              ? `${fmtNum(s.obtainedTotal)} / ${fmtNum(s.maxTotal)}`
                              : '—'}
                          </td>
                          <td className={`${tdCls} text-right font-bold tabular-nums`}>
                            {fmtPct(s.avgPct)}
                          </td>
                          <td className={`${tdCls} text-center`}>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${GRADE_BADGE_CLASSES[s.grade] || GRADE_BADGE_CLASSES['N/A']}`}
                            >
                              {s.grade}
                            </span>
                          </td>
                          <td className={`${tdCls} text-center text-xs tabular-nums`}>
                            {s.testsEntered > 0 ? `${s.passedCount}P / ${s.failedCount}F` : '—'}
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>
                            {s.checkingChecked > 0 ? (
                              <span
                                className={
                                  s.checkingIssuesCount > 0
                                    ? 'font-bold text-amber-700 dark:text-amber-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {s.checkingIssuesCount}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className={`${tdCls} text-right`}>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${pctPillClass(s.attendancePct, 90, 75)}`}
                            >
                              {fmtPct(s.attendancePct)}
                            </span>
                          </td>
                          <td className={`${tdCls} text-right tabular-nums`}>{s.leaveDays}</td>
                          <td className={`${tdCls} text-right font-semibold tabular-nums`}>
                            {s.pendingFee > 0 ? (
                              <span className="text-rose-700 dark:text-rose-400">
                                {fmtPKR(s.pendingFee)}
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">Clear</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* PDF Section Selector Dialog */}
      <Dialog open={pdfDialogOpen} onOpenChange={open => !exportingPdf && setPdfDialogOpen(open)}>
        <DialogContent className="z-[110] max-w-md rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle>Export Branded Executive PDF</DialogTitle>
            <DialogDescription>
              Uses Dar-e-Arqam&apos;s branded report layout (landscape A4 with school crest, KPI
              cards, bar charts, tables, and page numbers).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {PDF_SECTION_OPTIONS.map(opt => (
              <label
                key={opt.key}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60"
              >
                <input
                  type="checkbox"
                  checked={pdfSections[opt.key]}
                  onChange={e => setPdfSections(cur => ({ ...cur, [opt.key]: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span className="font-medium">{opt.label}</span>
              </label>
            ))}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={exportingPdf}
              onClick={() => setPdfDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="bg-[#282650] text-white hover:bg-indigo-900"
            >
              {exportingPdf ? 'Generating PDF…' : 'Generate Branded PDF'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Student Drill-Down Dialog */}
      <Dialog
        open={Boolean(selectedStudent)}
        onOpenChange={open => !open && setSelectedStudent(null)}
      >
        <DialogContent className="z-[110] max-h-[85vh] max-w-2xl overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
          {selectedStudent && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{selectedStudent.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${GRADE_BADGE_CLASSES[selectedStudent.grade] || GRADE_BADGE_CLASSES['N/A']}`}
                  >
                    {selectedStudent.grade}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  ID {selectedStudent.studentid} · Father: {selectedStudent.fathername} ·{' '}
                  {selectedStudent.className}
                  {selectedStudent.mobilenumber ? ` · ${selectedStudent.mobilenumber}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Academic Avg</p>
                  <p className="text-lg font-extrabold">{fmtPct(selectedStudent.avgPct)}</p>
                  <p className="text-[11px] text-slate-500">
                    Rank: {selectedStudent.classRank ? `#${selectedStudent.classRank}` : '—'}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Tests Entered</p>
                  <p className="text-lg font-extrabold">
                    {selectedStudent.testsEntered} / {selectedStudent.classTestsConducted}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedStudent.passedCount}P / {selectedStudent.failedCount}F
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Attendance</p>
                  <p className="text-lg font-extrabold">{fmtPct(selectedStudent.attendancePct)}</p>
                  <p className="text-[11px] text-slate-500">
                    {selectedStudent.presentDays}P · {selectedStudent.absentDays}A ·{' '}
                    {selectedStudent.leaveDays}L
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/70">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Fee Status</p>
                  <p
                    className={`text-lg font-extrabold ${
                      selectedStudent.pendingFee > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {selectedStudent.pendingFee > 0 ? fmtPKR(selectedStudent.pendingFee) : 'Clear'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Paid: {fmtPKR(selectedStudent.paidInRange)}
                  </p>
                </div>
              </div>

              <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="bg-slate-50 px-3 py-2 text-xs font-bold uppercase text-slate-500 dark:bg-slate-800">
                  Test Marks in Selected Period ({selectedStudent.marks.length})
                </div>
                {selectedStudent.marks.length > 0 ? (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2">Test</th>
                        <th className="px-3 py-2 text-right">Marks</th>
                        <th className="px-3 py-2 text-right">%</th>
                        <th className="px-3 py-2 text-center">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedStudent.marks.map(m => (
                        <tr key={`${m.testId}-${m.date}`}>
                          <td className="px-3 py-2 text-xs">{fmtDate(m.date)}</td>
                          <td className="px-3 py-2 font-medium">{m.subject}</td>
                          <td className="px-3 py-2 text-xs">{m.testName}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {m.obtained} / {m.total}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {fmtPct(m.pct)}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${GRADE_BADGE_CLASSES[m.grade] || ''}`}
                            >
                              {m.grade}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="p-6 text-center text-sm text-slate-500">
                    No test results entered for this student in the selected period.
                  </p>
                )}
              </div>

              <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="bg-slate-50 px-3 py-2 text-xs font-bold uppercase text-slate-500 dark:bg-slate-800">
                  Notebook Checking &amp; Rechecking (
                  {selectedStudent.checking?.entries?.length || 0})
                </div>
                {selectedStudent.checking?.entries?.length > 0 ? (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/40">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Unchk</th>
                        <th className="px-3 py-2 text-right">No Corr</th>
                        <th className="px-3 py-2 text-right">Poor</th>
                        <th className="px-3 py-2 text-right">Wrong</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedStudent.checking.entries.map((entry, idx) => (
                        <tr key={`${entry.dutyId}-${idx}`}>
                          <td className="px-3 py-2 text-xs">
                            {entry.workedOn ? fmtDate(entry.workedOn) : '—'}
                          </td>
                          <td className="px-3 py-2 font-medium">{entry.subject}</td>
                          <td className="px-3 py-2 text-xs capitalize">
                            {entry.status.replace('_', ' ')}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{entry.unchecked}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {entry.noCorrection}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {entry.poorChecking}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{entry.wrongAnswer}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="p-4 text-center text-sm text-slate-500">
                    No notebook checking entries recorded for this student in the selected period.
                  </p>
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSelectedStudent(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
