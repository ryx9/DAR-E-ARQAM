import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';

export default function AssessmentNav() {
  const { pathname } = useRouter();
  const [isTeacher, setIsTeacher] = useState(false);

  useEffect(() => {
    setIsTeacher(localStorage.getItem('UserRole') === 'teacher');
  }, []);

  const links = isTeacher
    ? {
        '/marks': 'Tests & marks',
        '/reports': 'Review results',
      }
    : {
        '/admin/datesheet-builder': 'Plan exams',
        '/marks': 'Enter marks',
        '/reports': 'Review results',
      };

  return (
    <nav
      aria-label="Assessment workflow"
      className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-border/80 bg-card p-1 shadow-[var(--card-shadow)] print:hidden"
    >
      {Object.entries(links).map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? 'page' : undefined}
          className={`rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
            pathname === href
              ? 'bg-[hsl(var(--brand)/0.1)] text-[hsl(var(--brand))]'
              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
