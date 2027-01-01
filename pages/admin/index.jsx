import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../utils/supabaseClient';
import Navbar from '../../components/Navbar';
import SchoolTools from '../../components/SchoolTools';
import { useSchoolSession } from '../../utils/schoolSession';
import PageHeader, { PAGE_CONTAINER, PAGE_SHELL } from '../../components/PageHeader';
import { StatCard } from '../../components/SurfaceCard';
import { Alert, AlertDescription } from '../../components/ui/alert';
import {
  Users,
  UserPlus,
  FileText,
  Banknote,
  HelpCircle,
  AlertCircle,
  CalendarDays,
  LayoutGrid,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '../../hooks/use-toast';
import { adminCanOpen } from '../../utils/adminDataAccess';

export default function AdminDashboard() {
  const router = useRouter();
  const { toast } = useToast();

  const { access } = useSchoolSession();
  const showStudents = access && adminCanOpen('/admin/crud', access);
  const showFees = access && adminCanOpen('/admin/invoices', access);
  const userName = access?.name?.trim();
  const [isLoading, setIsLoading] = useState(true);
  const [daysFilter, setDaysFilter] = useState(30); // <-- TS removed

  const [stats, setStats] = useState({
    totalStudents: 0,
    newAdmissions: 0,
    recentInquiries: 0,
    unresolvedComplaints: 0,
    recentInvoices: 0,
    uniquePayments: 0,
  });

  // Refetch when daysFilter changes
  useEffect(() => {
    if (access) fetchAdminStats();
  }, [daysFilter, access]);

  const fetchAdminStats = async () => {
    setIsLoading(true);

    // Calculate dynamically based on selected days
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() - daysFilter);
    const targetDateStr = targetDate.toISOString();

    try {
      // 1. Total number of students
      const { count: totalStudents } = showStudents
        ? await supabase.from('active_students').select('*', { count: 'exact', head: true })
        : { count: 0 };

      // 2. Admissions in the timeframe
      const { count: newAdmissions } = showStudents
        ? await supabase
            .from('active_students')
            .select('*', { count: 'exact', head: true })
            .gte('joining_date', targetDateStr)
        : { count: 0 };

      // 3. Inquiries in the timeframe
      const { count: recentInquiries } = showStudents
        ? await supabase
            .from('inquiries')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', targetDateStr)
        : { count: 0 };

      // 4. Unresolved complaints in the timeframe
      const { count: unresolvedComplaints } = await supabase
        .from('complaints')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', targetDateStr)
        .neq('status', 'Resolved')
        .neq('status', 'Closed');

      // 5. Total invoices generated in the timeframe
      const { count: recentInvoices } = showFees
        ? await supabase
            .from('fee_invoices')
            .select('*', { count: 'exact', head: true })
            .gte('created_at', targetDateStr)
        : { count: 0 };

      // 6. Distinct invoice payments in the timeframe
      let allPayments = [];
      let hasMore = Boolean(showFees);
      let page = 0;
      const limit = 1000;

      while (hasMore) {
        const { data, error } = await supabase
          .from('fee_payments')
          .select('invoice_id')
          .gte('paid_at', targetDateStr)
          .range(page * limit, (page + 1) * limit - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allPayments.push(...data);
          page++;
          if (data.length < limit) hasMore = false;
        } else {
          hasMore = false;
        }
      }

      const uniquePayments = new Set(allPayments.map(p => p.invoice_id)).size;

      setStats({
        totalStudents: totalStudents || 0,
        newAdmissions: newAdmissions || 0,
        recentInquiries: recentInquiries || 0,
        unresolvedComplaints: unresolvedComplaints || 0,
        recentInvoices: recentInvoices || 0,
        uniquePayments: uniquePayments || 0,
      });
    } catch (error) {
      console.error('Error fetching admin stats:', error);
      toast({ variant: 'destructive', title: 'Data Error', description: 'Failed to load stats.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={`${PAGE_SHELL} font-sans`}>
      <Navbar />

      <main className={`${PAGE_CONTAINER} pb-20`}>
        <PageHeader
          icon={LayoutGrid}
          title={`Welcome Back${userName ? `, ${userName}` : ''}`}
          breadcrumbs={[{ label: 'Admin Dashboard' }]}
          actions={
            <div className="flex items-center rounded-full border border-border/80 bg-card/95 p-1 shadow-surface backdrop-blur-sm">
              {[7, 30, 90, 365].map(days => (
                <button
                  key={days}
                  onClick={() => setDaysFilter(days)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors md:px-4 ${
                    daysFilter === days
                      ? 'bg-brand text-brand-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {days}d
                </button>
              ))}
            </div>
          }
        />
        {router.query.restricted === '1' && (
          <Alert variant="warning">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>
              Your account does not have access to that data. A superadmin can change your access in
              Manage Teachers.
            </AlertDescription>
          </Alert>
        )}

        {/* STATS WIDGETS */}
        {isLoading ? (
          <p role="status" className="text-sm text-muted-foreground">
            Loading dashboard figures…
          </p>
        ) : (
          <motion.div
            layout
            className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-6"
          >
            <AnimatePresence mode="popLayout">
              {showStudents && (
                <StatCard
                  key="total"
                  icon={Users}
                  label="Total Students"
                  value={stats.totalStudents.toLocaleString()}
                  tone="blue"
                  interactive
                />
              )}
              {showStudents && (
                <StatCard
                  key="new"
                  icon={UserPlus}
                  label="New Admissions"
                  value={stats.newAdmissions.toLocaleString()}
                  tone="indigo"
                  interactive
                />
              )}
              {showStudents && (
                <StatCard
                  key="inq"
                  icon={HelpCircle}
                  label="New Inquiries"
                  value={stats.recentInquiries.toLocaleString()}
                  tone="amber"
                  interactive
                />
              )}
              <StatCard
                key="comp"
                icon={AlertCircle}
                label="Active Complaints"
                value={stats.unresolvedComplaints.toLocaleString()}
                tone="rose"
                interactive
              />
              {showFees && (
                <StatCard
                  key="inv"
                  icon={FileText}
                  label="Invoices Generated"
                  value={stats.recentInvoices.toLocaleString()}
                  tone="orange"
                  interactive
                />
              )}
              {showFees && (
                <StatCard
                  key="paid"
                  icon={Banknote}
                  label="Invoices Paid"
                  value={stats.uniquePayments.toLocaleString()}
                  tone="emerald"
                  interactive
                />
              )}
            </AnimatePresence>
          </motion.div>
        )}

        <section aria-label="School tools" className="space-y-4">
          <div className="flex items-center gap-2.5 border-b border-border/70 pb-3">
            <LayoutGrid className="h-5 w-5 text-brand" />
            <h2 className="text-xl font-extrabold tracking-tight text-foreground">
              School Tools
            </h2>
          </div>
          <SchoolTools exclude={['/admin']} />
        </section>
      </main>
    </div>
  );
}
