import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawSchoolHeader, loadSchoolLogo } from './pdfBranding.js';
import { GRADE_SCALE, PASS_THRESHOLD } from './reportingEngine.js';
import { fmtDate, fmtNum, fmtPKR, fmtPct } from './superAdminReport.mjs';

// ── Shared Dar-e-Arqam Brand Design System (aligned with resultSheetPDF.js & feeAnalyticsPDF.js)
const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN_X = 14;
const PRINTABLE_W = PAGE_W - MARGIN_X * 2; // 269mm — aligns with drawSchoolHeader
const HEADER_SAFE_TOP = 28;
const FOOTER_SAFE_BOTTOM = 16;

const BRAND = [40, 38, 80]; // #282650 primary navy-indigo
const BRAND_SUB = [55, 48, 108];
const BRAND_ACCENT = [79, 70, 155];
const BRAND_SOFT = [238, 242, 255];
const CARD_BG = [245, 247, 251];
const INK = [15, 23, 42];
const SLATE = [71, 85, 105];
const MUTED = [100, 116, 139];
const BORDER = [203, 213, 225];
const BORDER_LIGHT = [226, 232, 240];
const ZEBRA = [248, 250, 252];
const FOOT_BG = [235, 238, 244];
const WHITE = [255, 255, 255];

const EMERALD = [22, 163, 74];
const EMERALD_SOFT = [220, 252, 231];
const EMERALD_DARK = [22, 101, 52];
const AMBER = [217, 119, 6];
const AMBER_SOFT = [254, 243, 199];
const AMBER_DARK = [146, 64, 14];
const ROSE = [225, 29, 72];
const ROSE_SOFT = [254, 226, 226];
const ROSE_DARK = [159, 18, 57];
const BLUE = [37, 99, 235];
const BLUE_SOFT = [219, 234, 254];
const BLUE_DARK = [30, 64, 175];

const GRADE_STYLE = {
  'A+': { fill: [220, 252, 231], text: [22, 101, 52], bar: [22, 163, 74] },
  A: { fill: [219, 234, 254], text: [30, 64, 175], bar: [37, 99, 235] },
  B: { fill: [254, 249, 195], text: [133, 77, 14], bar: [217, 119, 6] },
  C: { fill: [255, 237, 213], text: [154, 52, 18], bar: [234, 88, 12] },
  D: { fill: [254, 226, 226], text: [153, 27, 27], bar: [220, 38, 38] },
  E: { fill: [243, 232, 255], text: [88, 28, 135], bar: [147, 51, 234] },
  F: { fill: [254, 205, 211], text: [159, 18, 57], bar: [225, 29, 72] },
};

const baseTableStyle = () => ({
  theme: 'grid',
  margin: { top: HEADER_SAFE_TOP, left: MARGIN_X, right: MARGIN_X, bottom: FOOTER_SAFE_BOTTOM },
  styles: {
    font: 'helvetica',
    fontSize: 7.1,
    cellPadding: { top: 1.45, bottom: 1.45, left: 2.0, right: 2.0 },
    lineColor: BORDER_LIGHT,
    lineWidth: 0.15,
    textColor: INK,
    valign: 'middle',
    overflow: 'linebreak',
  },
  headStyles: {
    fillColor: BRAND,
    textColor: WHITE,
    fontStyle: 'bold',
    fontSize: 7.1,
    lineColor: BRAND,
    lineWidth: 0.15,
  },
  alternateRowStyles: { fillColor: ZEBRA },
  footStyles: {
    fillColor: FOOT_BG,
    textColor: INK,
    fontStyle: 'bold',
    fontSize: 7.2,
    lineColor: BORDER,
    lineWidth: 0.2,
  },
  rowPageBreak: 'avoid',
});

function ensureSpace(doc, y, needed) {
  if (y + needed > PAGE_H - FOOTER_SAFE_BOTTOM) {
    doc.addPage();
    return HEADER_SAFE_TOP;
  }
  return y;
}

function drawSectionBanner(doc, y, num, title, subtitle) {
  y = ensureSpace(doc, y, 22);
  doc.setFillColor(...BRAND_SOFT);
  doc.roundedRect(MARGIN_X, y, PRINTABLE_W, 9.5, 1.5, 1.5, 'F');
  doc.setFillColor(...BRAND);
  doc.roundedRect(MARGIN_X, y, 10.5, 9.5, 1.5, 1.5, 'F');
  doc.rect(MARGIN_X + 7, y, 3.5, 9.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...WHITE);
  doc.text(num, MARGIN_X + 5.25, y + 6.1, { align: 'center' });

  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND);
  doc.text(title.toUpperCase(), MARGIN_X + 14, y + 6.2);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE);
    doc.text(subtitle, PAGE_W - MARGIN_X - 3, y + 6, { align: 'right' });
  }
  return y + 12.5;
}

function drawKpiRow(doc, y, cards) {
  const count = cards.length;
  const gap = 3;
  const cardW = (PRINTABLE_W - gap * (count - 1)) / count;
  const cardH = 18;
  cards.forEach((card, i) => {
    const x = MARGIN_X + i * (cardW + gap);
    doc.setFillColor(...CARD_BG);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, cardW, cardH, 1.8, 1.8, 'FD');
    doc.setFillColor(...(card.accent || BRAND));
    doc.rect(x, y, cardW, 1.3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.1);
    doc.setTextColor(...MUTED);
    doc.text(String(card.label || '').toUpperCase(), x + 3, y + 5.6);

    doc.setFont('helvetica', 'bold');
    let valSize = 11.2;
    const valText = String(card.value ?? '—');
    doc.setFontSize(valSize);
    while (valSize > 7.5 && doc.getTextWidth(valText) > cardW - 6) {
      valSize -= 0.5;
      doc.setFontSize(valSize);
    }
    doc.setTextColor(...(card.valueColor || BRAND));
    doc.text(valText, x + 3, y + 11.8);

    if (card.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.1);
      doc.setTextColor(...SLATE);
      doc.text(String(card.sub), x + 3, y + 15.8);
    }
  });
  return y + cardH + 5;
}

function drawMiniTitle(doc, y, title, hint) {
  y = ensureSpace(doc, y, 16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...INK);
  doc.text(title, MARGIN_X, y + 3);
  if (hint) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(...MUTED);
    doc.text(hint, PAGE_W - MARGIN_X, y + 3, { align: 'right' });
  }
  return y + 5.2;
}

function drawHorizontalBars(doc, { x, y, w, title, items, maxValue, threshold, formatValue }) {
  const rowH = 5.4;
  const labelW = Math.min(40, w * 0.3);
  const valW = 24;
  const barX = x + labelW + 2;
  const barW = Math.max(20, w - labelW - valW - 4);
  const max = Math.max(1, maxValue || Math.max(...items.map(i => Number(i.value) || 0), 1));

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...BRAND);
  doc.text(title, x, y + 2.8);
  let cy = y + 5.5;

  const trackTop = cy;
  items.forEach(item => {
    const val = Number(item.value) || 0;
    const label = String(item.label || '');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(...SLATE);
    doc.text(label.length > 22 ? `${label.slice(0, 21)}…` : label, x, cy + 3.2);

    doc.setFillColor(...FOOT_BG);
    doc.roundedRect(barX, cy + 0.6, barW, 3.2, 0.8, 0.8, 'F');
    if (val > 0) {
      const fillW = Math.max(1, Math.min(barW, (val / max) * barW));
      doc.setFillColor(...(item.color || BRAND_ACCENT));
      doc.roundedRect(barX, cy + 0.6, fillW, 3.2, 0.8, 0.8, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...INK);
    doc.text(formatValue ? formatValue(val, item) : String(val), x + w, cy + 3.2, {
      align: 'right',
    });
    cy += rowH;
  });

  if (threshold !== undefined && threshold !== null && items.length > 0) {
    const tx = barX + (Math.min(max, Math.max(0, threshold)) / max) * barW;
    doc.setDrawColor(...ROSE);
    doc.setLineWidth(0.3);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(tx, trackTop, tx, cy - 1);
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(...ROSE_DARK);
    doc.text(`${threshold}%`, tx, trackTop - 1, { align: 'center' });
  }

  return cy + 2;
}

function drawGradeStrip(doc, y, gradeCounts, totalMarks) {
  y = ensureSpace(doc, y, 16);
  const gap = 2.2;
  const w = (PRINTABLE_W - gap * (GRADE_SCALE.length - 1)) / GRADE_SCALE.length;
  GRADE_SCALE.forEach((g, idx) => {
    const count = Number(gradeCounts?.[g.label] || 0);
    const pct = totalMarks > 0 ? ((count / totalMarks) * 100).toFixed(1) : '0.0';
    const st = GRADE_STYLE[g.label] || { fill: CARD_BG, text: INK, bar: BRAND };
    const x = MARGIN_X + idx * (w + gap);
    doc.setFillColor(...st.fill);
    doc.setDrawColor(...st.bar);
    doc.setLineWidth(0.18);
    doc.roundedRect(x, y, w, 11.5, 1.4, 1.4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...st.text);
    doc.text(g.label, x + 3, y + 5.2);

    doc.setFontSize(8.4);
    doc.text(fmtNum(count), x + w - 3, y + 5.2, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...SLATE);
    doc.text(`>=${g.min}% · ${pct}%`, x + 3, y + 9.2);
  });
  return y + 15;
}

function pctTone(pct, high = 90, mid = 75) {
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) return null;
  if (pct >= high) return { fill: EMERALD_SOFT, text: EMERALD_DARK };
  if (pct >= mid) return { fill: AMBER_SOFT, text: AMBER_DARK };
  return { fill: ROSE_SOFT, text: ROSE_DARK };
}

function stampHeadersAndFooters(doc, { logo, report }) {
  const totalPages = doc.internal.getNumberOfPages();
  const generatedStr = new Date(report.meta.generatedAt || Date.now()).toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const scope = `${report.meta.selectedClassName}${report.meta.activeOnly ? ' · Active Students' : ' · All Students'}`;

  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    drawSchoolHeader(doc, {
      logo,
      title: 'EXECUTIVE SCHOOL REPORT',
      subtitle: `${report.meta.periodLabel}  |  ${scope}`,
    });

    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, PAGE_H - 11.5, PAGE_W - MARGIN_X, PAGE_H - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...MUTED);
    doc.text(
      `DAR-E-ARQAM SCHOOL  |  Super Admin Master Report  |  Generated ${generatedStr} PKT`,
      MARGIN_X,
      PAGE_H - 7.5
    );
    doc.setFont('helvetica', 'bold');
    doc.text(`Page ${p} of ${totalPages}`, PAGE_W - MARGIN_X, PAGE_H - 7.5, { align: 'right' });
  }
}

export function buildSuperAdminReportPDFDoc(
  report,
  {
    logo = null,
    sections = {
      overview: true,
      fees: true,
      attendance: true,
      defaulters: true,
      academics: true,
      checking: true,
      engagement: true,
      students: true,
    },
  } = {}
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const ov = report.overview;
  const fees = report.fees;
  const att = report.attendance;
  const def = report.defaulters;
  const acad = report.academics;
  const chk = report.checking || {
    totalDuties: 0,
    completed: 0,
    awaitingRecheck: 0,
    inProgress: 0,
    checking: 0,
    returned: 0,
    overdue: 0,
    completionPct: null,
    studentsChecked: 0,
    studentsNotPresent: 0,
    cleanCount: 0,
    cleanRatePct: null,
    unchecked: 0,
    noCorrection: 0,
    poorChecking: 0,
    wrongAnswer: 0,
    totalIssues: 0,
    byClass: [],
    byStaff: [],
    bySubject: [],
    dutiesList: [],
  };
  const eng = report.engagement || {
    diary: { totalEntries: 0, postedDays: 0, expectedDays: 0, coveragePct: null, byClass: [] },
    dailyRounds: { count: 0, totalScore: null, avgScore: null, avgPct: null, byClass: [] },
    syllabus: { count: 0, avgScore: null, list: [] },
    ptm: { count: 0, invited: 0, present: 0, attendancePct: null, list: [] },
    activities: { count: 0, list: [] },
  };
  const ops = report.operations;

  let y = HEADER_SAFE_TOP;
  let needFreshPage = false;
  const startSection = forceBreak => {
    if (forceBreak && needFreshPage) {
      doc.addPage();
      y = HEADER_SAFE_TOP;
    }
    needFreshPage = true;
  };

  // ── 01. SCHOOL AT A GLANCE ─────────────────────────────────────────────────
  if (sections.overview !== false) {
    startSection(false);
    y = drawSectionBanner(doc, y, '01', 'School at a Glance', `Period: ${report.meta.periodLabel}`);

    y = drawKpiRow(doc, y, [
      {
        label: 'Students',
        value: fmtNum(ov.totalStudents),
        sub: `${ov.totalClasses} classes · M:${ov.genderBreakdown.male} F:${ov.genderBreakdown.female}`,
        accent: BRAND,
      },
      {
        label: 'Attendance',
        value: fmtPct(ov.attendancePct),
        sub: `${ov.schoolDaysRecorded} days · ${ov.shortAttendanceCount} below 75%`,
        accent: ov.attendancePct !== null && ov.attendancePct < 75 ? ROSE : EMERALD,
        valueColor: ov.attendancePct !== null && ov.attendancePct < 75 ? ROSE_DARK : EMERALD_DARK,
      },
      {
        label: 'Net Fee Collected',
        value: fmtPKR(ov.netCollected),
        sub: `Adj: ${fmtPKR(ov.adjustmentTotal)} · ${fmtNum(fees.paymentCount)} rcpts`,
        accent: BLUE,
        valueColor: BLUE_DARK,
      },
      {
        label: 'Pending Dues',
        value: fmtPKR(ov.totalPending),
        sub: `${ov.defaulterCount} defaulters · Rec: ${fmtPct(ov.recoveryPct)}`,
        accent: AMBER,
        valueColor: AMBER_DARK,
      },
      {
        label: 'Tests & Results',
        value: `${ov.testsWithResults}/${ov.testsConducted}`,
        sub: `${fmtNum(ov.resultsEntered)} entries (${fmtPct(ov.entryCoveragePct)})`,
        accent: BRAND_ACCENT,
      },
      {
        label: 'Academic Avg',
        value: fmtPct(ov.avgMarksPct),
        sub: `Pass rate: ${fmtPct(ov.passRatePct)} (>=${PASS_THRESHOLD}%)`,
        accent: ov.avgMarksPct !== null && ov.avgMarksPct >= 70 ? EMERALD : BRAND_SUB,
      },
    ]);

    // Operations Snapshot Strip
    doc.setFillColor(...ZEBRA);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.18);
    doc.roundedRect(MARGIN_X, y, PRINTABLE_W, 8.5, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...SLATE);
    const opsSummary = [
      `Admissions: ${fmtNum(ops.admissionsInRange)}`,
      `Inquiries: ${fmtNum(ops.inquiriesInRange)}`,
      `Complaints: ${fmtNum(ops.complaintsInRange)} (${fmtNum(ops.openComplaints)} open)`,
      `Checking: ${chk.completed}/${chk.totalDuties} (${chk.totalIssues} issues)`,
      `Diary Cov: ${fmtPct(eng.diary.coveragePct)}`,
      `Daily Rounds: ${eng.dailyRounds.count}${eng.dailyRounds.avgScore !== null ? ` (${eng.dailyRounds.avgScore}/5)` : ''}`,
      `PTMs: ${eng.ptm.count}`,
      `Leaves/Short: ${fmtNum(att.leaveDays)}/${fmtNum(att.shortLeaves)}`,
      `Fines: ${fmtPKR(fees.lateFinesAddedInRange)}`,
    ].join('   |   ');
    doc.text(opsSummary, PAGE_W / 2, y + 5.4, { align: 'center' });
    y += 12.5;

    // Unified Class Scorecard Matrix
    y = drawMiniTitle(
      doc,
      y,
      'Class-by-Class Executive Scorecard',
      'Attendance, fee recovery, defaulters, tests conducted, results entered & academic performance'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          'Class',
          'Stu.',
          'Att %',
          '<75%',
          'Collected',
          'Pending',
          'Def.',
          'Rec %',
          'Tests',
          'Entries',
          'Avg %',
          'Pass %',
          'Chk Duties',
          'Chk Iss.',
          'Diary %',
        ],
      ],
      body: ov.classScorecard.length
        ? ov.classScorecard.map(c => [
            c.className,
            fmtNum(c.studentCount),
            fmtPct(c.attendancePct),
            fmtNum(c.shortAttendanceCount),
            fmtNum(c.collected),
            fmtNum(c.pending),
            fmtNum(c.defaulterCount),
            fmtPct(c.recoveryPct),
            fmtNum(c.testsConducted),
            fmtNum(c.resultsEntered),
            fmtPct(c.avgPct),
            fmtPct(c.passRatePct),
            `${c.checkingDutiesCompleted || 0}/${c.checkingDutiesTotal || 0}`,
            fmtNum(c.checkingIssues || 0),
            fmtPct(c.diaryCoveragePct),
          ])
        : [
            [
              'No class records for selected filters',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ],
      foot: [
        [
          'SCHOOL TOTAL',
          fmtNum(ov.totalStudents),
          fmtPct(ov.attendancePct),
          fmtNum(ov.shortAttendanceCount),
          fmtNum(ov.netCollected),
          fmtNum(ov.totalPending),
          fmtNum(ov.defaulterCount),
          fmtPct(ov.recoveryPct),
          fmtNum(ov.testsConducted),
          fmtNum(ov.resultsEntered),
          fmtPct(ov.avgMarksPct),
          fmtPct(ov.passRatePct),
          `${chk.completed}/${chk.totalDuties}`,
          fmtNum(chk.totalIssues),
          fmtPct(eng.diary.coveragePct),
        ],
      ],
      showFoot: 'lastPage',
      columnStyles: {
        0: { cellWidth: 26, fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
        10: { halign: 'right', fontStyle: 'bold' },
        11: { halign: 'right' },
        12: { halign: 'center' },
        13: { halign: 'right' },
        14: { halign: 'right' },
      },
      didParseCell: data => {
        if (data.section === 'body' && ov.classScorecard[data.row.index]) {
          const row = ov.classScorecard[data.row.index];
          if (data.column.index === 2) {
            const tone = pctTone(row.attendancePct, 90, 75);
            if (tone) {
              data.cell.styles.fillColor = tone.fill;
              data.cell.styles.textColor = tone.text;
            }
          }
          if (data.column.index === 10) {
            const tone = pctTone(row.avgPct, 75, 50);
            if (tone) {
              data.cell.styles.fillColor = tone.fill;
              data.cell.styles.textColor = tone.text;
            }
          }
        }
      },
    });
    y = doc.lastAutoTable.finalY + 8;

    // Compact Visual Row: Class Attendance & Class Academic Avg side by side
    if (ov.classScorecard.length > 0) {
      const chartH = Math.max(24, ov.classScorecard.length * 5.4 + 10);
      y = ensureSpace(doc, y, chartH);
      const halfW = (PRINTABLE_W - 10) / 2;
      drawHorizontalBars(doc, {
        x: MARGIN_X,
        y,
        w: halfW,
        title: 'Class Attendance % (vs 75% Threshold)',
        items: ov.classScorecard.map(c => ({
          label: c.className,
          value: c.attendancePct || 0,
          color:
            c.attendancePct === null
              ? BORDER
              : c.attendancePct >= 90
                ? EMERALD
                : c.attendancePct >= 75
                  ? AMBER
                  : ROSE,
        })),
        maxValue: 100,
        threshold: 75,
        formatValue: (v, item) => (item.color === BORDER ? '—' : `${v.toFixed(1)}%`),
      });

      drawHorizontalBars(doc, {
        x: MARGIN_X + halfW + 10,
        y,
        w: halfW,
        title: 'Class Academic Average %',
        items: ov.classScorecard.map(c => ({
          label: c.className,
          value: c.avgPct || 0,
          color:
            c.avgPct === null ? BORDER : c.avgPct >= 75 ? EMERALD : c.avgPct >= 50 ? BLUE : ROSE,
        })),
        maxValue: 100,
        threshold: PASS_THRESHOLD,
        formatValue: (v, item) => (item.color === BORDER ? '—' : `${v.toFixed(1)}%`),
      });
      y += chartH;
    }
  }

  // ── 02. FEE COLLECTION & BILLING ───────────────────────────────────────────
  if (sections.fees !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '02',
      'Fee Collection & Billing Report',
      `Adjustments separated from net cash/digital collection`
    );

    y = drawKpiRow(doc, y, [
      {
        label: 'Net Collected',
        value: fmtPKR(fees.netCollected),
        sub: 'Excludes payment adjustments',
        accent: EMERALD,
        valueColor: EMERALD_DARK,
      },
      {
        label: 'Adjustments',
        value: fmtPKR(fees.adjustmentTotal),
        sub: `Gross entries: ${fmtPKR(fees.grossPayments)}`,
        accent: SLATE,
      },
      {
        label: 'Invoices Issued',
        value: fmtNum(fees.invoicesIssued),
        sub: `Paid:${fees.invoiceCountsByStatus.paid} Part:${fees.invoiceCountsByStatus.partial} Unp:${fees.invoiceCountsByStatus.unpaid}`,
        accent: BRAND,
      },
      {
        label: 'Late Fines Billed',
        value: fmtPKR(fees.lateFinesAddedInRange),
        sub: 'On invoices in period',
        accent: AMBER,
        valueColor: AMBER_DARK,
      },
      {
        label: 'Recovery Rate',
        value: fmtPct(fees.recoveryPct),
        sub: `Pending: ${fmtPKR(fees.totalPending)}`,
        accent: BLUE,
        valueColor: BLUE_DARK,
      },
    ]);

    // Payment method + fee type side-by-side table
    const maxLen = Math.max(fees.byFeeType.length, fees.byMethod.length, 1);
    y = drawMiniTitle(doc, y, 'Collection by Fee Type & Payment Method', 'PKR');
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        ['Fee Type (Net)', 'Amount (PKR)', 'Share', 'Payment Method', 'Amount (PKR)', 'Share'],
      ],
      body: Array.from({ length: maxLen }, (_, idx) => {
        const ft = fees.byFeeType[idx];
        const pm = fees.byMethod[idx];
        return [
          ft ? ft.feeType : '',
          ft ? fmtNum(ft.amount) : '',
          ft && fees.netCollected > 0
            ? `${((ft.amount / fees.netCollected) * 100).toFixed(1)}%`
            : '',
          pm ? pm.method : '',
          pm ? fmtNum(pm.amount) : '',
          pm && fees.grossPayments > 0
            ? `${((pm.amount / fees.grossPayments) * 100).toFixed(1)}%`
            : '',
        ];
      }),
      columnStyles: {
        1: { halign: 'right', fontStyle: 'bold' },
        2: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
      },
    });
    y = doc.lastAutoTable.finalY + 6;

    // Cashier reconciliation
    y = drawMiniTitle(
      doc,
      y,
      'Cashier Collection Reconciliation',
      'Separated by payment method for handover audit'
    );
    const methods = fees.paymentMethodColumns.length ? fees.paymentMethodColumns : ['CASH'];
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [['Cashier', ...methods, 'Net (PKR)', 'Total (PKR)']],
      body: fees.byCashier.length
        ? fees.byCashier.map(row => [
            row.cashier,
            ...methods.map(m => fmtNum(row.methods[m] || 0)),
            fmtNum(row.net),
            fmtNum(row.total),
          ])
        : [['No payments recorded in this period', ...methods.map(() => '0'), '0', '0']],
      foot: [
        [
          'TOTAL',
          ...methods.map(m =>
            fmtNum(fees.byCashier.reduce((s, r) => s + Number(r.methods[m] || 0), 0))
          ),
          fmtNum(fees.netCollected),
          fmtNum(fees.grossPayments),
        ],
      ],
      showFoot: 'lastPage',
      columnStyles: Object.fromEntries(
        Array.from({ length: methods.length + 2 }, (_, idx) => [idx + 1, { halign: 'right' }])
      ),
    });
    y = doc.lastAutoTable.finalY + 6;

    // Class-wise fee summary
    y = drawMiniTitle(
      doc,
      y,
      'Class-Wise Fee Collection vs Pending',
      'Pending uses latest unpaid/partial invoice per student in period'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [['Class', 'Students', 'Collected (PKR)', 'Pending (PKR)', 'Defaulters', 'Recovery %']],
      body: fees.byClass.map(c => [
        c.className,
        fmtNum(c.studentCount),
        fmtNum(c.collected),
        fmtNum(c.pending),
        fmtNum(c.defaulterCount),
        fmtPct(c.recoveryPct),
      ]),
      foot: [
        [
          'TOTAL',
          fmtNum(ov.totalStudents),
          fmtNum(fees.netCollected),
          fmtNum(fees.totalPending),
          fmtNum(def.count),
          fmtPct(fees.recoveryPct),
        ],
      ],
      showFoot: 'lastPage',
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── 03. ATTENDANCE REPORT BY CLASS ─────────────────────────────────────────
  if (sections.attendance !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '03',
      'Attendance Report by Class',
      'Duplicate student/date records deduplicated; leaves shown separately'
    );

    y = drawKpiRow(doc, y, [
      {
        label: 'School Attendance',
        value: fmtPct(att.overallPct),
        sub: `${fmtNum(att.totalMarked)} marked slots`,
        accent: att.overallPct !== null && att.overallPct < 75 ? ROSE : EMERALD,
        valueColor: att.overallPct !== null && att.overallPct < 75 ? ROSE_DARK : EMERALD_DARK,
      },
      {
        label: 'Total Present',
        value: fmtNum(att.totalPresent),
        accent: EMERALD,
        valueColor: EMERALD_DARK,
      },
      {
        label: 'Total Absent',
        value: fmtNum(att.totalAbsent),
        accent: ROSE,
        valueColor: ROSE_DARK,
      },
      { label: 'Days Recorded', value: fmtNum(att.schoolDaysRecorded), accent: BRAND },
      {
        label: 'Leaves / Short',
        value: `${fmtNum(att.leaveDays)} / ${fmtNum(att.shortLeaves)}`,
        sub: 'Approved full-day / early out',
        accent: BLUE,
      },
      {
        label: 'Short Att (<75%)',
        value: fmtNum(att.shortAttendanceCount),
        sub: 'Students needing follow-up',
        accent: AMBER,
        valueColor: AMBER_DARK,
      },
    ]);

    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          'Class',
          'Students',
          'Marked',
          'Days',
          'Present',
          'Absent',
          'Approved Leaves',
          'Short Leaves',
          '<75% Count',
          'Attendance %',
        ],
      ],
      body: att.byClass.map(c => [
        c.className,
        fmtNum(c.studentCount),
        fmtNum(c.markedStudents),
        fmtNum(c.daysRecorded),
        fmtNum(c.present),
        fmtNum(c.absent),
        fmtNum(c.leaveDays),
        fmtNum(c.shortLeaves),
        fmtNum(c.shortAttendanceCount),
        fmtPct(c.attendancePct),
      ]),
      foot: [
        [
          'TOTAL',
          fmtNum(ov.totalStudents),
          fmtNum(att.students.filter(s => s.totalDays > 0).length),
          fmtNum(att.schoolDaysRecorded),
          fmtNum(att.totalPresent),
          fmtNum(att.totalAbsent),
          fmtNum(att.leaveDays),
          fmtNum(att.shortLeaves),
          fmtNum(att.shortAttendanceCount),
          fmtPct(att.overallPct),
        ],
      ],
      showFoot: 'lastPage',
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: data => {
        if (data.section === 'body' && data.column.index === 9 && att.byClass[data.row.index]) {
          const tone = pctTone(att.byClass[data.row.index].attendancePct, 90, 75);
          if (tone) {
            data.cell.styles.fillColor = tone.fill;
            data.cell.styles.textColor = tone.text;
          }
        }
      },
    });
    y = doc.lastAutoTable.finalY + 7;

    const shortList = att.students.filter(s => s.attendancePct !== null && s.attendancePct < 75);
    if (shortList.length > 0) {
      y = drawMiniTitle(
        doc,
        y,
        `Short Attendance Watchlist (${shortList.length} students below 75%)`,
        'Sorted lowest first'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            '#',
            'ID',
            'Student Name',
            'Father Name',
            'Class',
            'Present',
            'Absent',
            'Leaves',
            'Phone',
            'Att %',
          ],
        ],
        body: shortList.map((s, idx) => [
          idx + 1,
          s.studentid,
          s.name,
          s.fathername,
          s.className,
          fmtNum(s.present),
          fmtNum(s.absent),
          fmtNum(s.leaveDays),
          s.mobilenumber || '—',
          fmtPct(s.attendancePct),
        ]),
        columnStyles: {
          0: { halign: 'center', cellWidth: 9 },
          1: { cellWidth: 21 },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right' },
          9: { halign: 'right', fontStyle: 'bold', textColor: ROSE_DARK, fillColor: ROSE_SOFT },
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }
  }

  // ── 04. FEE DEFAULTERS ─────────────────────────────────────────────────────
  if (sections.defaulters !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '04',
      'Fee Defaulters Report',
      `${def.count} students · ${fmtPKR(def.totalPending)} total pending (latest invoice per student)`
    );

    if (def.byClass.length > 0) {
      y = drawMiniTitle(doc, y, 'Class-Wise Pending Breakdown', 'PKR');
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            'Class',
            'Defaulters',
            'Current Tuition',
            'Prev. Tuition',
            'Annual',
            'Stationery',
            'Late Fine',
            'Arrears',
            'Total Pending',
          ],
        ],
        body: def.byClass.map(c => [
          c.className,
          fmtNum(c.defaulterCount),
          fmtNum(c.currentTuition),
          fmtNum(c.prevTuition),
          fmtNum(c.annualCharges),
          fmtNum(c.stationeryCharges),
          fmtNum(c.lateFine),
          fmtNum(c.arrears),
          fmtNum(c.totalPending),
        ]),
        foot: [
          [
            'TOTAL',
            fmtNum(def.count),
            fmtNum(def.byClass.reduce((s, c) => s + c.currentTuition, 0)),
            fmtNum(def.byClass.reduce((s, c) => s + c.prevTuition, 0)),
            fmtNum(def.byClass.reduce((s, c) => s + c.annualCharges, 0)),
            fmtNum(def.byClass.reduce((s, c) => s + c.stationeryCharges, 0)),
            fmtNum(def.byClass.reduce((s, c) => s + c.lateFine, 0)),
            fmtNum(def.byClass.reduce((s, c) => s + c.arrears, 0)),
            fmtNum(def.totalPending),
          ],
        ],
        showFoot: 'lastPage',
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right' },
          8: { halign: 'right', fontStyle: 'bold', textColor: ROSE_DARK },
        },
      });
      y = doc.lastAutoTable.finalY + 7;
    }

    y = drawMiniTitle(
      doc,
      y,
      `Defaulter Student Register (${def.count})`,
      'Sorted by highest pending balance'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          '#',
          'ID',
          'Student Name',
          'Father Name',
          'Class',
          'Phone',
          'Curr. Tuit.',
          'Prev. Tuit.',
          'Annual/Stat.',
          'Fine/Arr.',
          'Paid (Range)',
          'Pending (PKR)',
          'Last Paid',
        ],
      ],
      body: def.list.length
        ? def.list.map((d, idx) => [
            idx + 1,
            d.studentid,
            d.name,
            d.fathername,
            d.className,
            d.mobilenumber || '—',
            fmtNum(d.currentTuition),
            fmtNum(d.prevTuition),
            fmtNum(d.annualCharges + d.stationeryCharges),
            fmtNum(d.lateFine + d.arrears),
            fmtNum(d.paidInRange),
            fmtNum(d.totalPending),
            d.lastPaymentAt ? fmtDate(d.lastPaymentAt) : '—',
          ])
        : [
            [
              '',
              '',
              'No defaulters found for this period.',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ],
      styles: {
        ...baseTableStyle().styles,
        fontSize: 6.7,
        cellPadding: { top: 1.35, bottom: 1.35, left: 1.8, right: 1.8 },
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { cellWidth: 21 },
        5: { cellWidth: 22 },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
        10: { halign: 'right' },
        11: { halign: 'right', fontStyle: 'bold', textColor: ROSE_DARK },
        12: { cellWidth: 20, halign: 'center' },
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // ── 05. ACADEMIC PERFORMANCE & TESTS ───────────────────────────────────────
  if (sections.academics !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '05',
      'Academic Performance & Test Tracking',
      `Pass threshold: ${PASS_THRESHOLD}% · Missing marks excluded (not treated as zero)`
    );

    y = drawKpiRow(doc, y, [
      {
        label: 'Tests Conducted',
        value: fmtNum(acad.testsConducted),
        sub: `${acad.testsWithResults} with results`,
        accent: BRAND,
      },
      {
        label: 'Pending Results',
        value: fmtNum(acad.testsPendingResults),
        sub: 'Tests with 0 entries',
        accent: acad.testsPendingResults > 0 ? AMBER : EMERALD,
        valueColor: acad.testsPendingResults > 0 ? AMBER_DARK : EMERALD_DARK,
      },
      {
        label: 'Results Entered',
        value: fmtNum(acad.resultsEntered),
        sub: `of ${fmtNum(acad.expectedEntries)} expected`,
        accent: BLUE,
      },
      {
        label: 'Entry Coverage',
        value: fmtPct(acad.entryCoveragePct),
        sub: 'Marks entered vs roster × tests',
        accent: BRAND_ACCENT,
      },
      {
        label: 'Mean / Median',
        value: `${fmtPct(acad.avgPct)} / ${fmtPct(acad.medianPct)}`,
        sub: 'Across all entered marks',
        accent: BRAND_SUB,
      },
      {
        label: 'Pass Rate',
        value: fmtPct(acad.passRatePct),
        sub: `Scoring >= ${PASS_THRESHOLD}%`,
        accent: acad.passRatePct !== null && acad.passRatePct >= 75 ? EMERALD : ROSE,
      },
    ]);

    y = drawGradeStrip(doc, y, acad.gradeCounts, acad.resultsEntered);

    y = drawMiniTitle(
      doc,
      y,
      'Class-Wise Academic Summary & Test Coverage',
      'Tests conducted, results entered, coverage & scores'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          'Class',
          'Students',
          'Tests Conducted',
          'With Results',
          'Pending',
          'Results Entered',
          'Expected',
          'Coverage %',
          'Avg %',
          'Median %',
          'High %',
          'Low %',
          'Pass %',
        ],
      ],
      body: acad.byClass.map(c => [
        c.className,
        fmtNum(c.studentCount),
        fmtNum(c.testsConducted),
        fmtNum(c.testsWithResults),
        fmtNum(c.testsPendingResults),
        fmtNum(c.resultsEntered),
        fmtNum(c.expectedEntries),
        fmtPct(c.entryCoveragePct),
        fmtPct(c.avgPct),
        fmtPct(c.medianPct),
        fmtPct(c.highestPct),
        fmtPct(c.lowestPct),
        fmtPct(c.passRatePct),
      ]),
      foot: [
        [
          'TOTAL',
          fmtNum(ov.totalStudents),
          fmtNum(acad.testsConducted),
          fmtNum(acad.testsWithResults),
          fmtNum(acad.testsPendingResults),
          fmtNum(acad.resultsEntered),
          fmtNum(acad.expectedEntries),
          fmtPct(acad.entryCoveragePct),
          fmtPct(acad.avgPct),
          fmtPct(acad.medianPct),
          '—',
          '—',
          fmtPct(acad.passRatePct),
        ],
      ],
      showFoot: 'lastPage',
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
        9: { halign: 'right' },
        10: { halign: 'right' },
        11: { halign: 'right' },
        12: { halign: 'right' },
      },
      didParseCell: data => {
        if (data.section === 'body' && acad.byClass[data.row.index]) {
          const row = acad.byClass[data.row.index];
          if (data.column.index === 4 && row.testsPendingResults > 0) {
            data.cell.styles.fillColor = AMBER_SOFT;
            data.cell.styles.textColor = AMBER_DARK;
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.column.index === 8) {
            const tone = pctTone(row.avgPct, 75, 50);
            if (tone) {
              data.cell.styles.fillColor = tone.fill;
              data.cell.styles.textColor = tone.text;
            }
          }
        }
      },
    });
    y = doc.lastAutoTable.finalY + 7;

    y = drawMiniTitle(
      doc,
      y,
      `Test-by-Test Register (${acad.testsList.length} tests)`,
      'Shows results entered per conducted test'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          'Date',
          'Class',
          'Subject',
          'Test Name',
          'Type',
          'Entered / Class',
          'Coverage %',
          'Avg %',
          'Pass %',
          'Status',
        ],
      ],
      body: acad.testsList.length
        ? acad.testsList.map(t => [
            fmtDate(t.date),
            t.className,
            t.subject,
            t.testName,
            t.testType,
            `${t.resultsEntered} / ${t.classSize}`,
            fmtPct(t.coveragePct),
            fmtPct(t.avgPct),
            fmtPct(t.passRatePct),
            t.entryStatus,
          ])
        : [['No tests conducted in this period', '', '', '', '', '', '', '', '', '']],
      styles: { ...baseTableStyle().styles, fontSize: 6.9 },
      columnStyles: {
        0: { cellWidth: 21 },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
        8: { halign: 'right' },
        9: { halign: 'center', fontStyle: 'bold', cellWidth: 19 },
      },
      didParseCell: data => {
        if (data.section === 'body' && data.column.index === 9 && acad.testsList[data.row.index]) {
          const status = acad.testsList[data.row.index].entryStatus;
          if (status === 'Complete') {
            data.cell.styles.fillColor = EMERALD_SOFT;
            data.cell.styles.textColor = EMERALD_DARK;
          } else if (status === 'Partial') {
            data.cell.styles.fillColor = AMBER_SOFT;
            data.cell.styles.textColor = AMBER_DARK;
          } else {
            data.cell.styles.fillColor = ROSE_SOFT;
            data.cell.styles.textColor = ROSE_DARK;
          }
        }
      },
    });
    y = doc.lastAutoTable.finalY + 7;

    // Subject-wise & Test-type deep academic breakdown
    if ((acad.bySubject || []).length > 0) {
      y = drawMiniTitle(
        doc,
        y,
        'Subject-Wise Academic Performance & Checking Issues',
        'Weakest subjects listed first'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            'Subject',
            'Tests',
            'W/ Results',
            'Entries',
            'Avg %',
            'Median %',
            'High / Low',
            'Pass %',
            'Chk Issues',
          ],
        ],
        body: acad.bySubject.map(s => [
          s.subject,
          fmtNum(s.testsConducted),
          fmtNum(s.testsWithResults),
          fmtNum(s.resultsEntered),
          fmtPct(s.avgPct),
          fmtPct(s.medianPct),
          s.highestPct !== null ? `${fmtPct(s.highestPct)} / ${fmtPct(s.lowestPct)}` : '—',
          fmtPct(s.passRatePct),
          fmtNum(s.checkingIssues || 0),
        ]),
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right' },
          8: { halign: 'right' },
        },
      });
      y = doc.lastAutoTable.finalY + 6;
    }

    if ((acad.byTestType || []).length > 0) {
      y = drawMiniTitle(doc, y, 'Assessment Type Breakdown', 'Monthly, Midterm & Terminal');
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            'Assessment Type',
            'Tests Conducted',
            'With Results',
            'Results Entered',
            'Avg %',
            'Pass %',
          ],
        ],
        body: acad.byTestType.map(t => [
          t.testType,
          fmtNum(t.testsConducted),
          fmtNum(t.testsWithResults),
          fmtNum(t.resultsEntered),
          fmtPct(t.avgPct),
          fmtPct(t.passRatePct),
        ]),
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right' },
        },
      });
      y = doc.lastAutoTable.finalY + 6;
    }

    if ((acad.topPerformers || []).length > 0) {
      y = drawMiniTitle(
        doc,
        y,
        'Top Performers (School Honour Roll)',
        'Top 10 students by average %'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          ['#', 'ID', 'Student Name', 'Class', 'Tests', 'Obt./Total', 'Avg %', 'Grade', 'Att %'],
        ],
        body: acad.topPerformers.map((s, idx) => [
          idx + 1,
          s.studentid,
          s.name,
          s.className,
          s.testsEntered,
          `${fmtNum(s.obtainedTotal)} / ${fmtNum(s.maxTotal)}`,
          fmtPct(s.avgPct),
          s.grade,
          fmtPct(s.attendancePct),
        ]),
        columnStyles: {
          0: { halign: 'center', cellWidth: 9, fontStyle: 'bold' },
          1: { cellWidth: 21 },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right', fontStyle: 'bold' },
          7: { halign: 'center', fontStyle: 'bold' },
          8: { halign: 'right' },
        },
      });
      y = doc.lastAutoTable.finalY + 6;
    }

    if ((acad.atRiskStudents || []).length > 0) {
      const riskSlice = acad.atRiskStudents.slice(0, 30);
      y = drawMiniTitle(
        doc,
        y,
        `Students Requiring Follow-Up (${acad.atRiskStudents.length} flagged · showing top ${riskSlice.length})`,
        'Flagged for <50% academics, <75% attendance, >=3 checking issues, or pending fee'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          ['ID', 'Student Name', 'Class', 'Avg %', 'Att %', 'Chk Iss.', 'Pending Fee', 'Flags'],
        ],
        body: riskSlice.map(s => [
          s.studentid,
          s.name,
          s.className,
          fmtPct(s.avgPct),
          fmtPct(s.attendancePct),
          fmtNum(s.checkingIssuesCount || 0),
          s.pendingFee > 0 ? fmtPKR(s.pendingFee) : 'Clear',
          s.riskFlags.join(' · '),
        ]),
        styles: { ...baseTableStyle().styles, fontSize: 6.6 },
        columnStyles: {
          0: { cellWidth: 20 },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }
  }

  // ── 06. CHECKING & RECHECKING QUALITY AUDIT ────────────────────────────────
  if (sections.checking !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '06',
      'Checking & Rechecking Quality Audit',
      `${chk.completed}/${chk.totalDuties} duties completed · ${chk.totalIssues} quality findings`
    );

    y = drawKpiRow(doc, y, [
      {
        label: 'Checking Duties',
        value: `${chk.completed} / ${chk.totalDuties}`,
        sub: `Completion: ${fmtPct(chk.completionPct)} · Overdue: ${chk.overdue}`,
        accent: chk.overdue > 0 ? AMBER : EMERALD,
      },
      {
        label: 'Pipeline Status',
        value: `${chk.awaitingRecheck} Ready`,
        sub: `Chk:${chk.checking} Prog:${chk.inProgress} Ret:${chk.returned}`,
        accent: BLUE,
      },
      {
        label: 'Students Checked',
        value: fmtNum(chk.studentsChecked),
        sub: `Not present: ${fmtNum(chk.studentsNotPresent)}`,
        accent: BRAND,
      },
      {
        label: 'Clean Notebooks',
        value: fmtPct(chk.cleanRatePct),
        sub: `${fmtNum(chk.cleanCount)} zero-issue checks`,
        accent: chk.cleanRatePct !== null && chk.cleanRatePct >= 60 ? EMERALD : AMBER,
      },
      {
        label: 'Total Issues',
        value: fmtNum(chk.totalIssues),
        sub: `Unchk:${chk.unchecked} NoCorr:${chk.noCorrection}`,
        accent: chk.totalIssues > 0 ? ROSE : EMERALD,
        valueColor: chk.totalIssues > 0 ? ROSE_DARK : EMERALD_DARK,
      },
      {
        label: 'Critical Errors',
        value: `${chk.poorChecking} / ${chk.wrongAnswer}`,
        sub: 'Poor checking / Wrong ans.',
        accent: chk.wrongAnswer > 0 ? ROSE : AMBER,
      },
    ]);

    const issueBarsH = Math.max(32, Math.max(4, Math.min(5, chk.bySubject.length)) * 5.4 + 14);
    y = ensureSpace(doc, y, issueBarsH);
    drawHorizontalBars(doc, {
      x: MARGIN_X,
      y,
      w: (PRINTABLE_W - 10) / 2,
      title: 'Checking Issue Breakdown (4-Metric Audit)',
      items: [
        { label: 'Unchecked', value: chk.unchecked, color: SLATE },
        { label: 'No correction', value: chk.noCorrection, color: BLUE },
        { label: 'Poor checking', value: chk.poorChecking, color: AMBER },
        { label: 'Wrong answer (Tchr)', value: chk.wrongAnswer, color: ROSE },
      ],
      formatValue: v => fmtNum(v),
    });
    if (chk.bySubject.length > 0) {
      drawHorizontalBars(doc, {
        x: MARGIN_X + (PRINTABLE_W - 10) / 2 + 10,
        y,
        w: (PRINTABLE_W - 10) / 2,
        title: 'Top Subjects by Checking Issues',
        items: chk.bySubject.slice(0, 5).map(s => ({
          label: s.subject,
          value: s.totalIssues,
          color: s.totalIssues > 0 ? BRAND_ACCENT : BORDER,
        })),
        formatValue: v => fmtNum(v),
      });
    }
    y += issueBarsH;

    y = drawMiniTitle(
      doc,
      y,
      'Class-Wise Checking & Rechecking Summary',
      'Active & completed duties in range'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          'Class',
          'Duties',
          'Done',
          'Ready',
          'Overdue',
          'Stu Chk',
          'Not Pres.',
          'Unchk',
          'No Corr.',
          'Poor Chk',
          'Wrong Ans',
          'Total Iss.',
          'Clean %',
        ],
      ],
      body: chk.byClass.some(c => c.totalDuties > 0)
        ? chk.byClass
            .filter(c => c.totalDuties > 0)
            .map(c => [
              c.className,
              fmtNum(c.totalDuties),
              fmtNum(c.completed),
              fmtNum(c.awaitingRecheck),
              fmtNum(c.overdue),
              fmtNum(c.studentsChecked),
              fmtNum(c.studentsNotPresent),
              fmtNum(c.unchecked),
              fmtNum(c.noCorrection),
              fmtNum(c.poorChecking),
              fmtNum(c.wrongAnswer),
              fmtNum(c.totalIssues),
              fmtPct(c.cleanRatePct),
            ])
        : [
            [
              'No checking duties recorded for this period',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ],
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' },
        9: { halign: 'right' },
        10: { halign: 'right' },
        11: { halign: 'right', fontStyle: 'bold' },
        12: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = doc.lastAutoTable.finalY + 6;

    if (chk.byStaff.length > 0) {
      y = drawMiniTitle(
        doc,
        y,
        'Staff Checking & Rechecking Accountability',
        'Grouped by checker & rechecker role'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            'Staff Member',
            'Role',
            'Duties',
            'Done',
            'Pending',
            'Overdue',
            'Stu Chk',
            'Unchk',
            'No Corr.',
            'Poor',
            'Wrong',
            'Total Iss.',
            'Clean %',
          ],
        ],
        body: chk.byStaff.map(s => [
          s.name,
          s.role,
          fmtNum(s.totalDuties),
          fmtNum(s.completed),
          fmtNum(s.pending),
          fmtNum(s.overdue),
          fmtNum(s.studentsChecked),
          fmtNum(s.unchecked),
          fmtNum(s.noCorrection),
          fmtNum(s.poorChecking),
          fmtNum(s.wrongAnswer),
          fmtNum(s.totalIssues),
          fmtPct(s.cleanRatePct),
        ]),
        columnStyles: {
          0: { fontStyle: 'bold' },
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right' },
          8: { halign: 'right' },
          9: { halign: 'right' },
          10: { halign: 'right' },
          11: { halign: 'right', fontStyle: 'bold' },
          12: { halign: 'right' },
        },
      });
      y = doc.lastAutoTable.finalY + 6;
    }

    if (chk.dutiesList.length > 0) {
      y = drawMiniTitle(
        doc,
        y,
        `Checking Duties Register (${chk.dutiesList.length})`,
        'Includes checker, rechecker, status & findings'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            'Class',
            'Subject',
            'Title',
            'Checker',
            'Rechecker',
            'Due',
            'Status',
            'Stu Chk',
            'Iss.',
            'Notes',
          ],
        ],
        body: chk.dutiesList.map(d => [
          d.className,
          d.subject,
          d.title,
          d.checkerName,
          d.recheckerName,
          d.recheckingDeadline
            ? fmtDate(d.recheckingDeadline)
            : d.checkingDeadline
              ? fmtDate(d.checkingDeadline)
              : '—',
          d.isOverdue ? `${d.status} (!)` : d.status,
          fmtNum(d.studentsChecked),
          fmtNum(d.totalIssues),
          d.reviewNotes ? String(d.reviewNotes).slice(0, 50) : '—',
        ]),
        styles: { ...baseTableStyle().styles, fontSize: 6.5 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 19 },
          5: { cellWidth: 20 },
          6: { cellWidth: 23, halign: 'center' },
          7: { halign: 'right', cellWidth: 13 },
          8: { halign: 'right', fontStyle: 'bold', cellWidth: 11 },
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }
  }

  // ── 07. ACADEMIC ENGAGEMENT (DIARY, SYLLABUS, DAILY ROUNDS & PTM) ──────────
  if (sections.engagement !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '07',
      'Academic Engagement: Diary, Rounds, Syllabus & PTM',
      'Classroom delivery quality and parent partnership metrics'
    );

    y = drawKpiRow(doc, y, [
      {
        label: 'Diary Coverage',
        value: fmtPct(eng.diary.coveragePct),
        sub: `${eng.diary.totalEntries} entries · ${eng.diary.postedDays}/${eng.diary.expectedDays} class-days`,
        accent: eng.diary.coveragePct !== null && eng.diary.coveragePct >= 80 ? EMERALD : AMBER,
      },
      {
        label: 'Daily Rounds',
        value: fmtNum(eng.dailyRounds.count),
        sub:
          eng.dailyRounds.avgScore !== null
            ? `Avg: ${eng.dailyRounds.avgScore}/5 (${fmtPct(eng.dailyRounds.avgPct)})`
            : 'No visits in period',
        accent: BRAND,
      },
      {
        label: 'Syllabus Logs',
        value: fmtNum(eng.syllabus.count),
        sub:
          eng.syllabus.avgScore !== null
            ? `Avg score: ${fmtPct(eng.syllabus.avgScore)}`
            : 'Progress updates',
        accent: BLUE,
      },
      {
        label: 'PTM Meetings',
        value: fmtNum(eng.ptm.count),
        sub: `Parent att: ${eng.ptm.present}/${eng.ptm.invited} (${fmtPct(eng.ptm.attendancePct)})`,
        accent: BRAND_ACCENT,
      },
      {
        label: 'Activities',
        value: fmtNum(eng.activities.count),
        sub: 'School events in range',
        accent: EMERALD,
      },
    ]);

    y = drawMiniTitle(
      doc,
      y,
      'Daily Diary Compliance by Class',
      'Days with diary posted vs attendance days recorded'
    );
    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [['Class', 'Diary Entries', 'Days Posted', 'School Days Recorded', 'Compliance %']],
      body: eng.diary.byClass.map(c => [
        c.className,
        fmtNum(c.entries),
        fmtNum(c.daysPosted),
        fmtNum(c.schoolDays),
        fmtPct(c.coveragePct),
      ]),
      columnStyles: {
        0: { fontStyle: 'bold' },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });
    y = doc.lastAutoTable.finalY + 6;

    if ((eng.dailyRounds.byClass || []).length > 0) {
      y = drawMiniTitle(
        doc,
        y,
        `Daily Rounds Summary by Class (${eng.dailyRounds.count} visits)`,
        'Summed by class · Scored out of 5'
      );
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [
          [
            'Class',
            'Visits',
            'Total Score',
            'Avg / 5',
            'Score %',
            'High / Low',
            'Actionables',
            'Subjects Observed',
          ],
        ],
        body: eng.dailyRounds.byClass.map(c => [
          c.className,
          fmtNum(c.visits),
          c.totalScore !== null ? fmtNum(c.totalScore) : '—',
          c.avgScore !== null ? `${c.avgScore} / 5` : '—',
          fmtPct(c.avgPct),
          c.highestScore !== null ? `${c.highestScore} / ${c.lowestScore}` : '—',
          fmtNum(c.actionablesCount),
          c.subjects || '—',
        ]),
        foot: [
          [
            'TOTAL / AVG',
            fmtNum(eng.dailyRounds.count),
            eng.dailyRounds.totalScore !== null ? fmtNum(eng.dailyRounds.totalScore) : '—',
            eng.dailyRounds.avgScore !== null ? `${eng.dailyRounds.avgScore} / 5` : '—',
            fmtPct(eng.dailyRounds.avgPct),
            '—',
            fmtNum(eng.dailyRounds.byClass.reduce((s, c) => s + (c.actionablesCount || 0), 0)),
            '',
          ],
        ],
        showFoot: 'lastPage',
        columnStyles: {
          0: { fontStyle: 'bold' },
          1: { halign: 'right' },
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right' },
          6: { halign: 'right' },
        },
      });
      y = doc.lastAutoTable.finalY + 6;
    }

    if (eng.ptm.list.length > 0) {
      y = drawMiniTitle(doc, y, `Parent-Teacher Meetings (${eng.ptm.count})`, 'Attendance summary');
      autoTable(doc, {
        ...baseTableStyle(),
        startY: y,
        head: [['Date', 'Title', 'Scope', 'Venue', 'Invited', 'Present', 'Attendance %']],
        body: eng.ptm.list.map(p => [
          fmtDate(p.startsAt),
          p.title,
          p.className,
          p.location || '—',
          fmtNum(p.invited),
          fmtNum(p.present),
          fmtPct(p.attendancePct),
        ]),
        columnStyles: {
          0: { cellWidth: 22 },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right', fontStyle: 'bold' },
        },
      });
      y = doc.lastAutoTable.finalY + 6;
    }
  }

  // ── 08. STUDENT-SPECIFIC PERFORMANCE DIRECTORY ─────────────────────────────
  if (sections.students !== false) {
    startSection(true);
    y = drawSectionBanner(
      doc,
      y,
      '08',
      'Student Academic, Checking, Attendance & Fee Directory',
      `${acad.studentsList.length} students · Ranked within class`
    );

    autoTable(doc, {
      ...baseTableStyle(),
      startY: y,
      head: [
        [
          'Rank',
          'ID',
          'Student Name',
          'Father Name',
          'Class',
          'Tests',
          'Obt./Total',
          'Avg %',
          'Grd',
          'Chk Iss.',
          'Att %',
          'Leaves',
          'Pending Fee',
        ],
      ],
      body: acad.studentsList.length
        ? acad.studentsList.map(s => [
            s.classRank ? `#${s.classRank}` : '—',
            s.studentid,
            s.name,
            s.fathername,
            s.className,
            `${s.testsEntered}/${s.classTestsConducted}`,
            s.maxTotal > 0 ? `${fmtNum(s.obtainedTotal)}/${fmtNum(s.maxTotal)}` : '—',
            fmtPct(s.avgPct),
            s.grade,
            s.checkingChecked > 0 ? fmtNum(s.checkingIssuesCount || 0) : '—',
            fmtPct(s.attendancePct),
            fmtNum(s.leaveDays),
            s.pendingFee > 0 ? fmtPKR(s.pendingFee) : 'Clear',
          ])
        : [
            [
              'No students match the selected filters',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
              '',
            ],
          ],
      styles: {
        ...baseTableStyle().styles,
        fontSize: 6.5,
        cellPadding: { top: 1.25, bottom: 1.25, left: 1.6, right: 1.6 },
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10, fontStyle: 'bold' },
        1: { cellWidth: 20 },
        5: { halign: 'center', cellWidth: 20 },
        6: { halign: 'right', cellWidth: 22 },
        7: { halign: 'right', fontStyle: 'bold', cellWidth: 14 },
        8: { halign: 'center', fontStyle: 'bold', cellWidth: 12 },
        9: { halign: 'center', cellWidth: 17 },
        10: { halign: 'right', cellWidth: 14 },
        11: { halign: 'right', cellWidth: 12 },
        12: { halign: 'right', cellWidth: 22 },
      },
      didParseCell: data => {
        if (data.section !== 'body' || !acad.studentsList[data.row.index]) return;
        const row = acad.studentsList[data.row.index];
        if (data.column.index === 8 && GRADE_STYLE[row.grade]) {
          data.cell.styles.fillColor = GRADE_STYLE[row.grade].fill;
          data.cell.styles.textColor = GRADE_STYLE[row.grade].text;
        }
        if (data.column.index === 10) {
          const tone = pctTone(row.attendancePct, 90, 75);
          if (tone) {
            data.cell.styles.fillColor = tone.fill;
            data.cell.styles.textColor = tone.text;
          }
        }
        if (data.column.index === 12) {
          if (row.pendingFee > 0) {
            data.cell.styles.textColor = ROSE_DARK;
            data.cell.styles.fontStyle = 'bold';
          } else {
            data.cell.styles.textColor = EMERALD_DARK;
          }
        }
      },
    });
  }

  stampHeadersAndFooters(doc, { logo, report });
  return doc;
}

export async function exportSuperAdminReportPDF(report, options = {}) {
  const logo = await loadSchoolLogo();
  const doc = buildSuperAdminReportPDFDoc(report, { ...options, logo });
  const slug =
    report.meta.selectedClassId === 'all'
      ? 'all-classes'
      : String(report.meta.selectedClassName || 'class')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
  doc.save(
    `Executive_School_Report_${slug}_${report.meta.startDate}_to_${report.meta.endDate}.pdf`
  );
}
