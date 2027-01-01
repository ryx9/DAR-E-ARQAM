import Head from 'next/head';
import Navbar from '../Navbar';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../PageHeader';
import styles from './PayrollAppearance.module.css';

export function PayrollHeading({ icon, title, actions, breadcrumbs }) {
  return (
    <>
      {typeof title === 'string' && (
        <Head>
          <title>{title} | DAR-E-ARQAM</title>
        </Head>
      )}
      <PageHeader icon={icon} title={title} actions={actions} breadcrumbs={breadcrumbs} />
    </>
  );
}

export default function PayrollPage({ children, printable = false }) {
  return (
    <div className={`${PAGE_SHELL} font-sans print:min-h-0 print:bg-white print:text-slate-900`}>
      <div className="print:hidden">
        <Navbar />
      </div>
      <main
        className={`${styles.workspace} ${PAGE_CONTAINER} ${printable ? 'print:max-w-none print:p-0 print:pt-0' : ''}`}
      >
        {children}
      </main>
    </div>
  );
}
