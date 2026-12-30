import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useSchoolSession } from '../utils/schoolSession';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items, className = '' }) => {
  const { access } = useSchoolSession();
  const isAdmin = access?.role === 'admin' || access?.role === 'superadmin';
  const homeHref = isAdmin ? '/admin' : '/';

  return (
    <nav className={`flex items-center print:hidden ${className}`.trim()} aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <li className="inline-flex items-center">
          <Link href={homeHref} className="transition-colors hover:text-foreground">
            Home
          </Link>
        </li>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="inline-flex items-center gap-1.5">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
              {isLast || !item.href || item.href === '#' ? (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={isLast ? 'font-semibold text-foreground' : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <Link href={item.href} className="transition-colors hover:text-foreground">
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default Breadcrumbs;
