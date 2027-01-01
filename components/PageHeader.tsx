import React from 'react';
import Head from 'next/head';
import Breadcrumbs, { type BreadcrumbItem } from './Breadcrumbs';
import { cn } from '../lib/utils';

export const PAGE_SHELL = 'min-h-screen text-foreground';
export const PAGE_CONTAINER = 'mx-auto w-full max-w-7xl space-y-6 px-4 pb-12 pt-6 sm:px-6 lg:px-8';
export const SURFACE_PANEL =
  'rounded-2xl border border-border/80 bg-card/95 text-card-foreground shadow-surface backdrop-blur-sm';
export const SURFACE_SUBTLE =
  'rounded-xl border border-border/70 bg-muted/45 text-foreground';
export const SURFACE_FIELD =
  'flex h-10 w-full min-w-0 rounded-xl border border-input bg-background/85 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors hover:border-brand/40 focus:border-brand focus:bg-card focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:opacity-50';
export const TABLE_WRAPPER =
  'overflow-x-auto rounded-2xl border border-border/80 bg-card/95 text-card-foreground shadow-surface backdrop-blur-sm';

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  className?: string;
  skipHeadTitle?: boolean;
}

export default function PageHeader({
  title,
  subtitle,
  icon: Icon,
  breadcrumbs,
  actions,
  className,
  skipHeadTitle = false,
}: PageHeaderProps) {
  return (
    <>
      {!skipHeadTitle && typeof title === 'string' && title.trim() && (
        <Head>
          <title>{title} | DAR-E-ARQAM</title>
        </Head>
      )}
      <header className={cn('space-y-3 border-b border-border/70 pb-5 print:hidden', className)}>
        {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {Icon && (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] ring-1 ring-inset ring-brand/20 dark:shadow-none">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-0.5 truncate text-sm text-muted-foreground">{subtitle}</p>
              )}
            </div>
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </header>
    </>
  );
}
