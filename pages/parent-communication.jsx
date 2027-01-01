import Link from 'next/link';
import Navbar from '../components/Navbar';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../components/PageHeader';
import { BookOpen, CalendarDays, ChevronRight, MessageSquare } from 'lucide-react';

const tools = [
  {
    href: '/ptm',
    title: 'Parent-teacher meetings',
    text: 'Schedule meetings, invite parents and record attendance.',
    icon: CalendarDays,
    tone: 'from-violet-600 to-indigo-600',
  },
  {
    href: '/messages',
    title: 'Messages',
    text: 'Review, organise and manage the parent message queue.',
    icon: MessageSquare,
    tone: 'from-sky-600 to-cyan-600',
  },
  {
    href: '/diary',
    title: 'Class diary',
    text: 'Prepare daily class work and parent-facing diary updates.',
    icon: BookOpen,
    tone: 'from-emerald-600 to-teal-600',
  },
];

export default function ParentCommunication() {
  return (
    <div className={PAGE_SHELL}>
      <Navbar />
      <main className={PAGE_CONTAINER}>
        <PageHeader
          icon={MessageSquare}
          title="Parent Communication"
          breadcrumbs={[{ label: 'Parent Communication' }]}
        />
        <section className="grid gap-4 md:grid-cols-3">
          {tools.map(({ href, title, text, icon: Icon, tone }) => (
            <Link
              key={href}
              href={href}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-950/10 dark:border-white/10 dark:bg-white/[.03]"
            >
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${tone} text-white shadow-lg`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="mt-5 text-lg font-bold">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">{text}</p>
              <span className="mt-5 inline-flex items-center gap-1 text-sm font-bold text-indigo-600 dark:text-indigo-300">
                Open workspace{' '}
                <ChevronRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </section>
      </main>
    </div>
  );
}
