import { useState } from 'react';
import Head from 'next/head';
import { GraduationCap } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { complaintParentMessage } from '../utils/parentMessages';
import { accessMigrationPending } from '../utils/adminDataAccess';
import { PAGE_SHELL, SURFACE_FIELD, SURFACE_PANEL } from '../components/PageHeader';
import { StatCard } from '../components/SurfaceCard';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';

export default function StudentRecordsPage() {
    const [studentId, setStudentId] = useState('');
    const [studentDetails, setStudentDetails] = useState(null); 
    const [attendance, setAttendance] = useState([]);
    const [marks, setMarks] = useState([]);
    const [messages, setMessages] = useState([]);
    const [complaints, setComplaints] = useState([]); // ⬅️ NEW: To store complaint history
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // UI State
    const [recordsFetched, setRecordsFetched] = useState(false);
    const [showAttendance, setShowAttendance] = useState(false);
    const [showMarks, setShowMarks] = useState(false);
    const [showMessages, setShowMessages] = useState(false);
    const [showComplaints, setShowComplaints] = useState(false); // ⬅️ NEW: To toggle complaint view
    const [expandedMessageId, setExpandedMessageId] = useState(null);

    // Complaint State
    const [complaintTitle, setComplaintTitle] = useState('');
    const [complaintDetails, setComplaintDetails] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const sendMessage = async (mobileNumber, messageText, studentId, classId) => {
        try {
            const { error } = await supabase.from('messages').insert({
                mobilenumber: mobileNumber,
                text: messageText,
                student_id: studentId,
                class_id: classId,
            });
            if (error) {
                console.error("Error sending message:", error.message);
            }
        } catch (e) {
            console.error("Exception in sendMessage:", e);
        }
    };

    const fetchRecords = async () => {
        if (!studentId) return;
        setLoading(true);
        setError('');
        resetSearch(true);

        const endDate = new Date().toISOString().split('T')[0];
        const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

        try {
            let { data: studentData, error: studentErr } = await supabase.rpc('lookup_public_student', {
                p_das: studentId, p_page: 'parents'
            });
            if (accessMigrationPending(studentErr)) {
                ({ data: studentData, error: studentErr } = await supabase.from('students')
                    .select('name, mobilenumber, class_id').eq('studentid', studentId).single());
            }

            if (studentErr || !studentData) {
                throw new Error("Student ID not found. Please check and try again.");
            }
            setStudentDetails(studentData);

            // Fetch all records in parallel for better performance
            const [
                { data: attData, error: attErr },
                { data: testsData, error: testsErr },
                { data: msgsData, error: msgsErr },
                { data: cmpsData, error: cmpsErr }, // ⬅️ NEW: Fetch complaints
            ] = await Promise.all([
                supabase.from('attendance').select('date,status').eq('studentid', studentId).gte('date', startDate).lte('date', endDate).order('date', { ascending: true }),
                supabase.from('tests').select('id').gte('date', startDate).lte('date', endDate),
                supabase.from('messages').select('id, text, created_at').eq('student_id', studentId).order('created_at', { ascending: false }),
                supabase.from('complaints').select('title, complaint_text, status, created_at, resolution_notes').eq('student_id', studentId).order('created_at', { ascending: false }),
            ]);

            if (attErr || testsErr || msgsErr || cmpsErr) {
                throw attErr || testsErr || msgsErr || cmpsErr;
            }

            const testIds = testsData?.map(test => test.id) || [];
            const { data: mkData, error: mkErr } = await supabase.from('marks').select(`obtained_marks, total_marks, tests(test_name, date)`).eq('studentid', studentId).in('test_id', testIds).order('date', { foreignTable: 'tests', ascending: true });
            if (mkErr) throw mkErr;

            setAttendance(attData || []);
            setMarks(mkData || []);
            setMessages(msgsData || []);
            setComplaints(cmpsData || []); // ⬅️ NEW: Set complaints state
            setRecordsFetched(true);
        } catch (err) {
            setError(err.message || 'Something went wrong');
            resetSearch();
        }
        setLoading(false);
    };

    const handleLodgeComplaint = async () => {
        if (!complaintTitle || !complaintDetails) {
            alert("Please fill in both the title and details for the complaint.");
            return;
        }
        setIsSubmitting(true);
        try {
            const { data: newComplaint, error: insertError } = await supabase.from('complaints').insert({
                student_id: studentId,
                title: complaintTitle,
                complaint_text: complaintDetails,
                status: 'New',
                parent_number: studentDetails?.mobilenumber,
            }).select().single(); // Get the new complaint back

            if (insertError) throw insertError;

            // Add the new complaint to the top of the existing list
            setComplaints([newComplaint, ...complaints]);

            if (studentDetails) {
                const parentMessage = complaintParentMessage(complaintTitle, 'received');
                await sendMessage(studentDetails.mobilenumber, parentMessage, studentId, studentDetails.class_id);

                const adminMessage = `*New Parent Complaint* ⚠️\n\n*Student:* ${studentDetails.name} (ID: ${studentId})\n*Title:* ${complaintTitle}\n*Details:* ${complaintDetails}`;
                await sendMessage('923085333392', adminMessage, studentId, studentDetails.class_id);
            }

            alert("Complaint lodged successfully! A confirmation message has been sent.");
            setComplaintTitle('');
            setComplaintDetails('');
        } catch (err) {
            alert(`Error lodging complaint: ${err.message}`);
        }
        setIsSubmitting(false);
    };

    const resetSearch = (isRefetch = false) => {
        if (!isRefetch) {
            setStudentId('');
        }
        setStudentDetails(null);
        setRecordsFetched(false);
        setAttendance([]);
        setMarks([]);
        setMessages([]);
        setComplaints([]); // ⬅️ NEW: Reset complaints
    };

    const toggleMessage = (id) => {
        setExpandedMessageId(expandedMessageId === id ? null : id);
    };
    
    // Helper function to map complaint status to semantic Badge variant
    const getStatusBadgeVariant = (status) => {
        switch (status?.toLowerCase()) {
            case 'new': return 'destructive';
            case 'in progress': return 'info';
            case 'resolved': return 'success';
            case 'closed': return 'secondary';
            default: return 'secondary';
        }
    };

    const presentCount = attendance.filter(a => a.status?.toLowerCase() === 'present').length;
    const absentCount = attendance.filter(a => a.status?.toLowerCase() === 'absent').length;
    const avgPercent = marks.length ? (marks.reduce((s, m) => s + (Number(m.obtained_marks || 0) / Number(m.total_marks || 1)) * 100, 0) / marks.length).toFixed(1) : 0;

    return (
        <>
            <Head>
                <title>Student Portal | DAR-E-ARQAM</title>
            </Head>
            <div className={`${PAGE_SHELL} flex flex-col items-center px-4 py-8 font-sans sm:py-12`}>
                <div className={`${SURFACE_PANEL} w-full max-w-3xl p-6 sm:p-8`}>
                    <div className="mb-8 text-center">
                        <div
                            className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-brand-foreground shadow-[0_10px_22px_-10px_hsl(var(--brand)/0.7)] ring-1 ring-inset ring-white/25"
                            style={{
                                backgroundImage:
                                    'linear-gradient(145deg, hsl(var(--brand)), hsl(var(--brand-deep)))',
                            }}
                        >
                            <GraduationCap className="h-7 w-7" />
                        </div>
                        <p className="text-xs font-bold uppercase tracking-[0.22em] text-brand">
                            DAR-E-ARQAM School
                        </p>
                        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground">
                            Student Portal
                        </h1>
                    </div>

                    {!recordsFetched ? (
                        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <input
                                type="text"
                                placeholder="Enter Student ID"
                                value={studentId}
                                onChange={(e) => setStudentId(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && fetchRecords()}
                                className={`${SURFACE_FIELD} h-12 sm:col-span-2`}
                            />
                            <Button
                                onClick={fetchRecords}
                                disabled={loading || !studentId}
                                size="lg"
                                className="h-12"
                            >
                                {loading ? 'Fetching…' : 'Fetch Records'}
                            </Button>
                        </div>
                    ) : (
                        <div className="mb-6 rounded-2xl border border-brand/25 bg-brand/[0.06] p-4 text-center">
                            <h2 className="text-2xl font-bold tracking-tight text-foreground">
                                Welcome, {studentDetails?.name}!
                            </h2>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Viewing last 30 days of records for Student ID: {studentId}
                            </p>
                            <button
                                onClick={() => resetSearch()}
                                className="mt-2 text-sm font-semibold text-brand hover:underline"
                            >
                                Search for Another Student
                            </button>
                        </div>
                    )}

                    {error && (
                        <Alert variant="destructive" className="mb-5">
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}

                    {recordsFetched && (
                        <>
                            {messages.length > 0 && (
                                <div className="mb-6 rounded-2xl border border-brand/20 bg-brand/[0.05] p-4">
                                    <div
                                        className="flex cursor-pointer items-center justify-between"
                                        onClick={() => setShowMessages(!showMessages)}
                                    >
                                        <h3 className="text-base font-semibold text-foreground">
                                            Messages ({messages.length})
                                        </h3>
                                        <span className="text-sm font-semibold text-brand">
                                            {showMessages ? 'Hide' : 'Show'}
                                        </span>
                                    </div>
                                    {showMessages && (
                                        <div className="mt-4 space-y-3">
                                            {messages.map((msg) => (
                                                <div
                                                    key={msg.id}
                                                    onClick={() => toggleMessage(msg.id)}
                                                    className="cursor-pointer rounded-xl border border-border/80 bg-card p-3.5 shadow-sm transition-colors hover:bg-muted/40"
                                                >
                                                    <div className="mb-1 flex items-center justify-between">
                                                        <span className="text-sm font-semibold text-foreground">
                                                            Message from {new Date(msg.created_at).toLocaleDateString()}
                                                        </span>
                                                        <span className="text-xs font-semibold text-brand">
                                                            {expandedMessageId === msg.id ? 'Less' : 'More'}
                                                        </span>
                                                    </div>
                                                    <p className="text-sm text-muted-foreground">
                                                        {expandedMessageId === msg.id ? msg.text : `${msg.text.slice(0, 100)}...`}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Complaint History Section */}
                            {complaints.length > 0 && (
                                <div className="mb-6 rounded-2xl border border-warning/30 bg-warning/10 p-4">
                                    <div
                                        className="flex cursor-pointer items-center justify-between"
                                        onClick={() => setShowComplaints(!showComplaints)}
                                    >
                                        <h3 className="text-base font-semibold text-foreground">
                                            Complaint History ({complaints.length})
                                        </h3>
                                        <span className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                                            {showComplaints ? 'Hide' : 'Show'}
                                        </span>
                                    </div>
                                    {showComplaints && (
                                        <div className="mt-4 space-y-3">
                                            {complaints.map((c, idx) => (
                                                <div
                                                    key={idx}
                                                    className="rounded-xl border border-border/80 bg-card p-4 shadow-sm"
                                                >
                                                    <div className="mb-2 flex items-start justify-between gap-2">
                                                        <h4 className="font-semibold text-foreground">{c.title}</h4>
                                                        <Badge variant={getStatusBadgeVariant(c.status)}>{c.status}</Badge>
                                                    </div>
                                                    <p className="mb-2 text-sm text-muted-foreground">{c.complaint_text}</p>
                                                    {(c.status === 'Resolved' || c.status === 'Closed') && c.resolution_notes && (
                                                        <div className="mt-2 rounded-lg border-l-4 border-success bg-success/10 p-3">
                                                            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                                                                Resolution Notes
                                                            </p>
                                                            <p className="mt-1 text-sm text-foreground">{c.resolution_notes}</p>
                                                        </div>
                                                    )}
                                                    <p className="mt-2 text-right text-xs text-muted-foreground">
                                                        Lodged on: {new Date(c.created_at).toLocaleDateString()}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Summary Cards, Tables, and Complaint Form */}
                            {attendance.length > 0 || marks.length > 0 ? (
                                <>
                                    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                                        <StatCard label="Present" value={presentCount} tone="emerald" />
                                        <StatCard label="Absent" value={absentCount} tone="rose" />
                                        <StatCard label="Avg. Percentage" value={`${avgPercent}%`} tone="brand" />
                                    </div>
                                    <div className="mb-6 flex flex-wrap justify-center gap-3">
                                        <Button
                                            variant={showAttendance ? 'default' : 'outline'}
                                            onClick={() => setShowAttendance((s) => !s)}
                                        >
                                            {showAttendance ? 'Hide Attendance' : 'Show Attendance'}
                                        </Button>
                                        <Button
                                            variant={showMarks ? 'default' : 'outline'}
                                            onClick={() => setShowMarks((s) => !s)}
                                        >
                                            {showMarks ? 'Hide Marks' : 'Show Marks'}
                                        </Button>
                                    </div>
                                    {showAttendance && (
                                        <div className="mb-8 overflow-x-auto rounded-2xl border border-border/80 bg-card">
                                            <table className="data-table">
                                                <thead>
                                                    <tr>
                                                        <th>Date</th>
                                                        <th>Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {attendance.map((a, idx) => (
                                                        <tr key={idx}>
                                                            <td>{a.date}</td>
                                                            <td
                                                                className={`font-semibold ${
                                                                    a.status?.toLowerCase() === 'present'
                                                                        ? 'text-emerald-600 dark:text-emerald-400'
                                                                        : 'text-destructive dark:text-red-400'
                                                                }`}
                                                            >
                                                                {a.status}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                    {showMarks && (
                                        <div className="overflow-x-auto rounded-2xl border border-border/80 bg-card">
                                            <table className="data-table">
                                                <thead>
                                                    <tr>
                                                        <th>Test</th>
                                                        <th>Date</th>
                                                        <th>Obtained</th>
                                                        <th>Total</th>
                                                        <th>%</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {marks.map((m, idx) => {
                                                        const percent = m.total_marks
                                                            ? ((Number(m.obtained_marks) / Number(m.total_marks)) * 100).toFixed(1)
                                                            : 0;
                                                        return (
                                                            <tr key={idx}>
                                                                <td>{m.tests?.test_name}</td>
                                                                <td>{m.tests?.date}</td>
                                                                <td className="font-medium text-brand">{m.obtained_marks}</td>
                                                                <td className="text-muted-foreground">{m.total_marks}</td>
                                                                <td
                                                                    className={`font-semibold ${
                                                                        percent >= 50
                                                                            ? 'text-emerald-600 dark:text-emerald-400'
                                                                            : 'text-destructive dark:text-red-400'
                                                                    }`}
                                                                >
                                                                    {percent}%
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </>
                            ) : (
                                <p className="py-4 text-center text-sm text-muted-foreground">
                                    No attendance or marks records found for this student in the last 30 days.
                                </p>
                            )}

                            <div className="mt-10 border-t border-border/75 pt-6">
                                <h2 className="mb-4 text-center text-xl font-bold tracking-tight text-foreground">
                                    Lodge a Complaint
                                </h2>
                                <div className="space-y-3.5">
                                    <input
                                        type="text"
                                        placeholder="Complaint Title"
                                        value={complaintTitle}
                                        onChange={(e) => setComplaintTitle(e.target.value)}
                                        className={`${SURFACE_FIELD} h-11`}
                                    />
                                    <textarea
                                        placeholder="Complaint Details..."
                                        value={complaintDetails}
                                        onChange={(e) => setComplaintDetails(e.target.value)}
                                        rows="4"
                                        className={`${SURFACE_FIELD} h-auto min-h-[110px] py-3`}
                                    />
                                    <Button
                                        variant="destructive"
                                        size="lg"
                                        onClick={handleLodgeComplaint}
                                        disabled={isSubmitting}
                                        className="w-full"
                                    >
                                        {isSubmitting ? 'Submitting...' : 'Submit Complaint'}
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </>
    );
}
