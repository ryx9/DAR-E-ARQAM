'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '../../../utils/supabaseClient';
import { parentMessage, feeLines, rupees, messageDate } from '../../../utils/parentMessages';
import Navbar from '../../../components/Navbar';
import Loader from '../../../components/Loader';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../../components/ui/dialog';
import { useToast } from '../../../hooks/use-toast';
import { printReceipt } from '../../../utils/printReceipt';
import {
  DAILY_LATE_FEE,
  LATE_PAYMENT_FINE_TYPE,
  buildLateFineDescription,
  computePaymentWithFine,
  getLateDays,
  roundCurrency,
  statusAfterPayment,
  suggestedLateFine,
} from '../../../utils/lateFeeFine.mjs';
import {
  AlertCircle,
  ArrowLeft,
  Printer,
  CreditCard,
  Ban,
  ArrowRight,
  Clock,
  History,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Wallet,
  Search,
  FileQuestion,
  Banknote,
  Smartphone,
  UserRound,
} from 'lucide-react';

const todayLocal = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

export default function PayInvoiceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const invoiceId = searchParams.get('invoice_id');
  const { toast } = useToast();

  // --- State ---
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const [invoice, setInvoice] = useState(null);
  const [student, setStudent] = useState(null);
  const [details, setDetails] = useState([]);

  // Blocking State
  const [newerInvoiceId, setNewerInvoiceId] = useState(null);
  const [notFound, setNotFound] = useState(false);

  // Data Maps
  const [paidHistoryMap, setPaidHistoryMap] = useState({});
  const [paymentInputs, setPaymentInputs] = useState({});
  const [notes, setNotes] = useState('');

  // Late Payment Fine State
  const [applyLateFine, setApplyLateFine] = useState(false);
  const [lateFineInput, setLateFineInput] = useState('');
  const [lateFineNote, setLateFineNote] = useState('');

  // Payment Method State
  const [paymentMethod, setPaymentMethod] = useState('cash'); // Default: Cash
  const [paymentDate, setPaymentDate] = useState(todayLocal());

  // Manual Entry State
  const [manualIdInput, setManualIdInput] = useState('');

  // Notification Toggle State (Checked by default)
  const [sendMessageToParent, setSendMessageToParent] = useState(true);

  // SuperAdmin State
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  // --- Check SuperAdmin Role from localStorage ---
  useEffect(() => {
    const role = localStorage.getItem('UserRole');
    setIsSuperAdmin(role === 'superadmin');
  }, []);

  // --- Fetch Data ---
  useEffect(() => {
    if (!invoiceId) {
      setLoading(false);
      setNotFound(false);
      return;
    }
    setNotFound(false);
    fetchInvoiceData();
  }, [invoiceId]);

  const fetchInvoiceData = async () => {
    try {
      setLoading(true);
      setApplyLateFine(false);
      setLateFineInput('');
      setLateFineNote('');

      const { data: invData, error: invError } = await supabase
        .from('fee_invoices')
        .select('*')
        .eq('id', invoiceId)
        .maybeSingle();

      if (invError) throw invError;

      if (!invData) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      setInvoice(invData);

      if (invData.student_id) {
        // Updated Supabase join: select classes(id, name)
        const { data: stuData } = await supabase
          .from('students')
          .select('*, classes(id, name)')
          .eq('studentid', invData.student_id)
          .single();
        setStudent(stuData);

        const { data: newerData } = await supabase
          .from('fee_invoices')
          .select('id, invoice_date')
          .eq('student_id', invData.student_id)
          .gt('invoice_date', invData.invoice_date)
          .neq('status', 'expired')
          .order('invoice_date', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (newerData) {
          setNewerInvoiceId(newerData.id);
          setLoading(false);
          return;
        }
      }

      const { data: detData, error: detError } = await supabase
        .from('fee_invoice_details')
        .select('*')
        .eq('invoice_id', invoiceId)
        .order('id');
      if (detError) throw detError;
      setDetails(detData);

      const { data: payHistory, error: payError } = await supabase
        .from('fee_payments')
        .select('invoice_detail_id, amount')
        .eq('invoice_id', invoiceId);
      if (payError) throw payError;

      const historyMap = {};
      payHistory.forEach(p => {
        if (p.invoice_detail_id) {
          historyMap[p.invoice_detail_id] = (historyMap[p.invoice_detail_id] || 0) + p.amount;
        }
      });
      setPaidHistoryMap(historyMap);

      const initialInputs = {};
      detData.forEach(d => {
        initialInputs[d.id] = 0;
      });
      setPaymentInputs(initialInputs);
    } catch (error) {
      console.error(error);
      toast({ title: 'Error fetching data', description: error.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  // --- Calculations ---
  const handleAmountChange = (detailId, val) => {
    if (parseFloat(val) < 0) return;
    const numVal = val === '' ? 0 : parseFloat(val);
    setPaymentInputs(prev => ({ ...prev, [detailId]: numVal }));
  };

  const handleLateFineChange = val => {
    if (val !== '' && parseFloat(val) < 0) return;
    setLateFineInput(val);
  };

  const effectivePaymentDate = isSuperAdmin && paymentDate ? paymentDate : todayLocal();
  const daysLate = getLateDays(invoice?.due_date, effectivePaymentDate);
  const suggestedFine = suggestedLateFine(invoice?.due_date, effectivePaymentDate);
  const defaultFineDescription = buildLateFineDescription({
    dueDate: invoice?.due_date,
    daysLate,
  });

  const {
    calculatedDetails,
    isAnyItemOverpaying,
    normalizedFineAmount,
    fineMissingOrInvalid,
    totalPayingNow,
    totalPreviouslyPaid,
    baseGrandTotal: grandTotal,
    updatedGrandTotal,
    globalBalance,
    effectiveBalanceDue,
  } = computePaymentWithFine({
    details,
    paidHistoryMap,
    paymentInputs,
    grandTotal: invoice?.total_amount || 0,
    applyLateFine,
    fineAmount: lateFineInput,
  });

  // --- Handlers ---
  const handleManualIdSubmit = e => {
    e.preventDefault();
    if (!manualIdInput.trim()) return;
    router.push(`?invoice_id=${manualIdInput.trim()}`);
  };

  const handlePaymentSubmit = async () => {
    if (submitting || totalPayingNow <= 0 || isAnyItemOverpaying || fineMissingOrInvalid) return;
    setSubmitting(true);

    const hasLateFine = applyLateFine && normalizedFineAmount > 0;
    const targetInvoiceId = invoice?.id ?? invoiceId;
    let insertedFineDetail = null;
    let totalUpdated = false;
    let previousInvoiceTotal = grandTotal;

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user)
        throw new Error('Your cashier session could not be verified. Please sign in again.');
      const { data: cashier, error: cashierError } = await supabase
        .from('profiles')
        .select('id,name,email')
        .eq('id', user.id)
        .single();
      if (cashierError || !cashier)
        throw new Error(
          'Your cashier profile could not be found. Please contact an administrator.'
        );
      const cashierName = cashier.name || cashier.email || 'Accounts Office';
      const paidAt = isSuperAdmin
        ? new Date(`${paymentDate}T12:00:00`).toISOString()
        : new Date().toISOString();

      // Reload latest invoice total and payments so appending a fine never uses stale figures.
      const [
        { data: freshInvoice, error: freshInvErr },
        { data: freshPayments, error: freshPayErr },
      ] = await Promise.all([
        supabase
          .from('fee_invoices')
          .select('id, total_amount, status')
          .eq('id', targetInvoiceId)
          .single(),
        supabase.from('fee_payments').select('amount').eq('invoice_id', targetInvoiceId),
      ]);
      if (freshInvErr || !freshInvoice) {
        throw freshInvErr || new Error('Could not load the latest invoice record.');
      }
      if (freshPayErr) throw freshPayErr;
      if (freshInvoice.status === 'expired') {
        throw new Error('This invoice is marked expired and cannot accept new payments.');
      }

      previousInvoiceTotal = roundCurrency(freshInvoice.total_amount || 0);
      const freshPreviouslyPaid = roundCurrency(
        (freshPayments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
      );
      const finalGrandTotal = hasLateFine
        ? roundCurrency(previousInvoiceTotal + normalizedFineAmount)
        : previousInvoiceTotal;

      if (hasLateFine) {
        const fineDescription = buildLateFineDescription({
          dueDate: invoice?.due_date,
          daysLate,
          customNote: lateFineNote,
        });

        const { data: fineDetail, error: fineDetailError } = await supabase
          .from('fee_invoice_details')
          .insert({
            invoice_id: targetInvoiceId,
            fee_type: LATE_PAYMENT_FINE_TYPE,
            description: fineDescription,
            amount: normalizedFineAmount,
          })
          .select()
          .single();
        if (fineDetailError) throw fineDetailError;
        insertedFineDetail = fineDetail;

        const { error: totalUpdateError } = await supabase
          .from('fee_invoices')
          .update({ total_amount: finalGrandTotal })
          .eq('id', targetInvoiceId);
        if (totalUpdateError) throw totalUpdateError;
        totalUpdated = true;
      }

      const paymentInserts = [];
      calculatedDetails.forEach(item => {
        if (item.payingNow > 0) {
          paymentInserts.push({
            invoice_id: targetInvoiceId,
            invoice_detail_id: item.id,
            amount: item.payingNow,
            payment_method: paymentMethod,
            notes: notes,
            paid_at: paidAt,
            cashier_profile_id: cashier.id,
          });
        }
      });

      if (insertedFineDetail) {
        paymentInserts.push({
          invoice_id: targetInvoiceId,
          invoice_detail_id: insertedFineDetail.id,
          amount: normalizedFineAmount,
          payment_method: paymentMethod,
          notes: notes,
          paid_at: paidAt,
          cashier_profile_id: cashier.id,
        });
      }

      if (paymentInserts.length > 0) {
        const { error: payError } = await supabase.from('fee_payments').insert(paymentInserts);
        if (payError) throw payError;
      }

      const totalPaidAfter = roundCurrency(freshPreviouslyPaid + totalPayingNow);
      const newStatus = statusAfterPayment(finalGrandTotal, totalPaidAfter);

      const { error: invoiceUpdateError } = await supabase
        .from('fee_invoices')
        .update({ status: newStatus })
        .eq('id', targetInvoiceId);
      if (invoiceUpdateError) throw invoiceUpdateError;

      const balanceAfterPayment = Math.max(0, roundCurrency(finalGrandTotal - totalPaidAfter));
      const parentPhone = String(student?.mobilenumber || '').trim();

      // SET STUDENT TO ACTIVE IF STATUS WAS invoice_generated AND ANY PAYMENT RECEIVED
      if (totalPayingNow > 0 && student?.studentid && student?.status === 'invoice_generated') {
        const { error: activeStatusError } = await supabase
          .from('students')
          .update({ status: 'active' })
          .eq('studentid', student.studentid);

        if (activeStatusError) {
          console.error('Failed to update student status to active:', activeStatusError);
        }
      }

      // CLEAR STUDENT IF FULLY PAID
      if (totalPaidAfter >= finalGrandTotal && student?.studentid) {
        const { error: studentUpdateError } = await supabase
          .from('students')
          .update({ Clear: true })
          .eq('studentid', student.studentid);

        if (studentUpdateError) {
          console.error('Failed to update student clear status:', studentUpdateError);
        }
      }

      const receiptItems = insertedFineDetail
        ? [
            ...calculatedDetails,
            {
              ...insertedFineDetail,
              totalAmount: normalizedFineAmount,
              alreadyPaid: 0,
              remainingBalance: normalizedFineAmount,
              payingNow: normalizedFineAmount,
              isOver: false,
              isFullyPaid: true,
            },
          ]
        : calculatedDetails;

      // GENERATE & INSERT WHATSAPP MESSAGE (Conditional)
      if (sendMessageToParent && parentPhone) {
        const receiptText = parentMessage(
          'Fee payment receipt',
          [
            `Student: ${student?.name} · DAS ${student?.studentid}`,
            student?.classes?.name && `Class: ${student.classes.name}`,
            `Invoice #${targetInvoiceId}`,
            `Payment date: ${messageDate(paidAt)}`,
            ...feeLines(receiptItems.map(item => [item.fee_type, item.payingNow])),
            `*Paid: ${rupees(totalPayingNow)}*`,
            `Payment method: ${paymentMethod.toUpperCase()}`,
            `Remaining balance: ${rupees(balanceAfterPayment)}`,
            `Received by: ${cashierName}`,
          ],
          'Please retain this receipt for your records.',
          'Accounts Office'
        );

        const { error: msgError } = await supabase.from('messages').insert({
          student_id: student?.studentid,
          class_id: student?.class_id,
          text: receiptText,
          number: parentPhone,
        });

        if (msgError) {
          console.error('Message Table Insert Error:', msgError);
          toast({
            title: 'Note',
            description: 'Payment recorded, but failed to queue the WhatsApp notification.',
            variant: 'default',
          });
        }
      }

      // Start printing before navigating away so the browser has a live receipt frame.
      await printReceipt({
        student,
        invoiceId: targetInvoiceId,
        items: receiptItems,
        totalPaidNow: totalPayingNow,
        balanceAfterPayment,
        receiptDate: paidAt,
        cashierName,
      });

      router.replace('/admin/invoices');
    } catch (error) {
      if (totalUpdated) {
        await supabase
          .from('fee_invoices')
          .update({ total_amount: previousInvoiceTotal })
          .eq('id', targetInvoiceId);
      }
      if (insertedFineDetail?.id) {
        await supabase.from('fee_invoice_details').delete().eq('id', insertedFineDetail.id);
      }
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
      setSubmitting(false);
    }
  };

  // --- Styles ---
  // Solidified dark mode backgrounds to prevent text blending issues
  const pageBackground = `min-h-screen pb-20 transition-colors duration-300
    bg-gray-50 dark:bg-slate-950
    text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-500/30`;

  const cardClass = `relative overflow-hidden rounded-xl transition-all duration-300
    bg-white border border-gray-200 shadow-sm
    dark:bg-slate-900 dark:border-slate-800 dark:shadow-none`;

  if (loading)
    return (
      <div className="h-screen flex items-center justify-center bg-gray-50 dark:bg-slate-950">
        <Loader />
      </div>
    );

  // --- NOT FOUND VIEW ---
  if (notFound) {
    return (
      <>
        <Navbar />
        <div className={pageBackground + ' flex items-center justify-center pt-20'}>
          <div
            className={`${cardClass} max-w-lg w-full text-center space-y-6 p-8 border-orange-200 bg-orange-50 dark:bg-orange-950/40 dark:border-orange-500/30`}
          >
            <div className="w-20 h-20 bg-orange-100 dark:bg-orange-500/20 rounded-full flex items-center justify-center mx-auto border border-orange-200 dark:border-orange-500/30">
              <FileQuestion className="w-10 h-10 text-orange-600 dark:text-orange-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
                Invoice Not Found
              </h1>
              <p className="text-gray-600 dark:text-orange-200">
                We couldn't locate an invoice with ID <strong>#{invoiceId}</strong>. It may have
                been deleted or the ID is incorrect.
              </p>
            </div>
            <div className="flex flex-col gap-3 pt-4">
              <Button
                size="lg"
                onClick={() => router.push('/admin/fee/pay')}
                className="w-full bg-orange-600 hover:bg-orange-700 text-white"
              >
                Try Another ID
              </Button>
              <Button
                variant="ghost"
                onClick={() => router.push('/admin/invoices')}
                className="text-slate-700 dark:text-slate-300"
              >
                Return to Dashboard
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

  // --- MANUAL ENTRY VIEW ---
  if (!invoiceId) {
    return (
      <>
        <Navbar />
        <div className={pageBackground + ' flex items-center justify-center pt-20'}>
          <div className={`${cardClass} max-w-md w-full text-center space-y-6 p-8`}>
            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto border border-blue-100 dark:border-blue-800">
              <Search className="w-8 h-8 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
                Find Invoice
              </h1>
              <p className="text-gray-600 dark:text-blue-300 text-sm">
                Please enter the Invoice ID to proceed.
              </p>
            </div>
            <form onSubmit={handleManualIdSubmit} className="space-y-4 pt-2">
              <div className="space-y-2 text-left">
                <Label className="text-xs uppercase font-bold text-gray-500 dark:text-slate-400">
                  Invoice ID
                </Label>
                <Input
                  autoFocus
                  placeholder="e.g. 1024"
                  value={manualIdInput}
                  onChange={e => setManualIdInput(e.target.value)}
                  className="flex h-12 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-lg tracking-wider text-black placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500 dark:focus-visible:ring-blue-500"
                />
              </div>
              <Button
                type="submit"
                size="lg"
                disabled={!manualIdInput}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white h-12"
              >
                Search Invoice <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </form>
          </div>
        </div>
      </>
    );
  }

  // --- BLOCKING UI VIEW ---
  if (newerInvoiceId) {
    return (
      <div className={pageBackground + ' flex items-center justify-center pt-20'}>
        <div
          className={`${cardClass} max-w-lg w-full text-center space-y-6 p-8 border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-500/30`}
        >
          <div className="w-20 h-20 bg-red-100 dark:bg-red-500/20 rounded-full flex items-center justify-center mx-auto border border-red-200 dark:border-red-500/30">
            <Ban className="w-10 h-10 text-red-600 dark:text-red-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
              Obsolete Invoice
            </h1>
            <p className="text-gray-600 dark:text-red-200">
              Invoice <strong>#{invoiceId}</strong> has been superseded. A newer invoice has already
              been generated.
            </p>
          </div>
          <div className="flex flex-col gap-3 pt-4">
            <Button
              size="lg"
              onClick={() => router.replace(`/admin/fee/pay?invoice_id=${newerInvoiceId}`)}
              className="w-full bg-red-600 hover:bg-red-700 text-white"
            >
              Go to Latest Invoice (#{newerInvoiceId}) <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
            <Button
              variant="ghost"
              onClick={() => router.back()}
              className="text-slate-700 dark:text-slate-300"
            >
              Go Back
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const paymentMethods = [
    { id: 'cash', label: 'Cash', icon: Banknote },
    { id: 'jazzcash', label: 'JazzCash', icon: Smartphone },
    { id: 'easypaisa', label: 'Easypaisa', icon: Smartphone },
    ...(isSuperAdmin ? [{ id: 'adjustment', label: 'Adjustment', icon: Wallet }] : []),
  ];

  return (
    <>
      <Navbar />
      <main className={pageBackground}>
        <div className="mx-auto max-w-7xl px-3 py-4 md:px-6 md:py-7">
          <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                onClick={() => router.back()}
                className="rounded-full border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Record payment</h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Invoice #{invoiceId} · Select the fee items being paid.
                </p>
              </div>
            </div>
            <label
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${sendMessageToParent ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}
            >
              <input
                type="checkbox"
                checked={sendMessageToParent}
                onChange={e => setSendMessageToParent(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              <BellRing className="h-4 w-4" />
              <span className="font-semibold">Send parent receipt</span>
            </label>
          </header>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5">
            <section className="order-2 min-w-0 space-y-6 md:col-span-2">
              <div className={`${cardClass} overflow-hidden`}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <h2 className="font-bold">Payment allocation</h2>
                    <p className="mt-0.5 text-sm text-slate-500">
                      Enter an amount only against the fee items received today.
                    </p>
                  </div>
                  <CreditCard className="h-5 w-5 text-indigo-500" />
                </div>
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 transition-colors ${
                    applyLateFine
                      ? 'border-amber-200 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-500/10'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60'
                  }`}
                >
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={applyLateFine}
                      onChange={e => setApplyLateFine(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-amber-600"
                    />
                    <span>
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        Add late payment fine
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                        {daysLate > 0
                          ? `Past due (${invoice?.due_date} · ${daysLate} day${daysLate === 1 ? '' : 's'} late · standard Rs. ${DAILY_LATE_FEE}/day = Rs. ${suggestedFine.toLocaleString()}). Appends to Invoice #${invoiceId}.`
                          : `When enabled, the fine you enter is appended to Invoice #${invoiceId} and included in this payment.`}
                      </span>
                    </span>
                  </label>
                  {applyLateFine && daysLate > 0 && suggestedFine > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLateFineInput(String(suggestedFine))}
                      className="border-amber-300 bg-white text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-500/20"
                    >
                      Use Rs. {suggestedFine.toLocaleString()} ({daysLate}d × {DAILY_LATE_FEE})
                    </Button>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-xs md:min-w-[720px] md:text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="p-4">Fee item</th>
                        <th className="p-4 text-right">Billed</th>
                        <th className="p-4 text-right">Previously paid</th>
                        <th className="p-4 text-right">Due</th>
                        <th className="w-44 bg-indigo-50 p-4 text-right text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
                          Receive now
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {calculatedDetails.map(item => (
                        <tr
                          key={item.id}
                          className={`border-b border-slate-100 last:border-0 dark:border-slate-800 ${item.isFullyPaid ? 'bg-slate-50/70 dark:bg-slate-900/40' : ''}`}
                        >
                          <td className="p-4">
                            <div className="font-semibold">{item.fee_type}</div>
                            {item.description && (
                              <div className="mt-0.5 text-xs text-slate-500">
                                {item.description}
                              </div>
                            )}
                            {item.isFullyPaid && (
                              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Paid
                              </span>
                            )}
                          </td>
                          <td className="p-4 text-right font-mono text-slate-600 dark:text-slate-300">
                            {item.totalAmount.toLocaleString()}
                          </td>
                          <td className="p-4 text-right font-mono text-emerald-600 dark:text-emerald-400">
                            {item.alreadyPaid ? item.alreadyPaid.toLocaleString() : '—'}
                          </td>
                          <td className="p-4 text-right font-mono font-semibold">
                            {item.remainingBalance.toLocaleString()}
                          </td>
                          <td
                            className={`bg-indigo-50/50 p-3 dark:bg-indigo-500/[0.04] ${item.isOver ? 'bg-rose-50 dark:bg-rose-500/10' : ''}`}
                          >
                            <Input
                              type="number"
                              min="0"
                              disabled={item.remainingBalance <= 0}
                              value={paymentInputs[item.id] === 0 ? '' : paymentInputs[item.id]}
                              onChange={e => handleAmountChange(item.id, e.target.value)}
                              placeholder={
                                item.remainingBalance > 0
                                  ? item.remainingBalance.toString()
                                  : 'Paid'
                              }
                              className={`h-10 text-right font-mono dark:border-slate-700 dark:bg-slate-800 ${item.isOver ? 'border-rose-500 text-rose-600' : ''}`}
                            />
                            {item.isOver && (
                              <p className="mt-1 text-right text-xs text-rose-600">
                                Exceeds due amount
                              </p>
                            )}
                          </td>
                        </tr>
                      ))}
                      {applyLateFine && (
                        <tr className="border-t border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/[0.07]">
                          <td className="p-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-amber-950 dark:text-amber-200">
                                {LATE_PAYMENT_FINE_TYPE}
                              </span>
                              <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                Appends to invoice
                              </span>
                            </div>
                            <Input
                              type="text"
                              value={lateFineNote}
                              onChange={e => setLateFineNote(e.target.value)}
                              placeholder={defaultFineDescription}
                              className="mt-2 h-8 max-w-md border-amber-200 bg-white text-xs dark:border-amber-500/30 dark:bg-slate-900"
                            />
                          </td>
                          <td className="p-4 text-right font-mono font-semibold text-amber-800 dark:text-amber-300">
                            +{normalizedFineAmount.toLocaleString()}
                          </td>
                          <td className="p-4 text-right font-mono text-slate-400">—</td>
                          <td className="p-4 text-right font-mono font-semibold text-amber-900 dark:text-amber-200">
                            {normalizedFineAmount.toLocaleString()}
                          </td>
                          <td
                            className={`bg-amber-100/60 p-3 dark:bg-amber-500/10 ${fineMissingOrInvalid ? 'bg-rose-50 dark:bg-rose-500/10' : ''}`}
                          >
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              aria-label="Late payment fine amount"
                              value={lateFineInput}
                              onChange={e => handleLateFineChange(e.target.value)}
                              placeholder={
                                suggestedFine > 0 ? String(suggestedFine) : 'Fine amount'
                              }
                              className={`h-10 text-right font-mono dark:border-slate-700 dark:bg-slate-800 ${fineMissingOrInvalid ? 'border-amber-500' : ''}`}
                            />
                            {fineMissingOrInvalid && (
                              <p className="mt-1 text-right text-xs text-amber-800 dark:text-amber-300">
                                Enter fine &gt; 0
                              </p>
                            )}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
            <aside className="contents">
              <section className={`${cardClass} order-1 h-full p-5`}>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <UserRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-bold">{student?.name || 'Unknown student'}</h2>
                    <p className="text-sm text-slate-500">
                      ID {student?.studentid} · {student?.classes?.name || student?.class_id || '—'}
                    </p>
                  </div>
                </div>
                <dl className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Father / guardian</dt>
                    <dd className="font-medium text-right">{student?.fathername || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Invoice date</dt>
                    <dd className="font-medium">{invoice?.invoice_date || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Due date</dt>
                    <dd className="flex items-center gap-2 font-medium">
                      <span>{invoice?.due_date || '—'}</span>
                      {daysLate > 0 && globalBalance > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          {daysLate}d overdue
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </section>
              <section
                className={`${cardClass} order-1 h-full p-5 text-slate-900 dark:text-slate-100`}
              >
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                  Invoice balance
                </p>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Invoice total</span>
                    <b>{grandTotal.toLocaleString()}</b>
                  </div>
                  {applyLateFine && (
                    <>
                      <div className="flex justify-between text-amber-700 dark:text-amber-300">
                        <span>Late payment fine (appending)</span>
                        <b>+{normalizedFineAmount.toLocaleString()}</b>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">
                          Updated invoice total
                        </span>
                        <b>{updatedGrandTotal.toLocaleString()}</b>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                      <History className="h-3.5 w-3.5" />
                      Previously paid
                    </span>
                    <b className="text-emerald-700 dark:text-emerald-300">
                      −{totalPreviouslyPaid.toLocaleString()}
                    </b>
                  </div>
                  <div className="border-t border-slate-200 pt-3 dark:border-slate-700">
                    <div className="flex items-end justify-between">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                        Balance due
                      </span>
                      <b className="text-2xl">PKR {effectiveBalanceDue.toLocaleString()}</b>
                    </div>
                  </div>
                </div>
              </section>
              <Dialog
                open={checkoutOpen}
                onOpenChange={open => {
                  if (!submitting) setCheckoutOpen(open);
                }}
              >
                <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  <DialogHeader>
                    <DialogTitle>Complete payment</DialogTitle>
                    <DialogDescription>
                      Invoice #{invoiceId} · {student?.name} · PKR {totalPayingNow.toLocaleString()}
                    </DialogDescription>
                  </DialogHeader>
                  {applyLateFine && normalizedFineAmount > 0 && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        A <strong>{LATE_PAYMENT_FINE_TYPE}</strong> of{' '}
                        <strong>PKR {normalizedFineAmount.toLocaleString()}</strong> will be added
                        to Invoice #{invoiceId} and recorded as paid in this transaction.
                      </span>
                    </div>
                  )}
                  <section>
                    <Label className="text-xs font-bold uppercase tracking-widest text-slate-500">
                      Payment method
                    </Label>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {paymentMethods.map(option => {
                        const Icon = option.icon;
                        const active = paymentMethod === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setPaymentMethod(option.id)}
                            className={`flex items-center gap-2 rounded-xl border p-3 text-left text-sm font-semibold transition ${active ? 'border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-600/20' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}
                          >
                            <Icon className="h-4 w-4" />
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                  <section>
                    <Label
                      htmlFor="notes"
                      className="text-xs font-bold uppercase tracking-widest text-slate-500"
                    >
                      Transaction note
                    </Label>
                    <Input
                      id="notes"
                      placeholder="Optional note for this receipt"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      className="mt-2 dark:border-slate-700 dark:bg-slate-800"
                    />
                    {isSuperAdmin && (
                      <>
                        <Label
                          htmlFor="paymentDate"
                          className="mt-4 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-500"
                        >
                          <CalendarDays className="h-3.5 w-3.5" />
                          Payment date
                        </Label>
                        <Input
                          id="paymentDate"
                          type="date"
                          value={paymentDate}
                          onChange={e => setPaymentDate(e.target.value)}
                          className="mt-2 dark:border-slate-700 dark:bg-slate-800"
                        />
                      </>
                    )}
                  </section>
                  <div className="flex gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
                    <Button
                      variant="outline"
                      disabled={submitting}
                      onClick={() => setCheckoutOpen(false)}
                      className="dark:border-slate-700 dark:bg-slate-800"
                    >
                      Back
                    </Button>
                    <Button
                      onClick={handlePaymentSubmit}
                      disabled={
                        submitting ||
                        totalPayingNow <= 0 ||
                        isAnyItemOverpaying ||
                        fineMissingOrInvalid ||
                        (isSuperAdmin && !paymentDate)
                      }
                      className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      <Printer className="mr-2 h-4 w-4" />
                      {submitting ? 'Recording payment…' : 'Confirm & print receipt'}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
              <section className="order-3 flex flex-col gap-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-5 sm:flex-row sm:items-center sm:justify-between md:col-span-2 dark:border-indigo-500/20 dark:bg-indigo-500/10">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-indigo-700 dark:text-indigo-300">
                    Collection today
                  </p>
                  <p
                    className={`mt-2 text-3xl font-black ${isAnyItemOverpaying ? 'text-rose-600' : 'text-indigo-700 dark:text-indigo-300'}`}
                  >
                    PKR {totalPayingNow.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {applyLateFine && normalizedFineAmount > 0
                      ? `Includes PKR ${normalizedFineAmount.toLocaleString()} late payment fine appended to Invoice #${invoiceId}.`
                      : 'Choose payment method and add comments at checkout.'}
                  </p>
                </div>
                <Button
                  size="lg"
                  onClick={() => setCheckoutOpen(true)}
                  disabled={
                    submitting || totalPayingNow <= 0 || isAnyItemOverpaying || fineMissingOrInvalid
                  }
                  className="h-12 w-full rounded-xl bg-indigo-600 px-8 font-bold text-white hover:bg-indigo-500 disabled:bg-slate-400 sm:w-auto"
                >
                  Continue to checkout <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </section>
            </aside>
          </div>
        </div>
      </main>
    </>
  );
}
