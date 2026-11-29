import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawSchoolHeader, loadSchoolLogo } from './pdfBranding';

/**
 * Dynamically-sized timetable PDF export with rich cell formatting.
 *
 * Strategy: for each report we try to fit all columns on one page at the
 * largest font size that keeps every row within the printable area and
 * keeps subject names on a single line.  If columns are too many even at
 * the minimum font size, we split across pages unless `report.singlePage`
 * is set (e.g. Free Teachers summary).
 */

const MAX_FONT = 18;
const MIN_FONT = 6;
const SINGLE_PAGE_MIN_FONT = 4.5;
const NO_WRAP_MIN_FONT = 8;
const FONT_STEP = 0.5;
const PAGE_FORMAT = 'a4';
const PAGE_ORIENT = 'landscape';

const PAGE_W = 297;
const PAGE_H = 210;
const HEADER_Y = 32;
const FOOTER_H = 18;
const MARGIN_X = 14;
const PRINTABLE_W = PAGE_W - MARGIN_X * 2;

const LABEL_COL_RATIO = 0.12;
const DARK_TEXT = [15, 23, 42]; // slate-900 for crisp contrast on pastel fills

// ── Color helpers ───────────────────────────────────────────────────

/**
 * Blend a hex or RGB color toward white so cell backgrounds stay light and
 * pastel on paper, keeping dark text easy to read.
 */
function lightenColor(color, tint = 0.38) {
  let r, g, b;
  if (Array.isArray(color) && color.length >= 3) {
    [r, g, b] = color;
  } else if (typeof color === 'string') {
    const hex = color.trim().replace('#', '');
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else if (hex.length === 6) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
  }
  if ([r, g, b].some(v => Number.isNaN(v) || v === undefined)) return color;
  return [
    Math.round(255 - (255 - r) * tint),
    Math.round(255 - (255 - g) * tint),
    Math.round(255 - (255 - b) * tint),
  ];
}

/**
 * Resolve the font size and wrapped lines for a single `part` inside `maxW`.
 * For bold subject lines that would wrap at `baseFontSize`, tries stepping down
 * slightly (to `>= 78%` of `baseFontSize`) so the subject stays on one line.
 */
function fitPartLines(doc, part, baseFontSize, maxW, isDataCell) {
  const fStyle =
    part.style === 'bold' ? 'bold' : part.style === 'italic' ? 'italic' : 'normal';
  doc.setFont('helvetica', fStyle);
  doc.setFontSize(baseFontSize);
  let lines = doc.splitTextToSize(part.text, maxW);
  let partFontSize = baseFontSize;

  if (isDataCell && part.style === 'bold' && lines.length > 1) {
    const floor = Math.max(MIN_FONT, baseFontSize * 0.78);
    for (let s = baseFontSize - 0.5; s >= floor; s -= 0.5) {
      doc.setFontSize(s);
      const candidate = doc.splitTextToSize(part.text, maxW);
      if (candidate.length === 1) {
        lines = candidate;
        partFontSize = s;
        break;
      }
    }
    // If it still wraps even at floor, use floor so it wraps more compactly
    if (lines.length > 1) {
      doc.setFontSize(floor);
      lines = doc.splitTextToSize(part.text, maxW);
      partFontSize = floor;
    }
  }

  return { lines, fStyle, partFontSize };
}

// ── Shared table configuration ──────────────────────────────────────

function tableConfig(doc, head, body, fontSize, onSubjectWrap) {
  const cellPadding = Math.max(1.5, fontSize * 0.25);
  const labelMinWidth = PRINTABLE_W * LABEL_COL_RATIO;
  const lineH = fontSize * 0.42;

  return {
    head: [head],
    body: body.map(row =>
      row.map(c => ({
        content: c.text,
        styles: c.color ? { fillColor: lightenColor(c.color) } : {},
      }))
    ),
    startY: HEADER_Y,
    margin: { top: HEADER_Y, left: MARGIN_X, right: MARGIN_X, bottom: FOOTER_H },
    tableWidth: PRINTABLE_W,
    styles: {
      fontSize,
      cellPadding,
      overflow: 'linebreak',
      valign: 'middle',
      textColor: DARK_TEXT,
      lineColor: [203, 213, 225],
      lineWidth: 0.4,
    },
    headStyles: {
      fillColor: [67, 44, 136],
      textColor: [255, 255, 255],
      fontSize: Math.min(fontSize, 14),
    },
    columnStyles: {
      0: { cellWidth: labelMinWidth, fontStyle: 'bold' },
    },

    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const orig = body[data.row.index]?.[data.column.index];
      if (orig?.isTimeHeader) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.textColor = [51, 65, 85];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.halign = 'center';
      } else if (orig?.parts?.length) {
        data.cell.styles.fontStyle = 'bold';
      }
    },

    willDrawCell: (data) => {
      if (data.section !== 'body') return;
      const orig = body[data.row.index]?.[data.column.index];
      if (orig?.parts?.length) data.cell.text = [];
    },

    didDrawCell: (data) => {
      if (data.section !== 'body') return;
      const orig = body[data.row.index]?.[data.column.index];
      if (!orig?.parts?.length) return;

      const c = data.cell;
      const leftPad = c.padding('left');
      const topPad = c.padding('top');
      const bottomPad = c.padding('bottom');
      const maxW = c.width - leftPad - c.padding('right');
      const halign = c.styles.halign || 'left';
      const isDataCell = data.column.index > 0 && !orig.isTimeHeader;

      const rendered = [];
      let totalH = 0;
      for (const part of orig.parts) {
        if (!part.text) {
          rendered.push({ lines: [], gap: true });
          totalH += lineH * 0.4;
          continue;
        }
        if (onSubjectWrap && isDataCell && part.style === 'bold') {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(fontSize);
          if (doc.splitTextToSize(part.text, maxW).length > 1) onSubjectWrap();
        }
        const { lines, fStyle, partFontSize } = fitPartLines(
          doc,
          part,
          fontSize,
          maxW,
          isDataCell
        );
        const pLineH = partFontSize * 0.42;
        rendered.push({ lines, fStyle, partFontSize, pLineH });
        totalH += lines.length * pLineH;
      }

      const availH = c.height - topPad - bottomPad;
      let y = c.y + topPad + Math.max(0, (availH - totalH) / 2);

      let textX;
      if (halign === 'center') textX = c.x + c.width / 2;
      else if (halign === 'right') textX = c.x + c.width - c.padding('right');
      else textX = c.x + leftPad;

      const tc = c.styles.textColor;
      const color = Array.isArray(tc) ? tc : DARK_TEXT;

      for (const { lines, fStyle, partFontSize, pLineH, gap } of rendered) {
        if (gap) {
          y += lineH * 0.4;
          continue;
        }
        doc.setFont('helvetica', fStyle);
        doc.setFontSize(partFontSize);
        doc.setTextColor(color[0], color[1], color[2]);
        for (const line of lines) {
          y += pLineH * 0.8;
          doc.text(line, textX, y, halign !== 'left' ? { align: halign } : undefined);
          y += pLineH * 0.2;
        }
      }
    },
  };
}

// ── Measurement & font search ───────────────────────────────────────

function measureTable(head, body, fontSize) {
  const probe = new jsPDF({ orientation: PAGE_ORIENT, format: PAGE_FORMAT });
  let wrappedSubjects = 0;
  autoTable(
    probe,
    tableConfig(probe, head, body, fontSize, () => {
      wrappedSubjects += 1;
    })
  );
  return {
    overflows: probe.internal.getNumberOfPages() > 1,
    wrappedSubjects,
  };
}

function findBestFontSize(head, body, minFont = MIN_FONT) {
  // First pass: prefer a readable font size where no subject name wraps
  for (let size = MAX_FONT; size >= Math.max(NO_WRAP_MIN_FONT, minFont); size -= FONT_STEP) {
    const { overflows, wrappedSubjects } = measureTable(head, body, size);
    if (!overflows && wrappedSubjects === 0) return size;
  }
  // Second pass: allow wrapping if subject names are too long to fit on 1 line
  for (let size = MAX_FONT; size >= minFont; size -= FONT_STEP) {
    if (!measureTable(head, body, size).overflows) return size;
  }
  return minFont;
}

// ── Column chunking ─────────────────────────────────────────────────

function planChunks(report) {
  const totalDataCols = report.head.length - 1;
  if (totalDataCols <= 0) return [{ start: 1, count: 0, fontSize: MAX_FONT }];

  if (report.singlePage) {
    const size = findBestFontSize(report.head, report.body, SINGLE_PAGE_MIN_FONT);
    return [{ start: 1, count: totalDataCols, fontSize: size }];
  }

  const fullSize = findBestFontSize(report.head, report.body);
  if (fullSize >= MIN_FONT && !measureTable(report.head, report.body, fullSize).overflows) {
    return [{ start: 1, count: totalDataCols, fontSize: fullSize }];
  }

  const chunks = [];
  let col = 1;
  while (col <= totalDataCols) {
    let bestCount = 1;
    let bestSize = MIN_FONT;
    for (let count = totalDataCols - col + 1; count >= 1; count--) {
      const chunkHead = [report.head[0], ...report.head.slice(col, col + count)];
      const chunkBody = report.body.map(row => [row[0], ...row.slice(col, col + count)]);
      const size = findBestFontSize(chunkHead, chunkBody);
      if (size >= MIN_FONT && !measureTable(chunkHead, chunkBody, size).overflows) {
        bestCount = count;
        bestSize = size;
        break;
      }
    }
    chunks.push({ start: col, count: bestCount, fontSize: bestSize });
    col += bestCount;
  }
  return chunks;
}

// ── Public API ──────────────────────────────────────────────────────

export async function downloadTimetablePDF(plan, reports, mode) {
  if (!reports.length) throw new Error('No assignments match the report selection.');
  const doc = new jsPDF({ orientation: PAGE_ORIENT, format: PAGE_FORMAT });
  const logo = await loadSchoolLogo();
  let first = true;

  for (const report of reports) {
    const chunks = planChunks(report);

    for (const { start, count, fontSize } of chunks) {
      if (!first) doc.addPage();
      first = false;

      const chunkHead = [report.head[0], ...report.head.slice(start, start + count)];
      const chunkBody = report.body.map(row => [row[0], ...row.slice(start, start + count)]);

      const cfg = tableConfig(doc, chunkHead, chunkBody, fontSize);
      cfg.didDrawPage = () => {
        drawSchoolHeader(doc, { logo, title: report.title, subtitle: plan.title });
        const pageNum = doc.internal.getCurrentPageInfo().pageNumber;
        doc.setFontSize(Math.min(8, fontSize));
        doc.setTextColor(100, 116, 139);
        doc.text('DAR-E-ARQAM School · Model Town, Lahore', MARGIN_X, PAGE_H - 5);
        doc.text(String(pageNum), PAGE_W - MARGIN_X, PAGE_H - 5, { align: 'right' });
      };

      autoTable(doc, cfg);
    }
  }

  doc.save('timetable-' + mode + '.pdf');
}
