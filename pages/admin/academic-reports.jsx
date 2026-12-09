import { useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Navbar from '../../components/Navbar';

export default function AdminAcademicReportsRedirect() {
  const router = useRouter();

  useEffect(() => {
    void router.replace('/reports?tab=daily-rounds');
  }, [router]);

  return (
    <>
      <Head>
        <title>Academic Reports | DAR-E-ARQAM</title>
      </Head>
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <main className="mx-auto max-w-3xl px-4 pb-12 pt-28 text-sm text-muted-foreground">
          Opening Academic Reports…
        </main>
      </div>
    </>
  );
}
