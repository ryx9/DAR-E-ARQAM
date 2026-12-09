import {
  mergeClassStudentRows,
  pktDate,
  resolveStudentEntryStatus,
} from './recheckingProgress.mjs';

function formatFormMonth(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m) return '';
  const dt = new Date(Date.UTC(y, m - 1, d || 1, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

function formatFormDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

async function loadLogoBase64() {
  if (typeof window === 'undefined') return null;
  for (const path of ['/lg.png', '/logo-1.png']) {
    try {
      const response = await fetch(path);
      if (!response.ok) continue;
      const blob = await response.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      if (dataUrl) return { dataUrl, wide: path === '/logo-1.png' };
    } catch {
      // Ignore unavailable asset and fall back cleanly
    }
  }
  return null;
}

export function buildDutyFormSnapshot({
  duty,
  reviews = [],
  progressLogs = [],
  studentEntries = [],
  students = [],
  classes = new Map(),
  staff = new Map(),
}) {
  const latestReview =
    reviews
      .filter(r => r.duty_id === duty.id)
      .sort((a, b) => Number(b.review_round || 0) - Number(a.review_round || 0))[0] || null;

  const targetRound = latestReview
    ? Number(latestReview.review_round)
    : Number(duty.checking_round || 1);

  const savedEntries = studentEntries.filter(e => {
    if (e.duty_id !== duty.id || Number(e.review_round) !== targetRound) return false;
    const status = resolveStudentEntryStatus(e);
    return status === 'checked' || status === 'not_present';
  });

  const classStudents = students.filter(s => String(s.class_id) === String(duty.class_id));
  const merged = mergeClassStudentRows({ classStudents, savedEntries });
  const accountedRows = merged.filter(r => {
    const status = resolveStudentEntryStatus(r);
    return status === 'checked' || status === 'not_present';
  });
  const displayRows = accountedRows.length > 0 ? accountedRows : merged;

  const roundLogs = progressLogs
    .filter(l => l.duty_id === duty.id && Number(l.review_round) === targetRound)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  const latestLog = roundLogs[0] || null;
  const dateIso =
    latestReview?.reviewed_on ||
    latestLog?.worked_on ||
    (duty.completed_at ? pktDate(new Date(duty.completed_at)) : '') ||
    pktDate();

  const syllabusWeek =
    latestReview?.syllabus_week || roundLogs.find(l => l.syllabus_week)?.syllabus_week || null;

  const rawNotes =
    latestReview?.notes_to_teacher ||
    roundLogs.find(l => String(l.notes || '').trim())?.notes ||
    '';

  const noteParts = [];
  if (duty.duty_type === 'routine' && syllabusWeek) {
    noteParts.push(`Syllabus rechecked through Week ${syllabusWeek}.`);
  }
  if (duty.duty_type === 'exam' && duty.title) {
    noteParts.push(`Exam: ${duty.title}.`);
  }
  if (String(rawNotes || '').trim()) {
    noteParts.push(String(rawNotes).trim());
  }

  const totals = displayRows.reduce(
    (acc, r) => {
      const status = resolveStudentEntryStatus(r);
      if (status === 'not_present') {
        acc.notPresent += 1;
        return acc;
      }
      if (status !== 'checked') return acc;
      acc.checked += 1;
      acc.unchecked += Number(r.unchecked_count || 0);
      acc.noCorrection += Number(r.no_correction_count || 0);
      acc.poorChecking += Number(r.poor_checking_count || 0);
      acc.wrongAnswer += Number(r.wrong_answer_count || 0);
      return acc;
    },
    { checked: 0, notPresent: 0, unchecked: 0, noCorrection: 0, poorChecking: 0, wrongAnswer: 0 }
  );

  return {
    duty,
    className: classes.get(String(duty.class_id)) || `Class ${duty.class_id}`,
    subject: duty.subject || '',
    checkerName: staff.get(String(duty.checker_id)) || '',
    recheckerName: staff.get(String(latestReview?.reviewer_id || duty.rechecker_id)) || '',
    monthLabel: formatFormMonth(dateIso),
    dateLabel: formatFormDate(dateIso),
    dateIso,
    sectionLabel: '',
    rows: displayRows,
    totals,
    notes: noteParts.join(' '),
    reviewRound: targetRound,
  };
}

function drawFormHeader(doc, form, logo) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;

  // Logo + Title Block centered across top (matching the printed Monitoring Department form)
  const logoSize = 13;
  const blockStartX = 43;
  if (logo?.dataUrl) {
    const w = logo.wide ? 28 : logoSize;
    doc.addImage(logo.dataUrl, 'PNG', blockStartX, 9, w, logoSize);
  } else {
    doc.setDrawColor(30, 41, 59);
    doc.rect(blockStartX, 9, logoSize, logoSize);
    doc.setFont('times', 'bold');
    doc.setFontSize(7);
    doc.text('DAS', blockStartX + logoSize / 2, 16.5, { align: 'center' });
  }

  const textX = blockStartX + (logo?.wide ? 31 : 16);
  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'bold');
  doc.setFontSize(17);
  doc.text('Work Books Rechecking Report', textX, 15.5);

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Monitoring Department', textX, 20.5);
  doc.text('monitoring@das.edu.pk', textX + 86, 20.5, { align: 'right' });

  // Metadata lines (Month/Date, Class/Subject, Section/Teacher)
  doc.setFont('times', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.25);

  const metaCols = [
    {
      label1: 'Month:',
      val1: form.monthLabel,
      label2: 'Date:',
      val2: form.dateLabel,
      x: marginX,
      labelW: 13,
      lineEnd: 71,
    },
    {
      label1: 'Class:',
      val1: form.className,
      label2: 'Subject:',
      val2: form.subject,
      x: 76,
      labelW: 14,
      lineEnd: 135,
    },
    {
      label1: 'Section:',
      val1: form.sectionLabel,
      label2: 'Teacher:',
      val2: form.checkerName,
      x: 140,
      labelW: 15,
      lineEnd: pageWidth - marginX,
    },
  ];

  metaCols.forEach(col => {
    // Row 1
    doc.setFont('times', 'bold');
    doc.text(col.label1, col.x, 29.5);
    doc.setFont('times', 'normal');
    if (col.val1) {
      doc.text(String(col.val1), col.x + col.labelW + 1.5, 29.2, {
        maxWidth: col.lineEnd - (col.x + col.labelW + 2),
      });
    }
    doc.line(col.x + col.labelW, 30.5, col.lineEnd, 30.5);

    // Row 2
    doc.setFont('times', 'bold');
    doc.text(col.label2, col.x, 36.5);
    doc.setFont('times', 'normal');
    if (col.val2) {
      doc.text(String(col.val2), col.x + col.labelW + 1.5, 36.2, {
        maxWidth: col.lineEnd - (col.x + col.labelW + 2),
      });
    }
    doc.line(col.x + col.labelW, 37.5, col.lineEnd, 37.5);
  });
}

function drawFooterAndCorrectiveActions(doc, form, startY) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pageWidth - marginX * 2;

  let y = startY + 6;
  const neededHeight = 64;
  if (y + neededHeight > pageHeight - 10) {
    doc.addPage();
    y = 18;
  }

  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Remarks/Corrective Actions:', marginX, y);

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.25);

  const noteLines = form.notes ? doc.splitTextToSize(form.notes, contentW - 2) : [];
  const lineCount = Math.max(4, Math.min(6, noteLines.length));
  const lineSpacing = 6.5;

  for (let i = 0; i < lineCount; i += 1) {
    const lineY = y + 6.5 + i * lineSpacing;
    if (noteLines[i]) {
      doc.text(noteLines[i], marginX + 1, lineY - 1);
    }
    doc.line(marginX, lineY, pageWidth - marginX, lineY);
  }

  // Signature Block
  let sigY = y + 6.5 + lineCount * lineSpacing + 10;
  if (sigY + 24 > pageHeight - 8) {
    doc.addPage();
    sigY = 24;
  }

  const sigRows = [
    { role: 'Rechecker:', name: form.recheckerName, date: form.dateLabel },
    { role: 'Checker/Teacher:', name: form.checkerName, date: '' },
    { role: 'Principal:', name: '', date: '' },
  ];

  sigRows.forEach((row, idx) => {
    const ry = sigY + idx * 9;
    doc.setFont('times', 'bold');
    doc.setFontSize(10);
    doc.text(row.role, marginX, ry);

    doc.setFont('times', 'normal');
    if (row.name) {
      doc.text(String(row.name), marginX + 30, ry - 0.5, { maxWidth: 54 });
    }
    doc.line(marginX + 29, ry + 0.8, marginX + 86, ry + 0.8);

    doc.setFont('times', 'bold');
    doc.text('Signature:', marginX + 94, ry);
    doc.setFont('times', 'normal');
    doc.line(marginX + 112, ry + 0.8, marginX + 150, ry + 0.8);

    doc.setFont('times', 'bold');
    doc.text('Date:', marginX + 156, ry);
    doc.setFont('times', 'normal');
    if (row.date) {
      doc.text(String(row.date), marginX + 166, ry - 0.5, { maxWidth: 20 });
    }
    doc.line(marginX + 165, ry + 0.8, pageWidth - marginX, ry + 0.8);
  });
}

export async function exportRecheckingFormsPdf({
  forms = [],
  fileName = 'Workbooks_Rechecking_Report.pdf',
}) {
  if (!forms.length) return false;

  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadLogoBase64(),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  forms.forEach((form, formIndex) => {
    if (formIndex > 0) doc.addPage();
    drawFormHeader(doc, form, logo);

    const bodyRows =
      form.rows.length > 0
        ? form.rows.map((r, idx) => {
            const status = resolveStudentEntryStatus(r);
            if (status === 'not_present') {
              return [
                idx + 1,
                r.student_name || '',
                '',
                '',
                '',
                '',
                r.remarks ? `Book not present (${r.remarks})` : 'Book not present / Not rechecked',
              ];
            }
            const isChecked = status === 'checked';
            return [
              idx + 1,
              r.student_name || '',
              isChecked && Number(r.unchecked_count) > 0 ? String(r.unchecked_count) : '',
              isChecked && Number(r.no_correction_count) > 0 ? String(r.no_correction_count) : '',
              isChecked && Number(r.poor_checking_count) > 0 ? String(r.poor_checking_count) : '',
              isChecked && Number(r.wrong_answer_count) > 0 ? String(r.wrong_answer_count) : '',
              isChecked ? r.remarks || '' : 'Not checked',
            ];
          })
        : Array.from({ length: 18 }, (_, idx) => [idx + 1, '', '', '', '', '', '']);

    // Pad with subtle blank numbered lines if very short (< 14 rows) so it mirrors the paper sheet cleanly
    if (form.rows.length > 0 && form.rows.length < 14) {
      for (let i = form.rows.length; i < 14; i += 1) {
        bodyRows.push([i + 1, '', '', '', '', '', '']);
      }
    }

    autoTable(doc, {
      startY: 42,
      margin: { top: 42, left: 12, right: 12, bottom: 14 },
      head: [
        [
          'Sr. #',
          "Students' Name",
          'Unchecked',
          'No\ncorrection',
          'Poor\nchecking',
          'Wrong\nanswer by\nthe teacher',
          'Remarks',
        ],
      ],
      body: bodyRows,
      foot: [
        [
          { content: 'Total', colSpan: 2, styles: { halign: 'left', fontStyle: 'bold' } },
          String(form.totals.unchecked),
          String(form.totals.noCorrection),
          String(form.totals.poorChecking),
          String(form.totals.wrongAnswer),
          [
            form.totals.checked > 0 ? `${form.totals.checked} checked` : '',
            form.totals.notPresent > 0 ? `${form.totals.notPresent} not present` : '',
          ]
            .filter(Boolean)
            .join(', '),
        ],
      ],
      showHead: 'everyPage',
      showFoot: 'lastPage',
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'times',
        fontSize: 9,
        textColor: [15, 23, 42],
        lineColor: [71, 85, 105],
        lineWidth: 0.22,
        cellPadding: { top: 1.4, right: 1.6, bottom: 1.4, left: 1.6 },
        minCellHeight: 6.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        fontSize: 8.8,
        minCellHeight: 13,
      },
      footStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
        valign: 'middle',
        minCellHeight: 7,
      },
      columnStyles: {
        0: { cellWidth: 11, halign: 'center' },
        1: { cellWidth: 51, halign: 'left' },
        2: { cellWidth: 21, halign: 'center' },
        3: { cellWidth: 23, halign: 'center' },
        4: { cellWidth: 22, halign: 'center' },
        5: { cellWidth: 28, halign: 'center' },
        6: { cellWidth: 30, halign: 'left', fontSize: 8.2 },
      },
      didDrawPage: data => {
        if (data.pageNumber > 1) {
          drawFormHeader(doc, form, logo);
        }
      },
    });

    const finalY = doc.lastAutoTable?.finalY || 200;
    drawFooterAndCorrectiveActions(doc, form, finalY);
  });

  doc.save(fileName);
  return true;
}

export function buildFormFileName({ className = '', subject = '', dateIso = pktDate() } = {}) {
  const clean = s =>
    String(s || '')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  const parts = ['WorkBooks_Rechecking_Report'];
  if (className) parts.push(`Class_${clean(className)}`);
  if (subject) parts.push(clean(subject));
  if (dateIso) parts.push(dateIso);
  return `${parts.join('_')}.pdf`;
}
