import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawSchoolHeader, loadSchoolLogo } from './pdfBranding.js';
import { GRADE_SCALE, PASS_THRESHOLD, gradeFromPercent, mean, median } from './reportingEngine.js';

const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN_X = 14;
const PRINTABLE_W = PAGE_W - MARGIN_X * 2; // 269mm — aligns with drawSchoolHeader
const HEADER_BOTTOM_Y = 25;
const SUMMARY_BAR_Y = 25.5;
const SUMMARY_BAR_H = 9.5;
const TABLE_START_PAGE1_Y = 37.5;
const TABLE_TOP_CONT_Y = 26.5;
const FOOTER_MARGIN_BOTTOM = 14;

const BRAND = [40, 38, 80];
const BRAND_SUB = [55, 48, 108];
const BRAND_SOFT = [238, 242, 255];
const INK = [15, 23, 42];
const SLATE = [71, 85, 105];
const MUTED = [100, 116, 139];
const BORDER = [203, 213, 225];
const BORDER_LIGHT = [226, 232, 240];
const ZEBRA = [248, 250, 252];
const WHITE = [255, 255, 255];

const GRADE_STYLE = {
  'A+': { fill: [220, 252, 231], text: [22, 101, 52], bar: [22, 163, 74] },
  A: { fill: [219, 234, 254], text: [30, 64, 175], bar: [37, 99, 235] },
  B: { fill: [254, 249, 195], text: [133, 77, 14], bar: [217, 119, 6] },
  C: { fill: [255, 237, 213], text: [154, 52, 18], bar: [234, 88, 12] },
  D: { fill: [254, 226, 226], text: [153, 27, 27], bar: [220, 38, 38] },
  E: { fill: [243, 232, 255], text: [88, 28, 135], bar: [147, 51, 234] },
  F: { fill: [254, 205, 211], text: [159, 18, 57], bar: [225, 29, 72] },
};

const RANK_STYLE = {
  1: { fill: [254, 243, 199], text: [146, 64, 14] },
  2: { fill: [226, 232, 240], text: [30, 41, 59] },
  3: { fill: [255, 237, 213], text: [154, 52, 18] },
};

const cleanSubject = s =>
  String(s || '')
    .replace(/_/g, ' ')
    .trim();

function fmtNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).includes('T') ? value : `${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtPeriod(startDate, endDate) {
  if (!startDate && !endDate) return 'All Time';
  if (startDate === endDate) return fmtDate(startDate);
  return `${fmtDate(startDate)} – ${fmtDate(endDate)}`;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function computeColumns(subjectCount) {
  const n = Math.max(0, subjectCount);
  const posW = n >= 12 ? 9.5 : 11;
  const overallW = n >= 12 ? 21 : n >= 9 ? 23 : 25;
  const studentW = n === 0 ? PRINTABLE_W - posW - overallW : n >= 12 ? 36 : n >= 9 ? 41 : 47;
  const remaining = PRINTABLE_W - posW - studentW - overallW;
  const subW = n > 0 ? remaining / n : 0;
  return { posW, studentW, subW, overallW };
}

function fitSingleLine(doc, text, maxW, startSize, minSize = 4.5, style = 'normal') {
  doc.setFont('helvetica', style);
  let size = startSize;
  while (size > minSize) {
    doc.setFontSize(size);
    if (doc.getTextWidth(text) <= maxW) return size;
    size -= 0.4;
  }
  return minSize;
}

function findBestLayout(subjects, studentsResults) {
  const cols = computeColumns(subjects.length);
  const probe = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const subLabels = subjects.map(cleanSubject);

  // Sample worst-case subject cell strings from actual data
  let longestSubTop = '100%';
  let longestSubBot = '100/100 · A+';
  let longestOverallBot = '1000/1000 · A+';
  for (const st of studentsResults) {
    let totObt = 0;
    let totMax = 0;
    for (const m of st.marksData || []) {
      const obt = Number(m.obtained_marks ?? 0);
      const tot = Number(m.total_marks ?? 0);
      totObt += obt;
      totMax += tot;
      const pct = tot > 0 ? (obt / tot) * 100 : 0;
      const g = gradeFromPercent(pct);
      const top = `${pct.toFixed(0)}%`;
      const bot = `${fmtNum(obt)}/${fmtNum(tot)} · ${g}`;
      if (top.length > longestSubTop.length) longestSubTop = top;
      if (bot.length > longestSubBot.length) longestSubBot = bot;
    }
    const ovBot = `${fmtNum(totObt)}/${fmtNum(totMax)} · ${st.overallGrade || 'F'}`;
    if (ovBot.length > longestOverallBot.length) longestOverallBot = ovBot;
  }

  let bodyFont = 9.5;
  if (subjects.length > 0) {
    const padX = cols.subW < 20 ? 1.0 : 1.6;
    const usableSubW = Math.max(8, cols.subW - padX * 2);
    for (let s = 9.5; s >= 5.5; s -= 0.5) {
      probe.setFont('helvetica', 'bold');
      probe.setFontSize(s);
      const topW = probe.getTextWidth(longestSubTop);

      probe.setFont('helvetica', 'normal');
      probe.setFontSize(Math.max(4.8, s * 0.78));
      const botW = probe.getTextWidth(longestSubBot);

      if (topW <= usableSubW && botW <= usableSubW) {
        bodyFont = s;
        break;
      }
      bodyFont = s;
    }
  }

  // Pick header font so words in subject titles don't split mid-word
  let headFont = Math.min(bodyFont, 8.5);
  if (subjects.length > 0) {
    const padX = cols.subW < 20 ? 1.0 : 1.6;
    const usableSubW = Math.max(8, cols.subW - padX * 2);
    const words = subLabels.flatMap(lbl => lbl.split(/\s+/).filter(Boolean));
    for (let hs = headFont; hs >= 5.0; hs -= 0.5) {
      probe.setFont('helvetica', 'bold');
      probe.setFontSize(hs);
      const allFit = words.every(w => probe.getTextWidth(w) <= usableSubW);
      if (allFit) {
        headFont = hs;
        break;
      }
      headFont = hs;
    }
  }

  return { cols, bodyFont, headFont };
}

function drawPageFooter(doc, { className, periodText, generatedText, page, totalPages }) {
  const yLine = PAGE_H - 10.5;
  const yText = PAGE_H - 6;
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.2);
  doc.line(MARGIN_X, yLine, PAGE_W - MARGIN_X, yLine);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(
    `DAR-E-ARQAM School · Model Town, Lahore   |   Generated ${generatedText}`,
    MARGIN_X,
    yText
  );
  doc.text(`${className} · ${periodText}`, PAGE_W / 2, yText, { align: 'center' });
  doc.text(`Page ${page} of ${totalPages}`, PAGE_W - MARGIN_X, yText, { align: 'right' });
}

function drawSnapshotStrip(doc, metrics) {
  const y = SUMMARY_BAR_Y;
  const h = SUMMARY_BAR_H;
  doc.setFillColor(...ZEBRA);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN_X, y, PRINTABLE_W, h, 1.5, 1.5, 'FD');

  // Left brand accent pill
  doc.setFillColor(...BRAND);
  doc.roundedRect(MARGIN_X + 0.3, y + 0.3, 1.4, h - 0.6, 0.7, 0.7, 'F');

  const items = [
    { label: 'STUDENTS ASSESSED', value: String(metrics.total) },
    { label: 'CLASS AVERAGE', value: `${metrics.avgPct.toFixed(1)}%` },
    {
      label: 'PASS RATE (>=33%)',
      value: `${metrics.passRate.toFixed(1)}% (${metrics.passCount}/${metrics.total})`,
    },
    { label: 'DISTINCTIONS (A+/A)', value: String(metrics.distinctions) },
    { label: 'HIGHEST SCORE', value: `${metrics.highest.toFixed(1)}%` },
  ];

  const colW = (PRINTABLE_W - 6) / items.length;
  items.forEach((item, idx) => {
    const x = MARGIN_X + 5 + idx * colW;
    if (idx > 0) {
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.2);
      doc.line(x - 2, y + 1.8, x - 2, y + h - 1.8);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(...MUTED);
    doc.text(item.label, x, y + 3.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...INK);
    doc.text(item.value, x, y + 7.7);
  });
}

function drawSummaryPage(
  doc,
  { logo, className, periodText, studentsResults, subjects, subjectAverages, metrics }
) {
  doc.addPage();
  drawSchoolHeader(doc, {
    logo,
    title: `CLASS RESULT SUMMARY — ${className.toUpperCase()}`,
    subtitle: `${periodText}  ·  ${studentsResults.length} Students`,
  });

  let y = 26;

  // ── Row 1: 6 KPI Cards (matching feeAnalyticsPDF.js) ─────────────────────
  const kpis = [
    { label: 'TOTAL STUDENTS', value: String(metrics.total), accent: BRAND },
    { label: 'CLASS AVERAGE', value: `${metrics.avgPct.toFixed(1)}%`, accent: [37, 99, 235] },
    { label: 'PASS RATE', value: `${metrics.passRate.toFixed(1)}%`, accent: [22, 163, 74] },
    { label: 'PASSED', value: String(metrics.passCount), accent: [16, 185, 129] },
    { label: 'FAILED (<33%)', value: String(metrics.failCount), accent: [225, 29, 72] },
    { label: 'DISTINCTIONS', value: String(metrics.distinctions), accent: [217, 119, 6] },
  ];
  const gap = 3.5;
  const cardW = (PRINTABLE_W - gap * (kpis.length - 1)) / kpis.length;
  const cardH = 19;

  kpis.forEach((k, i) => {
    const cx = MARGIN_X + i * (cardW + gap);
    doc.setFillColor(...ZEBRA);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, y, cardW, cardH, 2, 2, 'FD');

    doc.setFillColor(...k.accent);
    doc.roundedRect(cx + 3, y + 1.2, cardW - 6, 1.3, 0.65, 0.65, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(...MUTED);
    doc.text(k.label, cx + 3.5, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(...INK);
    doc.text(k.value, cx + 3.5, y + 14.5);
  });

  y += cardH + 5;

  // ── Row 2: Grade Distribution & Subject Averages ─────────────────────────
  const colGap = 5;
  const leftW = PRINTABLE_W * 0.44 - colGap / 2;
  const rightW = PRINTABLE_W - leftW - colGap;
  const rightX = MARGIN_X + leftW + colGap;
  const row2H = 66;

  // Left Card: Grade Distribution
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN_X, y, leftW, row2H, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND);
  doc.text('GRADE DISTRIBUTION', MARGIN_X + 4.5, y + 7);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(MARGIN_X + 4.5, y + 9.5, MARGIN_X + leftW - 4.5, y + 9.5);

  const gradeLabels = GRADE_SCALE.map(g => g.label);
  const gCounts = {};
  gradeLabels.forEach(g => {
    gCounts[g] = 0;
  });
  studentsResults.forEach(s => {
    if (gCounts[s.overallGrade] !== undefined) gCounts[s.overallGrade] += 1;
  });

  const barAreaW = leftW - 46;
  const barH = 5.4;
  let gy = y + 12.5;
  const gStep = (row2H - 15.5) / gradeLabels.length;

  gradeLabels.forEach(g => {
    const count = gCounts[g] || 0;
    const pct = metrics.total > 0 ? (count / metrics.total) * 100 : 0;
    const gs = GRADE_STYLE[g] || GRADE_STYLE.F;

    doc.setFillColor(...gs.fill);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(MARGIN_X + 4.5, gy, 10.5, barH, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...gs.text);
    doc.text(g, MARGIN_X + 4.5 + 5.25, gy + 3.8, { align: 'center' });

    const bx = MARGIN_X + 17.5;
    doc.setFillColor(...BORDER_LIGHT);
    doc.roundedRect(bx, gy + 0.6, barAreaW, barH - 1.2, 1, 1, 'F');
    if (pct > 0) {
      doc.setFillColor(...gs.bar);
      doc.roundedRect(bx, gy + 0.6, Math.max(1.5, (pct / 100) * barAreaW), barH - 1.2, 1, 1, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE);
    doc.text(`${count} (${pct.toFixed(0)}%)`, bx + barAreaW + 2.5, gy + 3.8);
    gy += gStep;
  });

  // Right Card: Subject-Wise Averages (1 or 2 sub-columns if many subjects)
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(rightX, y, rightW, row2H, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND);
  doc.text('SUBJECT-WISE AVERAGES', rightX + 4.5, y + 7);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(rightX + 4.5, y + 9.5, rightX + rightW - 4.5, y + 9.5);

  const sortedSubs = subjects
    .map(sub => ({
      name: cleanSubject(sub),
      avg: parseFloat(subjectAverages?.[sub] ?? 0) || 0,
    }))
    .sort((a, b) => b.avg - a.avg);

  const twoCols = sortedSubs.length > 8;
  const itemsPerCol = twoCols ? Math.ceil(sortedSubs.length / 2) : sortedSubs.length;
  const subColW = twoCols ? (rightW - 14) / 2 : rightW - 9;
  const sStep = Math.min(7.2, (row2H - 15) / Math.max(1, itemsPerCol));
  const sBarH = Math.min(4.6, sStep - 1.8);

  sortedSubs.forEach((sub, idx) => {
    const colIdx = twoCols && idx >= itemsPerCol ? 1 : 0;
    const rowIdx = twoCols ? idx % itemsPerCol : idx;
    const sx = rightX + 4.5 + colIdx * (subColW + 5);
    const sy = y + 12.5 + rowIdx * sStep;
    const g = gradeFromPercent(sub.avg);
    const gs = GRADE_STYLE[g] || GRADE_STYLE.F;

    const lblW = twoCols ? 30.5 : 38;
    const chipW = 15.5;
    const sBarW = Math.max(10, subColW - lblW - chipW - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(twoCols ? 6.0 : 6.8);
    doc.setTextColor(...INK);
    const maxLblChars = twoCols ? 19 : 24;
    const lbl = sub.name.length > maxLblChars ? `${sub.name.slice(0, maxLblChars - 1)}…` : sub.name;
    doc.text(lbl, sx, sy + sBarH * 0.72);

    const bStart = sx + lblW;
    doc.setFillColor(...BORDER_LIGHT);
    doc.roundedRect(bStart, sy, sBarW, sBarH, 1, 1, 'F');
    if (sub.avg > 0) {
      doc.setFillColor(...gs.bar);
      doc.roundedRect(bStart, sy, Math.max(1.5, (sub.avg / 100) * sBarW), sBarH, 1, 1, 'F');
    }

    const chipX = bStart + sBarW + 2;
    doc.setFillColor(...gs.fill);
    doc.roundedRect(chipX, sy - 0.3, chipW, sBarH + 0.6, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...gs.text);
    doc.text(`${sub.avg.toFixed(0)}% ${g}`, chipX + chipW / 2, sy + sBarH * 0.72, {
      align: 'center',
    });
  });

  y += row2H + 5;

  // ── Row 3: Top Performers & Standing Overview ─────────────────────────────
  const row3H = PAGE_H - 14 - y;

  // Left: Top 5 Performers
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN_X, y, leftW, row3H, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND);
  doc.text('TOP PERFORMERS', MARGIN_X + 4.5, y + 7);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(MARGIN_X + 4.5, y + 9.5, MARGIN_X + leftW - 4.5, y + 9.5);

  const top5 = [...studentsResults]
    .sort((a, b) => (a.position ?? 999) - (b.position ?? 999))
    .slice(0, 5);
  const topStep = (row3H - 14) / Math.max(1, top5.length);

  top5.forEach((st, idx) => {
    const ty = y + 12 + idx * topStep;
    const th = Math.min(9.5, topStep - 1.5);
    const pos = st.position ?? idx + 1;
    const rs = RANK_STYLE[pos] || { fill: ZEBRA, text: SLATE };
    const gs = GRADE_STYLE[st.overallGrade] || GRADE_STYLE.F;

    doc.setFillColor(...(idx % 2 === 0 ? ZEBRA : WHITE));
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(MARGIN_X + 4.5, ty, leftW - 9, th, 1.2, 1.2, 'FD');

    // Rank badge
    doc.setFillColor(...rs.fill);
    doc.roundedRect(MARGIN_X + 6, ty + 1.2, 8, th - 2.4, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...rs.text);
    doc.text(`#${pos}`, MARGIN_X + 10, ty + th / 2 + 1.2, { align: 'center' });

    // Name & ID
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    const nm = st.studentName.length > 26 ? `${st.studentName.slice(0, 25)}…` : st.studentName;
    doc.text(nm, MARGIN_X + 16.5, ty + th / 2 + 1.2);

    // Score pill
    const pillW = 24;
    const px = MARGIN_X + leftW - 4.5 - pillW - 1.5;
    doc.setFillColor(...gs.fill);
    doc.roundedRect(px, ty + 1.2, pillW, th - 2.4, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...gs.text);
    doc.text(
      `${Number(st.overallPercent || 0).toFixed(1)}% · ${st.overallGrade}`,
      px + pillW / 2,
      ty + th / 2 + 1.2,
      {
        align: 'center',
      }
    );
  });

  // Right: Pass / Fail & Standing Summary
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.roundedRect(rightX, y, rightW, row3H, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND);
  doc.text('PASS / FAIL & CLASS STANDING', rightX + 4.5, y + 7);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(rightX + 4.5, y + 9.5, rightX + rightW - 4.5, y + 9.5);

  // Horizontal stacked pass/fail bar
  const sbX = rightX + 5;
  const sbY = y + 13.5;
  const sbW = rightW - 10;
  const sbH = 7;
  const passRatio = metrics.total > 0 ? metrics.passCount / metrics.total : 0;

  doc.setFillColor(254, 205, 211);
  doc.roundedRect(sbX, sbY, sbW, sbH, 1.5, 1.5, 'F');
  if (passRatio > 0) {
    doc.setFillColor(22, 163, 74);
    doc.roundedRect(sbX, sbY, Math.max(2, sbW * passRatio), sbH, 1.5, 1.5, 'F');
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  if (passRatio >= 0.18) {
    doc.setTextColor(...WHITE);
    doc.text(`PASS ${metrics.passRate.toFixed(1)}% (${metrics.passCount})`, sbX + 3, sbY + 4.7);
  }
  if (1 - passRatio >= 0.18) {
    doc.setTextColor(159, 18, 57);
    doc.text(
      `FAIL ${(100 - metrics.passRate).toFixed(1)}% (${metrics.failCount})`,
      sbX + sbW - 3,
      sbY + 4.7,
      {
        align: 'right',
      }
    );
  }

  // Standing table metrics
  const statRows = [
    ['Total Students Assessed', String(metrics.total)],
    [`Passed (>= ${PASS_THRESHOLD}%)`, `${metrics.passCount} (${metrics.passRate.toFixed(1)}%)`],
    [
      `Failed (< ${PASS_THRESHOLD}%)`,
      `${metrics.failCount} (${(100 - metrics.passRate).toFixed(1)}%)`,
    ],
    [
      'Distinctions (A+ / A)',
      `${metrics.distinctions} (${metrics.total ? ((metrics.distinctions / metrics.total) * 100).toFixed(1) : '0.0'}%)`,
    ],
    ['Class Mean / Median', `${metrics.avgPct.toFixed(1)}%  /  ${metrics.medianPct.toFixed(1)}%`],
    [
      'Highest / Lowest Overall',
      `${metrics.highest.toFixed(1)}%  /  ${metrics.lowest.toFixed(1)}%`,
    ],
  ];

  const stStartY = sbY + sbH + 4;
  const stStep = (y + row3H - 3 - stStartY) / statRows.length;
  statRows.forEach(([k, v], i) => {
    const sy = stStartY + i * stStep;
    const sh = stStep - 1.2;
    doc.setFillColor(...(i % 2 === 0 ? ZEBRA : WHITE));
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(sbX, sy, sbW, sh, 1, 1, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE);
    doc.text(k, sbX + 3, sy + sh / 2 + 1.1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    doc.text(v, sbX + sbW - 3, sy + sh / 2 + 1.1, { align: 'right' });
  });
}

/**
 * Generate a professional, readable, single-page-width Class Result Sheet PDF.
 * Every mark sheet keeps ALL subject columns on a single page width cleanly.
 */
export async function generateResultSheetPDF({
  studentsResults = [],
  subjects = [],
  subjectAverages = {},
  classes = [],
  selectedClass,
  className: explicitClassName,
  startDate,
  endDate,
  logo: providedLogo,
  skipSave = false,
}) {
  const className =
    explicitClassName || classes.find(c => String(c.id) === String(selectedClass))?.name || 'Class';

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const logo = providedLogo !== undefined ? providedLogo : await loadSchoolLogo();
  const periodText = fmtPeriod(startDate, endDate);
  const generatedText = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  // Normalize & precompute student totals
  const rowsData = studentsResults.map((student, idx) => {
    const mm = new Map((student.marksData || []).map(m => [m.subject, m]));
    let totObt = 0;
    let totMax = 0;
    for (const m of student.marksData || []) {
      totObt += Number(m.obtained_marks ?? 0);
      totMax += Number(m.total_marks ?? 0);
    }
    const overallPct =
      student.overallPercent !== undefined && student.overallPercent !== null
        ? Number(student.overallPercent)
        : totMax > 0
          ? (totObt / totMax) * 100
          : 0;
    const overallGrade = student.overallGrade || gradeFromPercent(overallPct);
    const position = student.position ?? idx + 1;
    return {
      ...student,
      mm,
      totObt,
      totMax,
      overallPct,
      overallGrade,
      position,
    };
  });

  // Class summary metrics
  const pctList = rowsData.map(r => r.overallPct);
  const total = rowsData.length;
  const passCount = rowsData.filter(
    r => r.overallPct >= PASS_THRESHOLD && r.overallGrade !== 'F'
  ).length;
  const failCount = total - passCount;
  const distinctions = rowsData.filter(
    r => r.overallGrade === 'A+' || r.overallGrade === 'A'
  ).length;
  const metrics = {
    total,
    passCount,
    failCount,
    distinctions,
    passRate: total > 0 ? (passCount / total) * 100 : 0,
    avgPct: mean(pctList) ?? 0,
    medianPct: median(pctList) ?? 0,
    highest: pctList.length ? Math.max(...pctList) : 0,
    lowest: pctList.length ? Math.min(...pctList) : 0,
  };

  const { cols, bodyFont, headFont } = findBestLayout(subjects, rowsData);
  const hPad = cols.subW < 20 ? 1.0 : 1.6;
  const vPad = clamp(bodyFont * 0.175, 1.15, 1.65);
  const headLabels = subjects.map(cleanSubject);

  // Build metadata for rich didDrawCell rendering (same pattern as timetablePDF.js)
  const cellMeta = rowsData.map((st, rowIdx) => {
    const rowCells = [];

    // 0: Pos
    const rs = RANK_STYLE[st.position];
    rowCells.push({
      type: 'pos',
      text: String(st.position),
      fill: rs ? rs.fill : rowIdx % 2 === 0 ? WHITE : ZEBRA,
      color: rs ? rs.text : SLATE,
    });

    // 1: Student (Name + ID)
    rowCells.push({
      type: 'student',
      name: st.studentName || '—',
      sub: [st.dasNumber ? `ID: ${st.dasNumber}` : '', st.fatherName ? `S/O ${st.fatherName}` : '']
        .filter(Boolean)
        .join(' · '),
      fill: rowIdx % 2 === 0 ? WHITE : ZEBRA,
    });

    // 2..N+1: Subjects
    subjects.forEach(sub => {
      const m = st.mm.get(sub);
      if (!m || !(Number(m.total_marks) > 0)) {
        rowCells.push({
          type: 'empty',
          fill: rowIdx % 2 === 0 ? WHITE : ZEBRA,
        });
        return;
      }
      const obt = Number(m.obtained_marks ?? 0);
      const tot = Number(m.total_marks ?? 0);
      const pct = (obt / tot) * 100;
      const g = gradeFromPercent(pct);
      const gs = GRADE_STYLE[g] || GRADE_STYLE.F;
      rowCells.push({
        type: 'subject',
        top: `${pct.toFixed(0)}%`,
        bot: `${fmtNum(obt)}/${fmtNum(tot)} · ${g}`,
        fill: gs.fill,
        color: gs.text,
      });
    });

    // Last: Overall
    const ovGs = GRADE_STYLE[st.overallGrade] || GRADE_STYLE.F;
    rowCells.push({
      type: 'overall',
      top: `${st.overallPct.toFixed(1)}%`,
      bot: `${fmtNum(st.totObt)}/${fmtNum(st.totMax)} · ${st.overallGrade}`,
      fill: ovGs.fill,
      color: ovGs.text,
    });

    return rowCells;
  });

  // Footer (Class Average row) metadata
  const footMeta = [
    { type: 'footLabel', text: 'CLASS AVERAGE', fill: BRAND_SOFT, color: BRAND },
    { type: 'footBlank', fill: BRAND_SOFT },
    ...subjects.map(sub => {
      const avg = parseFloat(subjectAverages?.[sub] ?? 0);
      const hasAvg = Number.isFinite(avg) && subjects.length > 0;
      const g = hasAvg ? gradeFromPercent(avg) : '—';
      const gs = GRADE_STYLE[g];
      return {
        type: 'subject',
        top: hasAvg ? `${avg.toFixed(1)}%` : '—',
        bot: hasAvg ? `Grd ${g}` : '',
        fill: BRAND_SOFT,
        color: gs ? gs.text : BRAND,
      };
    }),
    (() => {
      const g = gradeFromPercent(metrics.avgPct);
      const gs = GRADE_STYLE[g] || GRADE_STYLE.F;
      return {
        type: 'overall',
        top: `${metrics.avgPct.toFixed(1)}%`,
        bot: `Class · ${g}`,
        fill: gs.fill,
        color: gs.text,
      };
    })(),
  ];

  const headRow = [
    { content: 'Pos', styles: { halign: 'center' } },
    { content: 'Student', styles: { halign: 'left' } },
    ...headLabels.map(lbl => ({ content: lbl, styles: { halign: 'center' } })),
    { content: 'Overall', styles: { halign: 'center', fillColor: BRAND_SUB } },
  ];

  // Placeholder 2-line strings give autoTable accurate row height
  const bodyRows = cellMeta.map(row =>
    row.map(c => ({
      content: c.type === 'pos' ? c.text : c.type === 'empty' ? '—' : ' \n ',
      styles: { fillColor: c.fill },
    }))
  );

  const footRow = [
    [
      {
        content: 'CLASS\nAVERAGE',
        colSpan: 2,
        styles: { halign: 'left', fillColor: BRAND_SOFT, textColor: BRAND },
      },
      ...footMeta.slice(2).map(c => ({
        content: ' \n ',
        styles: { fillColor: c.fill },
      })),
    ],
  ];

  const columnStyles = {
    0: { cellWidth: cols.posW, halign: 'center', fontStyle: 'bold' },
    1: { cellWidth: cols.studentW, halign: 'left' },
  };
  subjects.forEach((_, idx) => {
    columnStyles[2 + idx] = { cellWidth: cols.subW, halign: 'center' };
  });
  columnStyles[2 + subjects.length] = { cellWidth: cols.overallW, halign: 'center' };

  drawSnapshotStrip(doc, metrics);

  autoTable(doc, {
    head: [headRow],
    body: bodyRows.length
      ? bodyRows
      : [[{ content: 'No student records available.', colSpan: subjects.length + 3 }]],
    foot: rowsData.length ? footRow : undefined,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    startY: TABLE_START_PAGE1_Y,
    margin: {
      top: TABLE_TOP_CONT_Y,
      left: MARGIN_X,
      right: MARGIN_X,
      bottom: FOOTER_MARGIN_BOTTOM,
    },
    tableWidth: PRINTABLE_W,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: bodyFont,
      cellPadding: { top: vPad, bottom: vPad, left: hPad, right: hPad },
      overflow: 'linebreak',
      valign: 'middle',
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: BRAND,
      textColor: WHITE,
      fontStyle: 'bold',
      fontSize: headFont,
      valign: 'middle',
      cellPadding: { top: 2.2, bottom: 2.2, left: hPad, right: hPad },
      lineColor: [65, 62, 115],
      lineWidth: 0.25,
    },
    footStyles: {
      fillColor: BRAND_SOFT,
      textColor: BRAND,
      fontStyle: 'bold',
      fontSize: bodyFont,
      cellPadding: { top: vPad, bottom: vPad, left: hPad, right: hPad },
      lineColor: BORDER,
      lineWidth: 0.3,
    },
    columnStyles,

    willDrawCell: data => {
      if (data.section === 'body' && rowsData.length) {
        const meta = cellMeta[data.row.index]?.[data.column.index];
        if (
          meta &&
          (meta.type === 'student' || meta.type === 'subject' || meta.type === 'overall')
        ) {
          data.cell.text = [];
        }
        if (meta && meta.type === 'pos') {
          data.cell.styles.textColor = meta.color;
        }
      }
      if (data.section === 'foot' && data.column.index >= 2) {
        data.cell.text = [];
      }
    },

    didDrawCell: data => {
      if (data.section === 'body' && rowsData.length) {
        const meta = cellMeta[data.row.index]?.[data.column.index];
        if (!meta) return;
        const c = data.cell;
        const maxW = c.width - hPad * 2;
        const centerX = c.x + c.width / 2;

        if (meta.type === 'student') {
          const nameFs = fitSingleLine(doc, meta.name, maxW, bodyFont, 5.2, 'bold');
          const subFs = Math.max(4.6, bodyFont * 0.74);
          const line1H = nameFs * 0.38;
          const line2H = meta.sub ? subFs * 0.38 : 0;
          const gapH = meta.sub ? 1.1 : 0;
          const totalH = line1H + gapH + line2H;
          let cy = c.y + (c.height - totalH) / 2 + line1H * 0.85;

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(nameFs);
          doc.setTextColor(...INK);
          doc.text(meta.name, c.x + hPad, cy);

          if (meta.sub) {
            cy += gapH + line2H * 0.85;
            const fittedSubFs = fitSingleLine(doc, meta.sub, maxW, subFs, 4.4, 'normal');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(fittedSubFs);
            doc.setTextColor(...MUTED);
            let subTxt = meta.sub;
            if (doc.getTextWidth(subTxt) > maxW) {
              while (subTxt.length > 4 && doc.getTextWidth(`${subTxt}…`) > maxW) {
                subTxt = subTxt.slice(0, -1);
              }
              subTxt = `${subTxt}…`;
            }
            doc.text(subTxt, c.x + hPad, cy);
          }
          return;
        }

        if (meta.type === 'subject' || meta.type === 'overall') {
          const topFs = fitSingleLine(
            doc,
            meta.top,
            maxW,
            meta.type === 'overall' ? bodyFont * 1.02 : bodyFont,
            4.8,
            'bold'
          );
          const botFs = fitSingleLine(
            doc,
            meta.bot,
            maxW,
            Math.max(4.6, bodyFont * 0.74),
            4.2,
            'normal'
          );
          const l1H = topFs * 0.38;
          const l2H = meta.bot ? botFs * 0.38 : 0;
          const gapH = meta.bot ? 1.0 : 0;
          const totalH = l1H + gapH + l2H;
          let cy = c.y + (c.height - totalH) / 2 + l1H * 0.88;

          doc.setFont('helvetica', 'bold');
          doc.setFontSize(topFs);
          doc.setTextColor(...(meta.type === 'overall' ? meta.color : INK));
          doc.text(meta.top, centerX, cy, { align: 'center' });

          if (meta.bot) {
            cy += gapH + l2H * 0.88;
            doc.setFont('helvetica', meta.type === 'overall' ? 'bold' : 'normal');
            doc.setFontSize(botFs);
            doc.setTextColor(...meta.color);
            doc.text(meta.bot, centerX, cy, { align: 'center' });
          }

          // Subtle stronger left divider for Overall column
          if (meta.type === 'overall') {
            doc.setDrawColor(...BRAND);
            doc.setLineWidth(0.35);
            doc.line(c.x, c.y, c.x, c.y + c.height);
          }
        }
      }

      if (data.section === 'foot' && data.column.index >= 2) {
        const meta = footMeta[data.column.index];
        if (!meta) return;
        const c = data.cell;
        const maxW = c.width - hPad * 2;
        const centerX = c.x + c.width / 2;

        const topFs = fitSingleLine(doc, meta.top, maxW, bodyFont * 0.95, 4.8, 'bold');
        const botFs = meta.bot
          ? fitSingleLine(doc, meta.bot, maxW, Math.max(4.5, bodyFont * 0.72), 4.2, 'bold')
          : 0;
        const l1H = topFs * 0.38;
        const l2H = meta.bot ? botFs * 0.38 : 0;
        const gapH = meta.bot ? 0.9 : 0;
        const totalH = l1H + gapH + l2H;
        let cy = c.y + (c.height - totalH) / 2 + l1H * 0.88;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(topFs);
        doc.setTextColor(...meta.color);
        doc.text(meta.top, centerX, cy, { align: 'center' });

        if (meta.bot) {
          cy += gapH + l2H * 0.88;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(botFs);
          doc.setTextColor(...meta.color);
          doc.text(meta.bot, centerX, cy, { align: 'center' });
        }

        if (data.column.index === 2 + subjects.length) {
          doc.setDrawColor(...BRAND);
          doc.setLineWidth(0.35);
          doc.line(c.x, c.y, c.x, c.y + c.height);
        }
      }
    },

    didDrawPage: data => {
      const pg = doc.internal.getCurrentPageInfo().pageNumber;
      drawSchoolHeader(doc, {
        logo,
        title:
          pg === 1
            ? `CLASS RESULT SHEET — ${className.toUpperCase()}`
            : `CLASS RESULT SHEET — ${className.toUpperCase()} (CONT.)`,
        subtitle: `${periodText}  ·  ${studentsResults.length} Students  ·  ${subjects.length} Subjects`,
      });
    },
  });

  if (rowsData.length > 0) {
    drawSummaryPage(doc, {
      logo,
      className,
      periodText,
      studentsResults: rowsData,
      subjects,
      subjectAverages,
      metrics,
    });
  }

  // Stamp consistent footers across all pages
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    drawPageFooter(doc, {
      className,
      periodText,
      generatedText,
      page: p,
      totalPages,
    });
  }

  if (!skipSave) {
    doc.save(`Result_${className}_${startDate || 'all'}_${endDate || 'all'}.pdf`);
  }
  return doc;
}
