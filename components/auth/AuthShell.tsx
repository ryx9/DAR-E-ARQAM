import React from 'react';
import Head from 'next/head';
import Navbar from '../Navbar';
import { PAGE_SHELL, SURFACE_PANEL } from '../PageHeader';
import { cn } from '../../lib/utils';

export interface AuthShellProps {
  headTitle?: string;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  footer?: React.ReactNode;
  cardClassName?: string;
  children: React.ReactNode;
}

export function AuthShell({
  headTitle = 'Sign In | DAR-E-ARQAM',
  title,
  subtitle,
  footer,
  cardClassName,
  children,
}: AuthShellProps) {
  return (
    <>
      <Head>
        <title>{headTitle}</title>
      </Head>
      <div className={cn(PAGE_SHELL, 'font-sans')}>
        <Navbar />
        <main className="mx-auto flex min-h-[calc(100vh-5.5rem)] w-full max-w-md flex-col items-center justify-center px-4 py-8">
          <div className={cn(SURFACE_PANEL, 'w-full p-6 sm:p-8', cardClassName)}>
            {(title || subtitle) && (
              <div className="mb-6 text-center">
                <div
                  className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-extrabold text-brand-foreground shadow-[0_10px_22px_-10px_hsl(var(--brand)/0.75),inset_0_1px_1px_rgba(255,255,255,0.4)] ring-1 ring-inset ring-white/25"
                  style={{
                    backgroundImage:
                      'linear-gradient(145deg, hsl(var(--brand)), hsl(var(--brand-deep)))',
                  }}
                  aria-hidden="true"
                >
                  D
                </div>
                {title && (
                  <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
                )}
                {subtitle && (
                  <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
                )}
              </div>
            )}
            {children}
          </div>
          {footer && (
            <p className="mt-4 text-center text-xs text-muted-foreground">{footer}</p>
          )}
        </main>
      </div>
    </>
  );
}

export default AuthShell;
