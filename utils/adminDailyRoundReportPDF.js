import {
  DAILY_ROUND_CATEGORIES,
  DAILY_ROUND_FORM_ROWS,
  DAILY_ROUND_MONTHLY_MARKS,
  DAILY_ROUND_TOTAL_MARKS,
} from './adminDailyRoundReport.mjs';

export async function loadCrestLogo() {
  try {
    const response = await fetch('/lg.png');
    if (!response.ok) throw new Error('Crest logo unavailable');
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (error) {
    console.warn('Crest logo unavailable:', error);
    return null;
  }
}

function drawCheckmark(doc, cx, cy) {
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);
  doc.line(cx - 1.9, cy + 0.1, cx - 0.5, cy + 1.6);
  doc.line(cx - 0.5, cy + 1.6, cx + 2.2, cy - 1.6);
  doc.setLineWidth(0.25);
}

function drawVerticalCategoryLabel(doc, lines, x, y, w, h) {
  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);

  // Rotate -90 deg (reads top-to-bottom, top of letters facing right).
  // Without align:'center', jsPDF draws downward from (lx, startY) along +Y by textW,
  // with glyph cap-height extending roughly +2.4mm to the right of lx.
  const lineGap = 4.2;
  const totalBlockW = (lines.length - 1) * lineGap;
  const centerX = x + w / 2 - 1.1;
  const firstLineX = centerX + totalBlockW / 2;

  lines.forEach((line, index) => {
    const textW = doc.getTextWidth(line);
    const startY = y + (h - textW) / 2;
    const lx = firstLineX - index * lineGap;
    doc.text(line, lx, startY, { angle: -90 });
  });
}

function drawMetaField(doc, label, value, x, y, lineEndX) {
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);
  doc.text(label, x, y);
  const labelW = doc.getTextWidth(label);
  const lineStartX = x + labelW + 1.2;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.line(lineStartX, y + 0.8, lineEndX, y + 0.8);

  const val = String(value ?? '').trim();
  if (val) {
    doc.setFont('times', 'bold');
    let fs = 9;
    doc.setFontSize(fs);
    const maxW = Math.max(8, lineEndX - lineStartX - 2);
    while (fs > 6.5 && doc.getTextWidth(val) > maxW) {
      fs -= 0.5;
      doc.setFontSize(fs);
    }
    doc.text(val, (lineStartX + lineEndX) / 2, y - 0.3, { align: 'center' });
  }
}

export function renderAdminDailyRoundPage(doc, sheet, { logo, pageNumber }) {
  const PAGE_W = 210;
  const MARGIN = 14;
  const TABLE_W = PAGE_W - MARGIN * 2; // 182mm

  const COL_CAT = 20;
  const COL_OBJ = 74;
  const COL_MARKS = 12;
  const COL_OM = 19; // x4 = 76mm -> 20+74+12+76 = 182mm

  const X_CAT = MARGIN;
  const X_OBJ = X_CAT + COL_CAT;
  const X_MARKS = X_OBJ + COL_OBJ;
  const X_OM = [
    X_MARKS + COL_MARKS,
    X_MARKS + COL_MARKS + COL_OM,
    X_MARKS + COL_MARKS + COL_OM * 2,
    X_MARKS + COL_MARKS + COL_OM * 3,
  ];
  const X_END = MARGIN + TABLE_W;

  // ── 1. Top Header (Crest + Title + HR Department / hr@das.edu.pk) ────────
  const blockX = 48;
  const logoSize = 11.5;
  if (logo) {
    doc.addImage(logo, 'PNG', blockX, 9.5, logoSize, logoSize);
  } else {
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.rect(blockX, 9.5, logoSize, logoSize);
    doc.setFont('times', 'bold');
    doc.setFontSize(5.5);
    doc.text('DAR-E-ARQAM', blockX + logoSize / 2, 16, { align: 'center' });
  }

  const titleX = blockX + logoSize + 3;
  const titleY = 17;
  doc.setFont('times', 'bold');
  doc.setFontSize(14.5);
  doc.setTextColor(0, 0, 0);
  doc.text('DAILY ROUND REPORT', titleX, titleY);
  const titleW = doc.getTextWidth('DAILY ROUND REPORT');
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  doc.line(titleX, titleY + 1.1, titleX + titleW, titleY + 1.1);

  doc.setFont('times', 'italic');
  doc.setFontSize(7.5);
  doc.text('HR Department', blockX, 23.8);

  doc.setFont('times', 'normal');
  doc.setFontSize(7.5);
  doc.text('hr@das.edu.pk', titleX + titleW, 21.4, { align: 'right' });

  // ── 2. Metadata Rows ─────────────────────────────────────────────────────
  drawMetaField(doc, 'Session:', sheet.session, 14, 31.5, 55);
  drawMetaField(doc, 'Month:', sheet.monthLabel, 58, 31.5, 100);
  drawMetaField(doc, 'Class:', sheet.classLabel, 104, 31.5, 148);
  drawMetaField(doc, 'Section:', sheet.section || '—', 152, 31.5, 196);

  doc.setFont('times', 'bolditalic');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);
  doc.text(`Total Marks: ${DAILY_ROUND_MONTHLY_MARKS}`, 14, 38.5);

  const obtainedDisplay =
    sheet.activeWeeksCount > 0 && sheet.activeWeeksCount < 4
      ? `${sheet.obtainedMarksTotal} / ${sheet.activeMarksPossible}`
      : String(sheet.obtainedMarksTotal ?? '');
  drawMetaField(doc, 'Obtained Marks:', obtainedDisplay, 152, 38.5, 196);

  // ── 3. Table Header Row ──────────────────────────────────────────────────
  let y = 41.5;
  const HDR_H = 6.8;
  doc.setFillColor(20, 20, 20);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.rect(X_CAT, y, TABLE_W, HDR_H, 'FD');

  const headers = [
    ['Category', X_CAT, COL_CAT],
    ['Objectives', X_OBJ, COL_OBJ],
    ['Marks', X_MARKS, COL_MARKS],
    ['O.M', X_OM[0], COL_OM],
    ['O.M', X_OM[1], COL_OM],
    ['O.M', X_OM[2], COL_OM],
    ['O.M', X_OM[3], COL_OM],
  ];
  doc.setFont('times', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.setDrawColor(255, 255, 255);
  headers.forEach(([label, hx, hw], idx) => {
    doc.text(label, hx + hw / 2, y + HDR_H / 2 + 1.1, { align: 'center' });
    if (idx > 0) doc.line(hx, y, hx, y + HDR_H);
  });
  // Outer border in black
  doc.setDrawColor(0, 0, 0);
  doc.rect(X_CAT, y, TABLE_W, HDR_H, 'S');
  y += HDR_H;

  // ── 4. 27 Objective Rows grouped by Category ─────────────────────────────
  const weeks = sheet.weeks || [null, null, null, null];
  doc.setTextColor(0, 0, 0);

  for (const cat of DAILY_ROUND_CATEGORIES) {
    const rows = DAILY_ROUND_FORM_ROWS.filter(r => r.category === cat.key);
    const catTop = y;

    for (const row of rows) {
      doc.setFont('times', 'normal');
      doc.setFontSize(8.8);
      const lines = doc.splitTextToSize(row.label, COL_OBJ - 3.2);
      const rowH = lines.length > 1 ? 8.8 : 6.2;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(0, 0, 0);
      doc.rect(X_OBJ, y, TABLE_W - COL_CAT, rowH, 'S');

      // Vertical dividers for Marks & 4 O.M columns
      doc.line(X_MARKS, y, X_MARKS, y + rowH);
      for (let w = 0; w < 4; w += 1) {
        doc.line(X_OM[w], y, X_OM[w], y + rowH);
      }

      // Objective text (left-aligned, vertically centered)
      doc.setFont('times', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(0, 0, 0);
      const textStartY = y + (rowH - (lines.length - 1) * 3.5) / 2 + 1.05;
      lines.forEach((line, idx) => {
        doc.text(line, X_OBJ + 1.6, textStartY + idx * 3.5);
      });

      // Max marks
      doc.text(String(row.maxMarks), X_MARKS + COL_MARKS / 2, y + rowH / 2 + 1.05, {
        align: 'center',
      });

      // O.M columns
      for (let w = 0; w < 4; w += 1) {
        const wk = weeks[w];
        if (wk) {
          const val = wk.marksByKey?.[row.key];
          if (val !== undefined && val !== null) {
            doc.text(String(val), X_OM[w] + COL_OM / 2, y + rowH / 2 + 1.05, {
              align: 'center',
            });
          }
        }
      }

      y += rowH;
    }

    // Draw merged Category cell border + vertical label
    const catH = y - catTop;
    doc.setDrawColor(0, 0, 0);
    doc.rect(X_CAT, catTop, COL_CAT, catH, 'S');
    drawVerticalCategoryLabel(doc, cat.lines, X_CAT, catTop, COL_CAT, catH);
  }

  // ── 5. Total Row ─────────────────────────────────────────────────────────
  const TOTAL_H = 6.5;
  doc.setFillColor(20, 20, 20);
  doc.setDrawColor(0, 0, 0);
  doc.rect(X_CAT, y, COL_CAT + COL_OBJ, TOTAL_H, 'FD');

  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Total', X_CAT + (COL_CAT + COL_OBJ) / 2, y + TOTAL_H / 2 + 1.15, { align: 'center' });

  // Marks = 55 and 4 O.M totals
  doc.setTextColor(0, 0, 0);
  doc.rect(X_MARKS, y, COL_MARKS, TOTAL_H, 'S');
  doc.text(String(DAILY_ROUND_TOTAL_MARKS), X_MARKS + COL_MARKS / 2, y + TOTAL_H / 2 + 1.15, {
    align: 'center',
  });

  for (let w = 0; w < 4; w += 1) {
    doc.rect(X_OM[w], y, COL_OM, TOTAL_H, 'S');
    const wk = weeks[w];
    if (wk) {
      doc.text(String(wk.weekTotal), X_OM[w] + COL_OM / 2, y + TOTAL_H / 2 + 1.15, {
        align: 'center',
      });
    }
  }
  y += TOTAL_H;

  // ── 6. Bottom 3 Visit Rows ───────────────────────────────────────────────
  const LABEL_W = COL_CAT + COL_OBJ + COL_MARKS; // 106mm
  const bottomRows = [
    {
      label: 'Visit Date',
      height: 7.2,
      renderCell: (wk, cx, cy, cw, ch) => {
        if (!wk?.visitDateDisplay) return;
        doc.setFont('times', 'normal');
        doc.setFontSize(8);
        doc.text(wk.visitDateDisplay, cx + cw / 2, cy + ch / 2 + 0.95, { align: 'center' });
      },
    },
    {
      label: 'In which subject (period) round was taken',
      height: 10.5,
      renderCell: (wk, cx, cy, cw, ch) => {
        if (!wk?.subject) return;
        doc.setFont('times', 'normal');
        let fs = 7.8;
        doc.setFontSize(fs);
        let lines = doc.splitTextToSize(wk.subject, cw - 2.4);
        if (lines.length > 2) {
          fs = 6.8;
          doc.setFontSize(fs);
          lines = doc.splitTextToSize(wk.subject, cw - 2.0);
        }
        const lineStep = fs * 0.42;
        const startY = cy + (ch - (lines.length - 1) * lineStep) / 2 + 0.9;
        lines.slice(0, 3).forEach((line, idx) => {
          doc.text(line, cx + cw / 2, startY + idx * lineStep, { align: 'center' });
        });
      },
    },
    {
      label: 'Model lecture given or not (if yes then tick )',
      height: 7.2,
      renderCell: (wk, cx, cy, cw, ch) => {
        if (wk?.modelLecture) {
          drawCheckmark(doc, cx + cw / 2, cy + ch / 2);
        }
      },
    },
  ];

  for (const bRow of bottomRows) {
    doc.setDrawColor(0, 0, 0);
    doc.rect(X_CAT, y, LABEL_W, bRow.height, 'S');
    doc.setFont('times', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(0, 0, 0);
    doc.text(bRow.label, X_CAT + 1.8, y + bRow.height / 2 + 1.05);

    for (let w = 0; w < 4; w += 1) {
      doc.rect(X_OM[w], y, COL_OM, bRow.height, 'S');
      if (weeks[w]) {
        bRow.renderCell(weeks[w], X_OM[w], y, COL_OM, bRow.height);
      }
    }
    y += bRow.height;
  }

  // ── 7. Signature & Page Number Footer ────────────────────────────────────
  const footerY = Math.max(y + 13, 268);
  drawMetaField(doc, 'Name:', sheet.observerName || '', MARGIN, footerY, 76);

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Signature:', 146, footerY);
  doc.line(162.5, footerY + 0.8, X_END, footerY + 0.8);

  doc.setFont('times', 'normal');
  doc.setFontSize(9);
  doc.text(String(pageNumber), X_END, 285, { align: 'right' });
}

export async function generateAdminDailyRoundPDF(
  sheets,
  { filename, logo: providedLogo, JsPDFCtor } = {}
) {
  if (!sheets?.length) throw new Error('No class sheets to export.');

  let JsPDF = JsPDFCtor;
  if (!JsPDF) {
    const mod = await import('jspdf');
    JsPDF = mod.jsPDF || mod.default;
  }

  const logo = providedLogo !== undefined ? providedLogo : await loadCrestLogo();
  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  sheets.forEach((sheet, index) => {
    if (index > 0) doc.addPage();
    renderAdminDailyRoundPage(doc, sheet, { logo, pageNumber: index + 1 });
  });

  if (filename) {
    doc.save(filename);
  }
  return doc;
}
