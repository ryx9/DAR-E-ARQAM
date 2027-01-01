import React from 'react';
import { SURFACE_PANEL } from './PageHeader';
import { cn } from '../lib/utils';

export interface SurfaceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: 'none' | 'sm' | 'md';
}

export function SurfaceCard({
  padding = 'none',
  className,
  children,
  ...props
}: SurfaceCardProps) {
  const padClass =
    padding === 'sm' ? 'p-4' : padding === 'md' ? 'p-5 sm:p-6' : '';
  return (
    <div className={cn(SURFACE_PANEL, 'overflow-hidden', padClass, className)} {...props}>
      {children}
    </div>
  );
}

export interface SurfaceCardHeaderProps {
  title: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function SurfaceCardHeader({
  title,
  icon: Icon,
  count,
  actions,
  className,
}: SurfaceCardHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-muted/30 px-5 py-3.5',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {Icon && <Icon className="h-4 w-4 shrink-0 text-[hsl(var(--brand))]" aria-hidden="true" />}
        <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
        {count !== undefined && count !== null && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
            {count}
          </span>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: 'brand' | 'emerald' | 'amber' | 'rose' | 'violet' | 'slate';
  className?: string;
}

const STAT_TONES: Record<NonNullable<StatCardProps['tone']>, string> = {
  brand: 'bg-[hsl(var(--brand)/0.1)] text-[hsl(var(--brand))]',
  emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  slate: 'bg-muted text-muted-foreground',
};

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'brand',
  className,
}: StatCardProps) {
  return (
    <div className={cn(SURFACE_PANEL, 'p-4 sm:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        {Icon && (
          <span
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
              STAT_TONES[tone]
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="mt-2.5 text-2xl font-bold tracking-tight text-foreground tabular-nums">
        {value}
      </div>
      {sub && <p className="mt-1 truncate text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default SurfaceCard;
