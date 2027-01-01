import Link from 'next/link';
import { MessagesSquare } from 'lucide-react';
import AppPage from '../AppPage';
import { SURFACE_FIELD, SURFACE_PANEL } from '../PageHeader';
import { cn } from '../../lib/utils';

export const panel = SURFACE_PANEL;
export const field = SURFACE_FIELD;
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';
export const primary =
  button +
  ' bg-brand text-brand-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_12px_-4px_hsl(var(--brand)/0.5)] hover:bg-brand/90';
export const secondary =
  button + ' border border-border bg-card text-foreground shadow-sm hover:border-brand/35 hover:bg-accent/60';
export const muted = 'text-sm text-muted-foreground';

export function Notice({ children, error = false }) {
  if (!children) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={cn(
        'rounded-xl border px-4 py-3 text-sm',
        error
          ? 'border-destructive/30 bg-destructive/10 text-red-800 dark:text-red-200'
          : 'border-brand/25 bg-brand/10 text-foreground'
      )}
    >
      {children}
    </p>
  );
}

export default function MessagingLayout({ mode, title, children }) {
  const crumbLabel = mode === 'compose' ? 'Compose Notice' : 'Message Queue';

  return (
    <AppPage
      icon={MessagesSquare}
      title={title}
      breadcrumbs={[{ label: 'Messaging', href: '/messages' }, { label: crumbLabel }]}
      actions={
        <nav aria-label="Messaging" className={panel + ' flex gap-1 p-1'}>
          {[
            ['queue', '/messages', 'Message Queue'],
            ['compose', '/notice', 'Compose Notice'],
          ].map(([key, href, label]) => (
            <Link
              key={key}
              href={href}
              aria-current={mode === key ? 'page' : undefined}
              className={cn(
                'rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors',
                mode === key
                  ? 'bg-[hsl(var(--brand)/0.1)] text-[hsl(var(--brand))]'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
      }
    >
      {children}
    </AppPage>
  );
}
