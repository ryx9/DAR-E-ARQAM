import Link from 'next/link';
import { MessagesSquare } from 'lucide-react';
import Navbar from '../Navbar';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../PageHeader';
import { cn } from '../../lib/utils';

export const panel = 'rounded-2xl border border-border/80 bg-card text-card-foreground shadow-sm';
export const field =
  'min-h-10 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:focus:ring-indigo-900/30';
const button =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50';
export const primary = button + ' bg-blue-600 text-white hover:bg-blue-700';
export const secondary =
  button +
  ' border border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700';
export const muted = 'text-sm text-muted-foreground';

export function Notice({ children, error = false }) {
  if (!children) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={cn(
        'rounded-xl border px-4 py-3 text-sm',
        error
          ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200'
          : 'border-indigo-100 bg-indigo-50 text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-100'
      )}
    >
      {children}
    </p>
  );
}

export default function MessagingLayout({ mode, title, children }) {
  const crumbLabel = mode === 'compose' ? 'Compose Notice' : 'Message Queue';

  return (
    <div className={PAGE_SHELL}>
      <Navbar />
      <main className={PAGE_CONTAINER}>
        <PageHeader
          icon={MessagesSquare}
          title={title}
          breadcrumbs={[
            { label: 'Messaging', href: '/messages' },
            { label: crumbLabel },
          ]}
          actions={
            <nav aria-label="Messaging" className={panel + ' flex gap-1 p-1'}>
              {[
                ['queue', '/messages', 'Message queue'],
                ['compose', '/notice', 'Compose notice'],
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
        />
        {children}
      </main>
    </div>
  );
}
