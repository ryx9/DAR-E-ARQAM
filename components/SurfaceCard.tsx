import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { SURFACE_PANEL } from './PageHeader';
import { cn } from '../lib/utils';

export const surfaceCardVariants = cva('overflow-hidden transition-all duration-200', {
  variants: {
    variant: {
      default: SURFACE_PANEL,
      interactive: `${SURFACE_PANEL} hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-surface-hover`,
      subtle: 'rounded-2xl border border-border/70 bg-muted/45 text-foreground',
      glass: 'panel-glass',
    },
    padding: {
      none: '',
      sm: 'p-4',
      md: 'p-5 sm:p-6',
    },
  },
  defaultVariants: {
    variant: 'default',
    padding: 'none',
  },
});

export interface SurfaceCardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof surfaceCardVariants> {}

export function SurfaceCard({
  variant,
  padding,
  className,
  children,
  ...props
}: SurfaceCardProps) {
  return (
    <div className={cn(surfaceCardVariants({ variant, padding }), className)} {...props}>
      {children}
    </div>
  );
}

export interface SurfaceCardHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function SurfaceCardHeader({
  title,
  subtitle,
  icon: Icon,
  count,
  actions,
  className,
}: SurfaceCardHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-border/75 bg-muted/35 px-5 py-3.5',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-semibold tracking-tight text-foreground">
              {title}
            </h2>
            {count !== undefined && count !== null && (
              <span className="rounded-full border border-border/60 bg-background/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                {count}
              </span>
            )}
          </div>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export type StatTone =
  | 'brand'
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'violet'
  | 'slate';

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: StatTone;
  interactive?: boolean;
  className?: string;
}

const STAT_TONES: Record<StatTone, { icon: string; hover: string }> = {
  brand: {
    icon: 'bg-brand/10 text-brand ring-1 ring-inset ring-brand/15',
    hover: 'hover:border-brand/35',
  },
  blue: {
    icon: 'bg-blue-500/10 text-blue-600 ring-1 ring-inset ring-blue-500/15 dark:text-blue-400',
    hover: 'hover:border-blue-500/35',
  },
  indigo: {
    icon: 'bg-indigo-500/10 text-indigo-600 ring-1 ring-inset ring-indigo-500/15 dark:text-indigo-400',
    hover: 'hover:border-indigo-500/35',
  },
  emerald: {
    icon: 'bg-emerald-500/10 text-emerald-600 ring-1 ring-inset ring-emerald-500/15 dark:text-emerald-400',
    hover: 'hover:border-emerald-500/35',
  },
  amber: {
    icon: 'bg-amber-500/10 text-amber-600 ring-1 ring-inset ring-amber-500/15 dark:text-amber-400',
    hover: 'hover:border-amber-500/35',
  },
  orange: {
    icon: 'bg-orange-500/10 text-orange-600 ring-1 ring-inset ring-orange-500/15 dark:text-orange-400',
    hover: 'hover:border-orange-500/35',
  },
  rose: {
    icon: 'bg-rose-500/10 text-rose-600 ring-1 ring-inset ring-rose-500/15 dark:text-rose-400',
    hover: 'hover:border-rose-500/35',
  },
  violet: {
    icon: 'bg-violet-500/10 text-violet-600 ring-1 ring-inset ring-violet-500/15 dark:text-violet-400',
    hover: 'hover:border-violet-500/35',
  },
  slate: {
    icon: 'bg-muted text-muted-foreground ring-1 ring-inset ring-border',
    hover: 'hover:border-border',
  },
};

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'brand',
  interactive = false,
  className,
}: StatCardProps) {
  const activeTone = STAT_TONES[tone] ?? STAT_TONES.brand;
  return (
    <div
      className={cn(
        SURFACE_PANEL,
        'p-4 sm:p-5 transition-all duration-200',
        interactive && `hover:-translate-y-0.5 hover:shadow-surface-hover ${activeTone.hover}`,
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase leading-snug tracking-wider text-muted-foreground">
          {label}
        </span>
        {Icon && (
          <span
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
              activeTone.icon
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="mt-2.5 text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-[1.75rem]">
        {value}
      </div>
      {sub && <p className="mt-1 truncate text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default SurfaceCard;
