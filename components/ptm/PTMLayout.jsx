import { CalendarDays } from 'lucide-react';
import AppPage from '../AppPage';
import { SURFACE_FIELD, SURFACE_PANEL } from '../PageHeader';

export const panel = SURFACE_PANEL;
export const control = SURFACE_FIELD;
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--brand))] disabled:cursor-not-allowed disabled:opacity-50';
export const primary = button + ' bg-[hsl(var(--brand))] text-white hover:opacity-95';
export const secondary =
  button + ' border border-border bg-card text-foreground hover:bg-muted/60';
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
    ? [{ label: 'Parent-Teacher Meetings', href: back }, { label: typeof title === 'string' ? title : 'Details' }]
    : [{ label: 'Parent-Teacher Meetings' }];

  return (
    <AppPage icon={CalendarDays} title={title} breadcrumbs={breadcrumbs} actions={action}>
      {children}
    </AppPage>
  );
}
