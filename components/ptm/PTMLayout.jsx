import { CalendarDays } from 'lucide-react';
import AppPage from '../AppPage';
import { SURFACE_FIELD, SURFACE_PANEL } from '../PageHeader';

export const panel = SURFACE_PANEL;
export const control = SURFACE_FIELD;
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-all duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';
export const primary =
  button +
  ' bg-brand text-brand-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_-4px_hsl(var(--brand)/0.5)] hover:bg-brand/90';
export const secondary =
  button + ' border border-border bg-card text-foreground shadow-sm hover:border-brand/35 hover:bg-accent/60';
export const muted = 'text-sm text-muted-foreground';

export function Notice({ children, error = false }) {
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={
        'rounded-xl border px-4 py-3 text-sm ' +
        (error
          ? 'border-destructive/30 bg-destructive/10 text-red-800 dark:text-red-200'
          : 'border-brand/25 bg-brand/10 text-foreground')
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
