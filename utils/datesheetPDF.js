import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawSchoolHeader, loadSchoolLogo } from './pdfBranding';
import { getDatesheetAttendanceStats } from './datesheetAttendance.mjs';
import { sortStudentsByClass } from './datesheetSchedules.mjs';

const MARGIN_X = 14;
const PAGE_W = 210; // A4 portrait mm
const PAGE_H = 297;
const HEADER_END_Y = 26;
const FOOTER_LINE_Y = PAGE_H - 13;
const NOTE_Y = PAGE_H - 16.5;
const MAX_CONTENT_Y = PAGE_H - 21; // everything (schedule + fee breakdown) must finish above note
const DETAIL_TO_SCHEDULE_GAP = 7;
const ATTENDANCE_SECTION_GAP = 6;
const RULES_SECTION_GAP = 7;
const FEE_SECTION_GAP = 8;
const MAX_FONT = 9.5;
const MIN_FONT = 6;
const FONT_STEP = 0.5;

const BLACK = [15, 15, 15];
const BORDER = [45, 45, 45];
const HEADER_FILL = [235, 235, 235];
const TOTAL_FILL = [226, 226, 226];
const ZEBRA_FILL = [250, 250, 250];
const MUTED = [85, 85, 85];

const formatDate = value =>
  new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

const formatDay = value =>
  new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
  });

const formatPKR = amount =>
  new Intl.NumberFormat('en-PK', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount || 0);

function studentInfoConfig(student, startY) {
  return {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    body: [
      [
        { content: 'Student Name', styles: { fontStyle: 'bold', fillColor: HEADER_FILL } },
        student.name || '—',
        { content: 'DAS No.', styles: { fontStyle: 'bold', fillColor: HEADER_FILL } },
        String(student.studentid || '—'),
      ],
      [
        { content: 'Father Name', styles: { fontStyle: 'bold', fillColor: HEADER_FILL } },
        student.fathername || '—',
        { content: 'Class', styles: { fontStyle: 'bold', fillColor: HEADER_FILL } },
        student.className || '—',
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 1.8,
      textColor: BLACK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 27 },
      2: { cellWidth: 22 },
      3: { cellWidth: 36 },
    },
  };
}

function scheduleTableConfig(schedule, startY, fontSize) {
  const cellPadding = Math.max(1.1, fontSize * 0.22);
  return {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    head: [['#', 'Date', 'Day', 'Subject / Paper']],
    body: schedule.map((row, i) => [
      i + 1,
      formatDate(row.date),
      formatDay(row.date),
      row.test_name || row.subject || '—',
    ]),
    styles: {
      font: 'helvetica',
      fontSize,
      cellPadding,
      textColor: BLACK,
      lineColor: BORDER,
      lineWidth: 0.25,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: HEADER_FILL,
      textColor: BLACK,
      fontStyle: 'bold',
      lineColor: BORDER,
      lineWidth: 0.35,
    },
    alternateRowStyles: { fillColor: ZEBRA_FILL },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 28 },
      2: { cellWidth: 28, fontStyle: 'bold' },
      3: { fontStyle: 'bold' },
    },
  };
}

function attendanceTableConfig(student, startY, fontSize) {
  const { totalDays, presentDays, absentDays, percentage, shortAttendance } =
    getDatesheetAttendanceStats(student.attendance);

  return {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    head: [['School days', 'Present', 'Absent', 'Attendance']],
    body: [
      [
        totalDays,
        presentDays,
        absentDays,
        percentage === null ? 'No records' : `${percentage.toFixed(1)}%`,
      ],
    ],
    styles: {
      font: 'helvetica',
      fontSize: Math.min(fontSize, 8.5),
      cellPadding: 1.8,
      textColor: BLACK,
      lineColor: BORDER,
      lineWidth: 0.25,
      valign: 'middle',
      halign: 'center',
    },
    headStyles: {
      fillColor: HEADER_FILL,
      textColor: BLACK,
      fontStyle: 'bold',
      lineColor: BORDER,
      lineWidth: 0.35,
    },
    columnStyles: {
      0: { cellWidth: 38 },
      1: { cellWidth: 38 },
      2: { cellWidth: 38 },
      3: { cellWidth: 'auto', fontStyle: 'bold' },
    },
    didParseCell: data => {
      if (data.section === 'body' && data.column.index === 3) {
        data.cell.styles.fillColor = shortAttendance ? BLACK : [255, 255, 255];
        data.cell.styles.textColor = shortAttendance ? [255, 255, 255] : BLACK;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  };
}

function rulesTableConfig(student, startY, fontSize) {
  const { percentage, shortAttendance } = getDatesheetAttendanceStats(student.attendance);
  const body = [
    ['1. Attendance below 75% is recorded as short attendance.'],
    ['2. Arrive on time for every examination.'],
    ['3. Bring all required stationery for each examination.'],
    ['4. Keep this examination slip with you throughout every examination.'],
    ['5. Follow all instructions given by the invigilator.'],
    ['6. The use of unfair means is strictly prohibited.'],
    ['7. No retakes will be arranged for missed examinations.'],
  ];
  if (shortAttendance) {
    body.unshift([`SHORT ATTENDANCE: ${percentage.toFixed(1)}% attendance.`]);
  }

  return {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    head: [['Rules and regulations']],
    body,
    styles: {
      font: 'helvetica',
      fontSize: Math.min(fontSize, 8.5),
      cellPadding: 2.3,
      textColor: BLACK,
      lineColor: BORDER,
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: HEADER_FILL,
      textColor: BLACK,
      fontStyle: 'bold',
      lineColor: BORDER,
      lineWidth: 0.35,
    },
    didParseCell: data => {
      if (shortAttendance && data.section === 'body' && data.row.index === 0) {
        data.cell.styles.fillColor = BLACK;
        data.cell.styles.textColor = [255, 255, 255];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  };
}

function feeBreakdownConfig(student, invoiceStart, invoiceEnd, startY, fontSize) {
  const breakdown = student.feeBreakdown || {};
  const items = breakdown.items || [];
  const totalAmount = Number(breakdown.totalAmount ?? student.balance ?? 0);
  const paidAmount = Number(breakdown.paidAmount || 0);
  const balance = Number(breakdown.balance ?? student.balance ?? 0);

  const rows = items.length
    ? items.map(item => [item.fee_type, formatPKR(item.amount)])
    : [['Total Invoiced', formatPKR(totalAmount)]];

  const totalRowIdx = rows.length;
  rows.push(['INVOICE TOTAL', formatPKR(totalAmount)]);

  if (paidAmount > 0) {
    rows.push(['Payments Made', `- ${formatPKR(paidAmount)}`]);
  }
  const balanceRowIdx = rows.length;
  rows.push(['PENDING BALANCE', `Rs. ${formatPKR(balance)}`]);

  const cellPadding = Math.max(1.1, fontSize * 0.22);
  return {
    startY,
    margin: { left: MARGIN_X, right: MARGIN_X },
    theme: 'grid',
    head: [[`Fee Breakdown (${formatDate(invoiceStart)} – ${formatDate(invoiceEnd)})`, 'PKR']],
    body: rows,
    styles: {
      font: 'helvetica',
      fontSize: Math.min(fontSize, 8.5),
      cellPadding,
      textColor: BLACK,
      lineColor: BORDER,
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: HEADER_FILL,
      textColor: BLACK,
      fontStyle: 'bold',
      lineColor: BORDER,
      lineWidth: 0.35,
    },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { halign: 'right', cellWidth: 36 },
    },
    didParseCell: data => {
      if (data.section !== 'body') return;
      if (data.row.index === totalRowIdx) {
        data.cell.styles.fillColor = ZEBRA_FILL;
        data.cell.styles.fontStyle = 'bold';
      } else if (data.row.index === balanceRowIdx) {
        data.cell.styles.fillColor = TOTAL_FILL;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  };
}

function renderStudentTables(doc, student, schedule, invoiceStart, invoiceEnd, fontSize) {
  autoTable(doc, studentInfoConfig(student, HEADER_END_Y));
  autoTable(
    doc,
    scheduleTableConfig(schedule, doc.lastAutoTable.finalY + DETAIL_TO_SCHEDULE_GAP, fontSize)
  );
  autoTable(
    doc,
    attendanceTableConfig(student, doc.lastAutoTable.finalY + ATTENDANCE_SECTION_GAP, fontSize)
  );
  autoTable(doc, rulesTableConfig(student, doc.lastAutoTable.finalY + RULES_SECTION_GAP, fontSize));
  autoTable(
    doc,
    feeBreakdownConfig(
      student,
      invoiceStart,
      invoiceEnd,
      doc.lastAutoTable.finalY + FEE_SECTION_GAP,
      fontSize
    )
  );
  return doc.lastAutoTable.finalY;
}

/**
 * Find the largest readable font size that keeps the datesheet on one page.
 */
function findBestLayoutForStudent(student, schedule, invoiceStart, invoiceEnd) {
  for (let size = MAX_FONT; size >= MIN_FONT; size -= FONT_STEP) {
    const probe = new jsPDF({ unit: 'mm', format: 'a4' });
    const finalY = renderStudentTables(probe, student, schedule, invoiceStart, invoiceEnd, size);
    if (probe.internal.getNumberOfPages() === 1 && finalY <= MAX_CONTENT_Y) {
      return { fontSize: size };
    }
  }
  return { fontSize: MIN_FONT };
}

export async function downloadDatesheetsPDF({
  title,
  schedule = [],
  scheduleByClass = null,
  students,
  invoiceStart,
  invoiceEnd,
}) {
  if (!students.length) return;
  const orderedStudents = sortStudentsByClass(students);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const logo = await loadSchoolLogo();

  orderedStudents.forEach((student, index) => {
    if (index) doc.addPage();

    drawSchoolHeader(doc, {
      logo,
      title: 'EXAMINATION DATESHEET',
      subtitle: title,
    });

    const studentSchedule =
      (scheduleByClass && scheduleByClass[String(student.class_id)]) || schedule;

    const { fontSize } = findBestLayoutForStudent(
      student,
      studentSchedule,
      invoiceStart,
      invoiceEnd
    );
    renderStudentTables(doc, student, studentSchedule, invoiceStart, invoiceEnd, fontSize);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(
      'Keep this examination slip with you for every examination. Contact the accounts office for fee queries.',
      MARGIN_X,
      NOTE_Y
    );
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.line(MARGIN_X, FOOTER_LINE_Y, PAGE_W - MARGIN_X, FOOTER_LINE_Y);
    doc.setFont('helvetica', 'normal');
    doc.text('DAR-E-ARQAM SCHOOL', MARGIN_X, PAGE_H - 8);
    doc.text(`Page ${index + 1} of ${orderedStudents.length}`, PAGE_W - MARGIN_X, PAGE_H - 8, {
      align: 'right',
    });
  });

  doc.save(`Datesheets_${title.replace(/[^a-z0-9]+/gi, '_')}.pdf`);
}
