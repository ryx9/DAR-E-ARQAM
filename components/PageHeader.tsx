import React from 'react';
import Breadcrumbs, { type BreadcrumbItem } from './Breadcrumbs';
import { cn } from '../lib/utils';

export const PAGE_SHELL = 'min-h-screen text-foreground';
export const PAGE_CONTAINER = 'mx-auto w-full max-w-7xl space-y-6 px-4 pb-10 pt-6 sm:px-6 lg:px-8';
export const SURFACE_PANEL = 'rounded-2xl border border-border/80 bg-card text-card-foreground shadow-sm';
export const TABLE_WRAPPER =
  'overflow-x-auto rounded-2xl border border-border/80 bg-card text-card-foreground shadow-sm';

interface PageHeaderProps {
  title: React.ReactNode;
  icon?: React.ComponentType<{ className?: string; size?: number }>;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  className?: string;
}

export default function PageHeader({
  title,
  icon: Icon,
  breadcrumbs,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('space-y-3 border-b border-border/70 pb-5 print:hidden', className)}>
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(var(--brand)/0.1)] text-[hsl(var(--brand))] ring-1 ring-inset ring-[hsl(var(--brand)/0.15)]">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
          )}
          <h1 className="truncate text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
