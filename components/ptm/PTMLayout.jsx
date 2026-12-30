import { CalendarDays } from 'lucide-react';
import Navbar from '../Navbar';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../PageHeader';

export const panel = 'rounded-2xl border border-border/80 bg-card text-card-foreground shadow-sm';
export const control =
  'min-h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:focus:ring-indigo-900/30';
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50';
export const primary = button + ' bg-blue-600 text-white hover:bg-blue-700';
export const secondary =
  button +
  ' border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';
export const muted = 'text-sm text-muted-foreground';

export function Notice({ children, error = false }) {
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        'rounded-xl border p-3 text-sm ' +
        (error
          ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
          : 'border-indigo-100 bg-indigo-50 text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-100')
      }
    >
      {children}
    </p>
  );
}

export function Empty({ children }) {
  return <p className={muted + ' px-4 py-10 text-center'}>{children}</p>;
}

export default function PTMLayout({ title, back, action, children }) {
  const breadcrumbs = back
    ? [{ label: 'PTM Meetings', href: back }, { label: typeof title === 'string' ? title : 'Details' }]
    : [{ label: 'PTM Meetings' }];

  return (
    <div className={`${PAGE_SHELL} font-sans`}>
      <Navbar />
      <main className={PAGE_CONTAINER}>
        <PageHeader icon={CalendarDays} title={title} breadcrumbs={breadcrumbs} actions={action} />
        {children}
      </main>
    </div>
  );
}
