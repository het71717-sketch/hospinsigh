'use client';

/**
 * Client-side PDF generation using jsPDF + autoTable.
 * All imports are dynamic so the main bundle stays small.
 */

export interface TabularReportData {
  title: string;
  dateFrom: string;
  dateTo: string;
  deptLabel: string;
  summary: { label: string; value: string }[];
  headers: string[];
  rows: (string | number | null)[][];
  columnWidths?: { [key: string]: number };
  hospitalName?: string;
  footerText?: string;
}

export interface ResponseDetailData {
  response: {
    id: string;
    response_number: string;
    patient_id: string;
    patient_name: string;
    department_name_raw: string | null;
    doctor_name_raw: string | null;
    visit_category: string;
    visit_from_date: string | null;
    visit_date: string | null;
    visit_number?: string | null;
    patient_age?: number | null;
    ward_type?: string | null;
    room_number?: string | null;
    taken_by_name: string | null;
    submitted_at: string;
    overall_rating: number | null;
    recommendation_score: number | null;
    language: string;
    status: string;
    has_voice_note: boolean;
  };
  answers: {
    id: string;
    question_id?: string | null;
    question_snapshot: { text_en: string; type: string; order_index: number };
    answer_value: string | null;
    rating_value: number | null;
    is_na: boolean;
  }[];
  attachments?: {
    question_id: string | null;
    file_name: string;
    file_type: string;
  }[];
  comments?: {
    comment_type: string;
    text_content: string | null;
    author_name: string;
    created_at: string;
  }[];
  statusHistory?: {
    old_status: string | null;
    new_status: string;
    changed_by_name: string | null;
    changed_at: string;
  }[];
  hospitalName?: string;
  footerText?: string;
}

type AutoTableFn = typeof import('jspdf-autotable').default;
type JsPdf = import('jspdf').jsPDF;

interface PdfContext {
  doc: JsPdf;
  autoTable: AutoTableFn;
  title: string;
  hospitalName: string;
  footerText: string;
}

let logoDataUrl: string | null | undefined;

async function loadLogo(): Promise<string | null> {
  if (logoDataUrl !== undefined) return logoDataUrl;
  try {
    const res = await fetch('/branding/Avron_Insights_Healthcare_Tech_Logo.png');
    if (!res.ok) throw new Error('logo fetch failed');
    const blob = await res.blob();
    logoDataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    return logoDataUrl;
  } catch {
    logoDataUrl = null;
    return null;
  }
}

// Regional scripts cannot be embedded in the standard PDF font, so they are replaced with a note.
function safeText(s: unknown): string {
  if (s == null) return '';
  const str = String(s);
  if (/[\u0900-\u0DFF]/.test(str)) return '[regional-language text - view in dashboard]';
  return str
    .replace(/→/g, '->')
    .replace(/[—–]/g, '-')
    .replace(/[^\x00-\xff]/g, '?');
}

function istNow(): string {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return fmt.format(new Date()).replace(',', '');
}

const NAVY = '#0B2345';
const CYAN = '#00AEEF';
const ALT_ROW = '#F5F7FA';
const MARGIN = 12;
const HEADER_H = 20;
const TOP = 30;
const BOTTOM_RESERVE = 22;

async function loadPdfLibs(): Promise<{ jsPDF: typeof import('jspdf').jsPDF; autoTable: AutoTableFn }> {
  const [jspdfMod, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  return {
    jsPDF: jspdfMod.jsPDF,
    autoTable: autoTableMod.default,
  };
}

function createContext(
  doc: JsPdf,
  autoTable: AutoTableFn,
  title: string,
  hospitalName: string,
  footerText: string,
): PdfContext {
  return { doc, autoTable, title, hospitalName, footerText };
}

const chromedPagesByDoc = new WeakMap<JsPdf, Set<number>>();

function addPageChrome(ctx: PdfContext): void {
  const { doc } = ctx;
  const page = doc.getCurrentPageInfo().pageNumber;
  let done = chromedPagesByDoc.get(doc);
  if (!done) {
    done = new Set<number>();
    chromedPagesByDoc.set(doc, done);
  }
  if (done.has(page)) return;
  done.add(page);

  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(NAVY);
  doc.rect(0, 0, pageW, HEADER_H, 'F');

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', MARGIN, 4.5, 33, 11);
    } catch {
      drawBrandText(doc);
    }
  } else {
    drawBrandText(doc);
  }

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(ctx.title, pageW - MARGIN, 13, { align: 'right' });

  doc.setDrawColor(CYAN);
  doc.setLineWidth(0.8);
  doc.line(0, HEADER_H, pageW, HEADER_H);
}

function drawBrandText(doc: JsPdf): void {
  doc.setTextColor(CYAN);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('AVRON INSIGHTS', MARGIN, 12);
}

function addFooter(ctx: PdfContext): void {
  const { doc, hospitalName, footerText } = ctx;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const totalPages = doc.getNumberOfPages();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    doc.setDrawColor(220, 228, 236);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, pageH - 14, pageW - MARGIN, pageH - 14);

    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(150, 150, 150);
    doc.text(`${hospitalName} · Confidential`, MARGIN, pageH - 9);
    doc.text(`Generated ${istNow()} IST`, pageW / 2, pageH - 9, { align: 'center' });
    doc.text(`Page ${i} of ${totalPages}`, pageW - MARGIN, pageH - 9, { align: 'right' });

    if (footerText) {
      doc.setFontSize(6);
      doc.setTextColor(180, 180, 180);
      doc.text(footerText, pageW / 2, pageH - 5, { align: 'center' });
    }
  }
}

function newPage(ctx: PdfContext): void {
  ctx.doc.addPage();
  addPageChrome(ctx);
}

function ensureSpace(ctx: PdfContext, y: number, needed: number): number {
  if (y + needed <= ctx.doc.internal.pageSize.getHeight() - BOTTOM_RESERVE) return y;
  newPage(ctx);
  return TOP;
}

function tableEndY(doc: JsPdf): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

// Truncates to one line that fits maxW (mm) using the current font, adding an ellipsis.
function fitLine(doc: JsPdf, text: string, maxW: number): string {
  if (doc.getTextWidth(text) <= maxW) return text;
  let s = text;
  while (s.length > 0 && doc.getTextWidth(`${s}...`) > maxW) s = s.slice(0, -1);
  return `${s.replace(/\s+$/, '')}...`;
}

function drawHeading(doc: JsPdf, text: string, y: number, margin: number, pageW: number): number {
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(CYAN);
  doc.text(text, margin, y);
  doc.setDrawColor(220, 228, 236);
  doc.setLineWidth(0.3);
  doc.line(margin, y + 1.5, pageW - margin, y + 1.5);
  return y + 7;
}

function answerDisplay(a: ResponseDetailData['answers'][number]): string {
  if (a.is_na) return 'N/A';
  if (a.rating_value != null) {
    return a.question_snapshot?.type === 'scale' ? `${a.rating_value}/10` : `${a.rating_value}/5`;
  }
  if (a.answer_value) return safeText(a.answer_value);
  return '-';
}

function ratingColor(value: number, max: number): [number, number, number] {
  const ratio = value / max;
  if (max === 10) {
    if (value >= 9) return [22, 132, 91];
    if (value >= 7) return [217, 119, 6];
    return [237, 28, 36];
  }
  if (ratio >= 0.8) return [22, 132, 91];
  if (ratio >= 0.6) return [217, 119, 6];
  return [237, 28, 36];
}

function drawResponseSection(ctx: PdfContext, data: ResponseDetailData): void {
  const { doc, autoTable } = ctx;
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentW = pageW - margin * 2;
  const r = data.response;

  let y = drawHeading(doc, 'PATIENT & VISIT INFORMATION', TOP, margin, pageW);

  const visitDate = safeText(r.visit_from_date || r.visit_date) || '-';
  const isIpd = r.visit_category === 'INPATIENT';

  const infoRows: [string, string][] = [
    ['Feedback ID', safeText(r.response_number)],
    ['Patient ID', safeText(r.patient_id)],
    ['Patient Name', safeText(r.patient_name)],
    ['Department', safeText(r.department_name_raw || '-')],
    ['Doctor', safeText(r.doctor_name_raw || '-')],
    ['Visit Type', safeText(r.visit_category)],
    [isIpd ? 'Admission Date' : 'Visit Date', visitDate],
  ];
  if (isIpd) {
    if (r.visit_number) infoRows.push(['IPD No.', safeText(r.visit_number)]);
    if (r.patient_age != null) infoRows.push(['Age', String(r.patient_age)]);
    const wardBed = [
      r.ward_type ? `Ward: ${safeText(r.ward_type)}` : '',
      r.room_number ? `Bed: ${safeText(r.room_number)}` : '',
    ].filter(Boolean).join(' · ');
    if (wardBed) infoRows.push(['Ward / Bed', wardBed]);
  }
  infoRows.push(['Feedback Taken By', safeText(r.taken_by_name || '-')]);
  infoRows.push(
    ['Language', (r.language || '').toUpperCase()],
    ['Submitted', new Date(r.submitted_at).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })],
    ['Status', safeText(r.status)],
  );

  const colW = contentW / 2;
  doc.setFillColor(ALT_ROW);
  doc.roundedRect(margin, y - 3, contentW, Math.ceil(infoRows.length / 2) * 8 + 4, 1.5, 1.5, 'F');
  for (let i = 0; i < infoRows.length; i++) {
    const x = margin + 4 + (i % 2) * colW;
    const ry = y + Math.floor(i / 2) * 8;
    const [label, value] = infoRows[i];

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(150, 150, 150);
    doc.setFontSize(6.5);
    doc.text(label.toUpperCase(), x, ry);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(40, 40, 40);
    doc.setFontSize(8);
    doc.text(fitLine(doc, value, colW - 10), x, ry + 4);
  }
  y += Math.ceil(infoRows.length / 2) * 8 + 4;

  y = ensureSpace(ctx, y, 40);
  y = drawHeading(doc, 'RATINGS', y, margin, pageW);

  const ratingEntries: { label: string; value: string; color: [number, number, number] }[] = [];
  if (r.overall_rating != null) {
    ratingEntries.push({ label: 'Overall Satisfaction', value: `${r.overall_rating}/5`, color: ratingColor(r.overall_rating, 5) });
  }
  if (r.recommendation_score != null) {
    ratingEntries.push({ label: 'NPS Score', value: `${r.recommendation_score}/10`, color: ratingColor(r.recommendation_score, 10) });
  }
  if (ratingEntries.length === 0) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text('No ratings recorded.', margin, y + 4);
    y += 10;
  }

  const cardW = contentW / Math.max(ratingEntries.length, 1);
  ratingEntries.forEach((re, idx) => {
    const x = margin + idx * cardW;
    doc.setFillColor(...re.color);
    doc.roundedRect(x + 1, y, cardW - 2, 14, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.text(re.label.toUpperCase(), x + 4, y + 5);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(re.value, x + 4, y + 11);
  });
  if (ratingEntries.length > 0) y += 20;

  y = ensureSpace(ctx, y, 30);
  y = drawHeading(doc, 'FEEDBACK RESPONSES', y, margin, pageW) - 4;

  const answerRows = [...(data.answers || [])]
    .sort((a, b) => (a.question_snapshot?.order_index || 0) - (b.question_snapshot?.order_index || 0))
    .map((a) => {
      const files = (data.attachments || [])
        .filter((f) => f.question_id === a.question_id)
        .map((f) => `${f.file_type}: ${safeText(f.file_name)}`);
      const display = answerDisplay(a);
      return [
        safeText(a.question_snapshot?.text_en || 'Question'),
        files.length > 0 ? `${display}\nAttached: ${files.join('; ')}` : display,
      ];
    });

  autoTable(doc, {
    startY: y,
    head: [['Question', 'Answer']],
    body: answerRows.length > 0 ? answerRows : [['-', 'No responses recorded.']],
    theme: 'grid',
    margin: { top: TOP, left: margin, right: margin, bottom: BOTTOM_RESERVE },
    styles: { fontSize: 8, cellPadding: 2, valign: 'top', overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: contentW * 0.6 }, 1: { cellWidth: contentW * 0.4 } },
    headStyles: { fillColor: [11, 35, 69], textColor: [255, 255, 255], fontSize: 8 },
    didDrawPage: () => addPageChrome(ctx),
  });
  y = tableEndY(doc) + 8;

  if (data.comments && data.comments.length > 0) {
    y = ensureSpace(ctx, y, 12);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(CYAN);
    doc.text('COMMENTS', margin, y);
    y += 5;
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    for (const c of data.comments) {
      const text = `${c.comment_type.toUpperCase()}: ${safeText(c.text_content || '[attachment]')} - ${safeText(c.author_name)} (${new Date(c.created_at).toLocaleDateString('en-GB')})`;
      const lines = doc.splitTextToSize(text, contentW) as string[];
      y = ensureSpace(ctx, y, lines.length * 4 + 2);
      doc.text(lines, margin, y);
      y += lines.length * 4 + 2;
    }
  }

  if (data.statusHistory && data.statusHistory.length > 0) {
    y = ensureSpace(ctx, y, 14);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(CYAN);
    doc.text('STATUS HISTORY', margin, y);
    y += 5;
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    for (const h of data.statusHistory) {
      y = ensureSpace(ctx, y, 5);
      const line = `${h.old_status || 'new'} -> ${h.new_status} - by ${safeText(h.changed_by_name || 'System')} (${new Date(h.changed_at).toLocaleDateString('en-GB')})`;
      doc.text(fitLine(doc, line, contentW), margin, y);
      y += 5;
    }
  }

  if (r.has_voice_note) {
    y = ensureSpace(ctx, y, 10);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(CYAN);
    doc.text('Voice Note: A voice note was recorded with this feedback and is available in the dashboard.', margin, y + 4);
  }
}

export async function buildTabularReportPdf(data: TabularReportData): Promise<Blob> {
  const { jsPDF, autoTable } = await loadPdfLibs();
  await loadLogo();

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const contentW = pageW - MARGIN * 2;
  const ctx = createContext(
    doc,
    autoTable,
    data.title,
    data.hospitalName || 'Avron Hospitals',
    data.footerText || 'This document contains confidential patient information.',
  );

  addPageChrome(ctx);

  let y = TOP;
  const metaItems: [string, string][] = [
    ['Period', `${safeText(data.dateFrom)} to ${safeText(data.dateTo)}`],
    ['Department', safeText(data.deptLabel)],
    ['Generated', `${istNow()} IST`],
    ['Total Records', String(data.rows.length)],
  ];
  const metaW = contentW / metaItems.length;
  doc.setFillColor(ALT_ROW);
  doc.roundedRect(MARGIN, y, contentW, 13, 1.5, 1.5, 'F');
  metaItems.forEach(([label, value], i) => {
    const x = MARGIN + i * metaW + 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(120, 120, 120);
    doc.text(label.toUpperCase(), x, y + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(NAVY);
    doc.text(fitLine(doc, value, metaW - 8), x, y + 9.5);
  });
  y += 19;

  if (data.summary.length > 0) {
    const cardW = contentW / data.summary.length;
    const gap = 2;
    data.summary.forEach((s, i) => {
      const x = MARGIN + i * cardW;
      doc.setFillColor(ALT_ROW);
      doc.roundedRect(x, y, cardW - gap, 18, 1.5, 1.5, 'F');
      doc.setFillColor(CYAN);
      doc.rect(x, y, 1.2, 18, 'F');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.text(safeText(s.label).toUpperCase(), x + 3, y + 5);
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(NAVY);
      doc.text(safeText(s.value), x + 3, y + 13);
    });
    y += 24;
  }

  const headers = data.headers.map(safeText);
  const body = data.rows.map((row) => row.map((cell) => safeText(cell)));

  const columnStyles: Record<number, { cellWidth: number }> = {};
  if (data.columnWidths) {
    data.headers.forEach((h, i) => {
      const w = data.columnWidths?.[h];
      if (w) columnStyles[i] = { cellWidth: w };
    });
  }

  autoTable(doc, {
    startY: y,
    head: [headers],
    body: body.length > 0 ? body : [[{ content: 'No records found for the selected period.', colSpan: headers.length, styles: { halign: 'center', textColor: [150, 150, 150] } }]],
    theme: 'grid',
    margin: { top: TOP, left: MARGIN, right: MARGIN, bottom: BOTTOM_RESERVE },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    styles: {
      overflow: 'linebreak',
      cellPadding: 2,
      valign: 'top',
      fontSize: 8,
      font: 'helvetica',
      textColor: [40, 40, 40],
    },
    headStyles: {
      fillColor: [11, 35, 69],
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [245, 247, 250],
    },
    columnStyles: Object.keys(columnStyles).length > 0 ? columnStyles : undefined,
    didDrawPage: () => addPageChrome(ctx),
  });

  addFooter(ctx);
  return doc.output('blob');
}

export async function buildBulkResponsesPdf(
  items: ResponseDetailData[],
  hospitalName?: string,
  footerText?: string,
): Promise<Blob> {
  const { jsPDF, autoTable } = await loadPdfLibs();
  await loadLogo();

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const ctx = createContext(
    doc,
    autoTable,
    'Feedback Report',
    hospitalName || 'Avron Hospitals',
    footerText || 'This document contains confidential patient information.',
  );

  if (items.length === 0) {
    addPageChrome(ctx);
    doc.setFontSize(10);
    doc.setTextColor(150, 150, 150);
    doc.text('No feedback records found.', doc.internal.pageSize.getWidth() / 2, 50, { align: 'center' });
  } else {
    items.forEach((item, idx) => {
      if (idx > 0) {
        doc.addPage();
        addPageChrome(ctx);
      }
      drawResponseSection(ctx, item);
    });
  }

  addFooter(ctx);
  return doc.output('blob');
}

export function buildResponseDetailPdf(data: ResponseDetailData): Promise<Blob> {
  return buildBulkResponsesPdf([data], data.hospitalName, data.footerText);
}
