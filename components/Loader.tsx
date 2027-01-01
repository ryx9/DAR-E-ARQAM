import React from 'react';
import { LoaderCircle } from 'lucide-react';

type LoaderProps = {
  small?: boolean;
  fullScreen?: boolean;
  className?: string;
};

export default function Loader({ small = false, fullScreen = false, className = '' }: LoaderProps) {
  if (small) {
    return (
      <span role="status" aria-label="Loading" className={`inline-flex items-center justify-center ${className}`}>
        <LoaderCircle aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />
        <span className="sr-only">Loading</span>
      </span>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${fullScreen ? 'fixed inset-0 z-50 bg-background/85 backdrop-blur-xl' : 'min-h-32 w-full'} flex flex-col items-center justify-center px-6 py-8 ${className}`}
    >
      <LoaderCircle aria-hidden="true" strokeWidth={1.75} className="h-9 w-9 text-brand motion-safe:animate-spin" />
      <span className="mt-3 text-sm font-medium text-muted-foreground">Loading…</span>
    </div>
  );
}
