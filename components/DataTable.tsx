import React from 'react';
import { SurfaceCard, SurfaceCardHeader } from './SurfaceCard';
import { cn } from '../lib/utils';

export interface DataTableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  compact?: boolean;
  wrapperClassName?: string;
}

export function DataTable({
  compact = false,
  className,
  wrapperClassName,
  children,
  ...props
}: DataTableProps) {
  return (
    <div className={cn('overflow-x-auto', wrapperClassName)}>
      <table
        className={cn('data-table', compact && 'data-table-compact', className)}
        {...props}
      >
        {children}
      </table>
    </div>
  );
}

export interface DataTableCardProps {
  title?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  count?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function DataTableCard({
  title,
  icon,
  count,
  actions,
  className,
  children,
}: DataTableCardProps) {
  return (
    <SurfaceCard className={className}>
      {title && <SurfaceCardHeader title={title} icon={icon} count={count} actions={actions} />}
      {children}
    </SurfaceCard>
  );
}

export default DataTable;
