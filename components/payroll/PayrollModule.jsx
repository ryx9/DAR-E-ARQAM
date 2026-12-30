import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import {
  Banknote,
  CalendarDays,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  FileSpreadsheet,
  House,
  ListChecks,
  Settings2,
  Wallet,
} from 'lucide-react';
import PayrollPage, { PayrollHeading } from './PayrollPage';
import { field, panel, secondary } from './payrollStyles';
import { supabase } from '../../utils/supabaseClient';
import {
  currentPayrollPeriod,
  isValidPayrollPeriod,
  PAYROLL_MONTHS,
  payrollYearOptions,
  shiftPayrollPeriod,
} from '../../utils/payroll/period.mjs';

export const sections = [
  ['', 'Overview', House, 'Payroll'],
  ['attendance', 'Attendance import', FileSpreadsheet, 'Payroll'],
  ['drafts', 'Prepare drafts', ListChecks, 'Payroll'],
  ['approval', 'Pre-approval', ClipboardCheck, 'Payroll'],
  ['finalise', 'Finalise salaries', CalendarCheck, 'Payroll'],
  ['payments', 'Payments & reports', Wallet, 'Payroll'],
  ['shifts', 'Shifts & assignments', Clock3, 'Setup'],
  ['settings', 'Salaries & holidays', Settings2, 'Setup'],
  ['advances', 'Advance & loan requests', Banknote, 'Setup'],
];
export function payrollUrl(section, month) {
  return { pathname: '/admin/payroll' + (section ? '/' + section : ''), query: { month } };
}

export function PayrollMonthPicker({ month, onChange }) {
  const currentMonth = currentPayrollPeriod();
  const [selectedYear, selectedMonth] = month.split('-');
  const years = payrollYearOptions(month);

  return (
    <div
      role="group"
      aria-label="Payroll month"
      className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
    >
      <span className="hidden items-center gap-1.5 pl-2 pr-1 text-xs font-semibold text-slate-500 dark:text-slate-400 sm:inline-flex">
        <CalendarDays size={15} aria-hidden="true" />
        Period
      </span>
      <button
        type="button"
        aria-label="Previous month"
        title="Previous month"
        onClick={() => onChange(shiftPayrollPeriod(month, -1))}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <ChevronLeft size={16} />
      </button>
      <select
        aria-label="Payroll month"
        value={selectedMonth}
        className={field + ' h-9 min-h-0 px-2.5 py-1 text-sm font-semibold'}
        onChange={e => onChange(`${selectedYear}-${e.target.value}`)}
      >
        {PAYROLL_MONTHS.map(item => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Payroll year"
        value={selectedYear}
        className={field + ' h-9 min-h-0 px-2.5 py-1 text-sm font-semibold tabular-nums'}
        onChange={e => onChange(`${e.target.value}-${selectedMonth}`)}
      >
        {years.map(year => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label="Next month"
        title="Next month"
        onClick={() => onChange(shiftPayrollPeriod(month, 1))}
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <ChevronRight size={16} />
      </button>
      {month !== currentMonth && (
        <button
          type="button"
          onClick={() => onChange(currentMonth)}
          className="h-9 rounded-xl bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
        >
          Current
        </button>
      )}
    </div>
  );
}

export default function PayrollModule({ section, children, needsProfiles = false }) {
  const router = useRouter();
  const [role, setRole] = useState(null);
  const [profiles, setProfiles] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const month = isValidPayrollPeriod(router.query.month)
    ? router.query.month
    : currentPayrollPeriod();
  const changeMonth = nextMonth => {
    if (!isValidPayrollPeriod(nextMonth)) return;
    router.push(payrollUrl(section, nextMonth), undefined, { scroll: false });
  };
  useEffect(() => setRole(localStorage.getItem('UserRole') || ''), []);
  useEffect(() => {
    if (role !== 'superadmin' || !needsProfiles) return;
    let active = true;
    supabase
      .from('profiles')
      .select('id,name,is_active')
      .order('name')
      .then(({ data, error }) => {
        if (active) {
          setError(error?.message || '');
          setProfiles(error ? null : data);
        }
      });
    return () => {
      active = false;
    };
  }, [role, needsProfiles, retry]);
  if (role === null || !router.isReady) return <p className="p-6 pt-28">Loading payroll…</p>;
  if (role !== 'superadmin') return <p className="p-6 pt-28">Superadmin access required.</p>;
  const active = sections.find(([id]) => id === (section || '')) || sections[0];
  const title = section ? active[1] : 'Payroll';
  return (
    <PayrollPage>
      <PayrollHeading
        icon={active[2]}
        title={title}
        breadcrumbs={
          section
            ? [
                { label: 'Admin', href: '/admin' },
                { label: 'Payroll', href: payrollUrl('', month) },
                { label: title },
              ]
            : [{ label: 'Admin', href: '/admin' }, { label: 'Payroll' }]
        }
        actions={
          section !== 'advances' && <PayrollMonthPicker month={month} onChange={changeMonth} />
        }
      />
      <nav aria-label="Payroll sections" className={panel + ' p-3'}>
        <label className="flex flex-wrap items-center gap-2 text-sm font-semibold lg:hidden">
          Payroll section
          <select
            value={section || ''}
            className={field + ' max-w-full'}
            onChange={e => router.push(payrollUrl(e.target.value, month))}
          >
            {['Payroll', 'Setup'].map(group => (
              <optgroup key={group} label={group}>
                {sections
                  .filter(item => item[3] === group)
                  .map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <div className="hidden divide-y divide-slate-100 dark:divide-slate-800 lg:block">
          {['Payroll', 'Setup'].map(group => (
            <div key={group} className="flex items-center gap-3 py-1.5">
              <span className="w-14 shrink-0 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {group}
              </span>
              <ul className="flex flex-wrap gap-1">
                {sections
                  .filter(item => item[3] === group)
                  .map(([id, label, Icon]) => {
                    const current = (section || '') === id;
                    return (
                      <li key={id}>
                        <Link
                          href={payrollUrl(id, month)}
                          aria-current={current ? 'page' : undefined}
                          className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition focus-visible:outline-indigo-500 ${current ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'}`}
                        >
                          <Icon size={16} aria-hidden="true" />
                          {label}
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button className={secondary} onClick={() => setRetry(n => n + 1)}>
            Retry
          </button>
        </p>
      ) : needsProfiles && !profiles ? (
        <p>Loading employees…</p>
      ) : (
        <div key={month}>{children({ period: month, profiles: profiles || [] })}</div>
      )}
    </PayrollPage>
  );
}
