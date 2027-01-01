import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import {
  BookOpen,
  MessageCircle,
  Book,
  Download,
  FileText,
  Heart,
  Globe,
  HelpCircle,
} from 'lucide-react';
import { PAGE_CONTAINER, PAGE_SHELL } from '../components/PageHeader';
import { SurfaceCard } from '../components/SurfaceCard';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { ThemeToggle } from '../components/ThemeToggle';

const syllabusData = [
  {
    id: '01',
    grade: 'Play Group',
    category: 'Preschool',
    description: 'Basic Concepts, Phonics & General Assessment',
    link: 'https://drive.google.com/file/d/15WVrQJ5vSqmhr8el68JP_Q4aF4aRpKdN/view?usp=sharing',
  },
  {
    id: '02',
    grade: 'Nursery',
    category: 'Preschool',
    description: 'Early Childhood Education & Activity Based Learning',
    link: 'https://drive.google.com/file/d/1qTuOQ-rJ3wdNFeuCb46O0anrB2-c-_vr/view?usp=sharing',
  },
  {
    id: '03',
    grade: 'Prep',
    category: 'Preschool',
    description: 'School Readiness & Foundational Phonics',
    link: 'https://drive.google.com/file/d/11IPtJmhCU4ousXVVR8SfogdlyskAMlQr/view?usp=sharing',
  },
  {
    id: '04',
    grade: 'Class 1',
    category: 'Primary',
    description: 'English, Urdu, Mathematics Basics & Nazra',
    link: 'https://drive.google.com/file/d/1gNwazxKXzyQ9V4b6wq7hMEtLFZ7XTBZI/view?usp=sharing',
  },
  {
    id: '05',
    grade: 'Class 2',
    category: 'Primary',
    description: 'Reading Fluency & Foundational Learning',
    link: 'https://drive.google.com/file/d/1cf_rBAk7foX2yNGxkmyV-4LAsmdnvPQf/view?usp=sharing',
  },
  {
    id: '06',
    grade: 'Class 3',
    category: 'Primary',
    description: 'Core Subjects Development & Science Intro',
    link: 'https://drive.google.com/file/d/1miGFuBjyNGF3xOe5imfy0X_Ou2Vxh5qq/view?usp=sharing',
  },
  {
    id: '07',
    grade: 'Class 4',
    category: 'Primary',
    description: 'Advanced Primary Concepts & Comprehension',
    link: 'https://drive.google.com/file/d/1YTm6ZmLuTys8IYhibZlf2SZpAupSOJWt/view?usp=sharing',
  },
  {
    id: '08',
    grade: 'Class 5',
    category: 'Primary',
    description: 'Primary Board Preparation Syllabus',
    link: 'https://drive.google.com/file/d/1uUHUf1ptmvB1r9fmNkep4Zd2TCp-F9fP/view?usp=sharing',
  },
  {
    id: '09',
    grade: 'Class 6',
    category: 'Middle School',
    description: 'Middle School Transition & Core Sciences',
    link: 'https://drive.google.com/file/d/1wDQePi8GqEXZvE3EsMlL9WLsl0kyViR2/view?usp=sharing',
  },
  {
    id: '10',
    grade: 'Class 7',
    category: 'Middle School',
    description: 'Standardized Middle School Curriculum',
    link: 'https://drive.google.com/file/d/1_4dJJB6-E0uKDyo4sWRajbS6SZ1boaBe/view?usp=sharing',
  },
  {
    id: '11',
    grade: 'Class 8',
    category: 'Middle School',
    description: 'Middle School Board Exam Preparation',
    link: 'https://drive.google.com/file/d/1jKB65pOIvRu4yTJXKgRiDU1s4Ql9dbyV/view?usp=sharing',
  },
];

export default function AdmissionSyllabusPage() {
  const whatsappNumber = '923234447292';
  const whatsappMessage = encodeURIComponent(
    'Hello! I am looking at the admission test syllabus. Can you provide more details about the admission process?'
  );
  const whatsappLink = `https://wa.me/${whatsappNumber}?text=${whatsappMessage}`;

  return (
    <>
      <Head>
        <title>Admission Test Syllabus | DAR-E-ARQAM</title>
      </Head>

      <div className={`${PAGE_SHELL} relative overflow-x-hidden font-sans`}>
        {/* Floating glass header matching app navbar */}
        <div className="sticky top-3 z-50 px-3 sm:px-5">
          <nav className="navbar-glass mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-3 sm:px-4">
            <Link href="/" className="group flex items-center gap-3 no-underline">
              <span
                className="jelly flex h-10 w-10 items-center justify-center rounded-full text-brand-foreground shadow-[0_8px_18px_-8px_hsl(var(--brand)/0.8),inset_0_2px_2px_rgba(255,255,255,0.45)] ring-1 ring-inset ring-white/30"
                style={{
                  backgroundImage:
                    'linear-gradient(145deg, hsl(var(--brand)), hsl(var(--brand-deep)))',
                }}
              >
                <BookOpen size={19} strokeWidth={2.2} />
              </span>
              <span className="flex flex-col">
                <span className="text-base font-extrabold leading-none tracking-tight text-foreground sm:text-lg">
                  DAR-E-ARQAM
                </span>
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-brand sm:text-[11px]">
                  School System
                </span>
              </span>
            </Link>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Button asChild size="sm" className="rounded-full px-4">
                <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" />
                  <span>Contact Us</span>
                </a>
              </Button>
            </div>
          </nav>
        </div>

        <main className={`${PAGE_CONTAINER} space-y-14 pb-20 pt-10 sm:pt-14`}>
          {/* FOCUSED HERO SECTION */}
          <section className="mx-auto max-w-3xl text-center">
            <Badge variant="default" className="mb-5 px-3.5 py-1.5 text-xs">
              <FileText className="h-3.5 w-3.5" />
              <span>Academic Year 2026</span>
            </Badge>

            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-foreground sm:text-5xl md:text-6xl">
              Admission Test <span className="text-brand">Syllabus</span>
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Download the official class-wise preparation outlines to help your child confidently
              prepare for the Dar-e-Arqam entrance exams.
            </p>
          </section>

          {/* MAIN CONTENT: SYLLABUS GRID */}
          <section aria-label="Class-wise admission syllabus">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 xl:gap-5">
              {syllabusData.map(item => (
                <SurfaceCard
                  key={item.id}
                  variant="interactive"
                  padding="md"
                  className="group flex flex-col justify-between"
                >
                  <div className="mb-6">
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-sm font-bold tabular-nums text-brand ring-1 ring-inset ring-brand/15 transition-colors group-hover:bg-brand group-hover:text-brand-foreground">
                        {item.id}
                      </span>
                      <Badge variant="secondary" className="text-[11px] uppercase tracking-wider">
                        {item.category}
                      </Badge>
                    </div>

                    <h3 className="text-lg font-bold tracking-tight text-foreground transition-colors group-hover:text-brand">
                      {item.grade}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>

                  <Button asChild variant="outline" className="w-full group-hover:border-brand/40">
                    <a href={item.link} target="_blank" rel="noopener noreferrer">
                      <Download className="h-4 w-4" />
                      <span>Download PDF</span>
                    </a>
                  </Button>
                </SurfaceCard>
              ))}
            </div>
          </section>

          {/* SUBTLE MARKETING SECTION */}
          <SurfaceCard padding="md" className="p-6 sm:p-10">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                Why to choose DAR-E-ARQAM
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
                A balanced approach combining modern academic excellence with deep-rooted Islamic
                values.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
              <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left md:flex-col md:items-center md:text-center">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand/10 text-brand ring-1 ring-inset ring-brand/15">
                  <Globe className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">SNC Approved</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Single National Curriculum tailored for modern, competitive academic excellence.
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left md:flex-col md:items-center md:text-center">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-info/12 text-info ring-1 ring-inset ring-info/20">
                  <Book className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Quranic Studies</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Compulsory Nazra & dedicated optional Hifz-e-Quran programs led by expert
                    scholars.
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:items-start sm:text-left md:flex-col md:items-center md:text-center">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-warning/15 text-warning ring-1 ring-inset ring-warning/25">
                  <Heart className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Character Building</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Deep focus on Tarbiyah, ethics, and moral values aligned with Islamic teachings.
                  </p>
                </div>
              </div>
            </div>
          </SurfaceCard>

          {/* BOTTOM CTA */}
          <section className="mx-auto max-w-4xl text-center">
            <div
              className="relative overflow-hidden rounded-2xl border border-white/15 p-8 text-brand-foreground shadow-surface-lg sm:p-12"
              style={{
                backgroundImage:
                  'linear-gradient(135deg, hsl(var(--brand)) 0%, hsl(var(--brand-deep)) 100%)',
              }}
            >
              <div className="relative z-10">
                <HelpCircle className="mx-auto mb-4 h-10 w-10 text-white/85" />
                <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  Have Questions About Admissions?
                </h2>
                <p className="mx-auto mb-8 mt-3 max-w-xl text-sm text-white/85 sm:text-base">
                  Our admissions team is ready to guide you through the process, test dates, and fee
                  structures.
                </p>
                <Button
                  asChild
                  size="lg"
                  className="rounded-full bg-white px-8 font-bold text-[hsl(var(--brand-deep))] shadow-lg hover:bg-white/90"
                >
                  <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="h-5 w-5 text-brand" />
                    <span>Chat on WhatsApp</span>
                  </a>
                </Button>
              </div>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
