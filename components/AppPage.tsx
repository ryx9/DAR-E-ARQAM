import React from 'react';
import Head from 'next/head';
import Navbar from './Navbar';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from './PageHeader';
import type { BreadcrumbItem } from './Breadcrumbs';
import { cn } from '../lib/utils';

export interface AppPageProps {
  title: React.ReactNode;
  headTitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  printable?: boolean;
  hideHeader?: boolean;
  shellClassName?: string;
  mainClassName?: string;
  headerClassName?: string;
  children: React.ReactNode;
}

export default function AppPage({
  title,
  headTitle,
  icon,
  breadcrumbs,
  actions,
  printable = false,
  hideHeader = false,
  shellClassName,
  mainClassName,
  headerClassName,
  children,
}: AppPageProps) {
  const resolvedHeadTitle =
    headTitle || (typeof title === 'string' && title.trim() ? `${title} | DAR-E-ARQAM` : 'DAR-E-ARQAM');

  return (
    <>
      <Head>
        <title>{resolvedHeadTitle}</title>
      </Head>
      <div
        className={cn(
          PAGE_SHELL,
          'font-sans',
          printable && 'print:min-h-0 print:bg-white print:text-slate-900',
          shellClassName
        )}
      >
        <div className={printable ? 'print:hidden' : undefined}>
          <Navbar />
        </div>
        <main
          className={cn(
            PAGE_CONTAINER,
            printable && 'print:max-w-none print:space-y-4 print:p-0',
            mainClassName
          )}
        >
          {!hideHeader && (
            <PageHeader
              icon={icon}
              title={title}
              breadcrumbs={breadcrumbs}
              actions={actions}
              className={headerClassName}
            />
          )}
          {children}
        </main>
      </div>
    </>
  );
}
