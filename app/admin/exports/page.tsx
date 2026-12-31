'use client';

import { ResponseDownloads } from '@/components/response-downloads';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { dayStartISO, dayEndISO, downloadBlob, istStamp } from '@/lib/download';
import { format, subDays } from 'date-fns';
import { FileSpreadsheet, FileText, Calendar, Filter, Download, CheckCircle2, AlertCircle, Loader2, Printer, Users, ListChecks } from 'lucide-react';

type ExportType = 'responses' | 'complaints' | 'departments' | 'audit' | 'staff_perf' | 'questions';

const EXPORT_TYPES: { type: ExportType; label: string; icon: React.ReactNode; desc: string }[] = [
  { type: 'responses', label: 'Patient Responses', icon: <FileSpreadsheet className="w-6 h-6" />, desc: 'All feedback responses with answers and ratings' },
  { type: 'complaints', label: 'Complaints Report', icon: <FileText className="w-6 h-6" />, desc: 'Complaint log with status and resolution notes' },
  { type: 'departments', label: 'Department Analytics', icon: <FileSpreadsheet className="w-6 h-6" />, desc: 'Per-department summary statistics' },
  { type: 'staff_perf', label: 'Staff Performance', icon: <Users className="w-6 h-6" />, desc: 'Feedback counts and ratings per staff member' },
  { type: 'questions', label: 'Question-wise Analysis', icon: <ListChecks className="w-6 h-6" />, desc: 'Rating distribution for each questionnaire question' },
  { type: 'audit', label: 'Audit Log', icon: <FileText className="w-6 h-6" />, desc: 'Admin actions and system changes' },
];

const CLIENT_PDF_TYPES: ExportType[] = ['staff_perf', 'questions'];

interface ReportResult {
  title: string;
  headers: string[];
  rows: (string | number | null)[][];
}

function csvEscape(v: unknown): string {
  const s = v == null ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadCsv(rows: string[][], filename: string) {
  const bom = '\uFEFF';
  const csv = bom + rows.map((r) => r.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ExportsPage() {
  const [selected, setSelected] = useState<ExportType>('responses');
  const [dateFrom, setDateFrom] = useState(format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [dateTo, setDateTo] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [dept, setDept] = useState('all');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [deptsLoaded, setDeptsLoaded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'xlsx' | 'pdf' | 'print'>('csv');
  const [lastExport, setLastExport] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');

  const loadDepts = async () => {
    if (deptsLoaded) return;
    const { data } = await supabase.from('departments').select('id,name').eq('is_active', true);
    setDepartments(data || []);
    setDeptsLoaded(true);
  };

  const handleExport = async () => {
    setExporting(true);
    setExportError('');
    setLastExport(null);
    try {
      const start = dayStartISO(dateFrom);
      const end = dayEndISO(dateTo);

      if (exportFormat === 'pdf') {
        if (CLIENT_PDF_TYPES.includes(selected)) await handleBrowserPdfExport(start, end);
        else await handlePdfExport();
      } else {
        const report = await buildReport(start, end);
        if (exportFormat === 'xlsx') await exportXlsx(report);
        else if (exportFormat === 'print') printReport(report);
        else exportCsv(report);
        setLastExport(`${report.rows.length} rows exported.`);
      }
    } catch (e: unknown) {
      setExportError((e as Error).message || 'Export failed. Please try again.');
    }
    setExporting(false);
  };

  const buildReport = async (start: string, end: string): Promise<ReportResult> => {
      if (selected === 'responses') {
        let q = supabase.from('feedback_responses')
          .select('id, response_number, patient_name, patient_id, department_name_raw, doctor_name_raw, visit_category, visit_from_date, visit_date, ward_type, room_number, submitted_at, language, overall_rating, recommendation_score, status, has_voice_note, patient_visits(visit_number), feedback_answers(question_snapshot, answer_value, answer_values, rating_value, is_na)')
          .gte('submitted_at', start).lte('submitted_at', end).order('submitted_at', { ascending: false });
        if (dept !== 'all') q = q.eq('department_id', dept);
        const { data, error } = await q;
        if (error) throw error;
        const ipd = (r: { visit_category: string }) => r.visit_category === 'INPATIENT';
        type A = { question_snapshot?: { text_en?: string }; answer_value?: string | null; answer_values?: unknown; rating_value?: number | null; is_na?: boolean };
        const answersOf = (r: { feedback_answers: unknown }) => (r.feedback_answers as A[] | null) || [];
        const nameOf = (x: A) => x.question_snapshot?.text_en || 'Question';
        const textOf = (x: A) => String(x.is_na ? 'N/A' : x.rating_value ?? x.answer_value ?? (Array.isArray(x.answer_values) ? x.answer_values.join('; ') : ''));
        const questionNames = Array.from(new Set((data || []).flatMap((r) => answersOf(r).map(nameOf))));
        const headers = ['ID', 'Patient Name', 'Patient ID', 'Department', 'Doctor', 'Visit Category', 'Visit Date', 'IPD No.', 'Ward', 'Bed', 'Submitted At', 'Language', 'Overall Rating', 'Rec Score', 'Status', 'Has Voice Note', ...questionNames];
        const rows: string[][] = [headers, ...(data || []).map((r) => [
          r.response_number || r.id.slice(0, 8), r.patient_name, r.patient_id, r.department_name_raw || '', r.doctor_name_raw || '',
          r.visit_category, r.visit_from_date || r.visit_date || '',
          ipd(r) ? ((r.patient_visits as unknown as { visit_number: string | null } | null)?.visit_number ?? '') : '',
          ipd(r) ? (r.ward_type ?? '') : '', ipd(r) ? (r.room_number ?? '') : '',
          format(new Date(r.submitted_at), 'yyyy-MM-dd HH:mm'),
          r.language, String(r.overall_rating ?? ''), String(r.recommendation_score ?? ''), r.status, r.has_voice_note ? 'Yes' : 'No',
          ...questionNames.map((n) => answersOf(r).filter((x) => nameOf(x) === n).map(textOf).join('; ')),
        ])];
        return { title: 'Patient Responses', headers, rows: rows.slice(1) };

      } else if (selected === 'complaints') {
        const { data, error } = await supabase.from('complaints')
          .select('id, description, category, status, priority, created_at, updated_at, resolved_at, resolution_notes, feedback_responses(patient_name, department_name_raw)')
          .gte('created_at', start).lte('created_at', end).order('created_at', { ascending: false });
        if (error) throw error;
        const headers = ['ID', 'Patient', 'Department', 'Description', 'Category', 'Priority', 'Status', 'Created At', 'Resolved At', 'Resolution Notes'];
        const rows: string[][] = [headers, ...(data || []).map((c) => {
          const resp = c.feedback_responses as { patient_name?: string; department_name_raw?: string } | null;
          return [c.id, resp?.patient_name || '', resp?.department_name_raw || '',
            c.description, c.category || '', c.priority, c.status,
            format(new Date(c.created_at), 'yyyy-MM-dd HH:mm'),
            c.resolved_at ? format(new Date(c.resolved_at), 'yyyy-MM-dd HH:mm') : '',
            c.resolution_notes || ''];
        })];
        return { title: 'Complaints Report', headers, rows: rows.slice(1) };

      } else if (selected === 'departments') {
        const [{ data: depts }, { data: responses }] = await Promise.all([
          supabase.from('departments').select('id,name').eq('is_active', true),
          supabase.from('feedback_responses').select('department_id,overall_rating,recommendation_score').gte('submitted_at', start).lte('submitted_at', end),
        ]);
        const headers = ['Department', 'Total Responses', 'Avg Rating', 'Avg Rec Score', 'Positive %', 'Negative %'];
        const rows: string[][] = [headers, ...(depts || []).map((d) => {
          const dr = (responses || []).filter((r) => r.department_id === d.id);
          const ratings = dr.filter((r) => r.overall_rating != null);
          const recScores = dr.filter((r) => r.recommendation_score != null);
          const pos = ratings.filter((r) => (r.overall_rating || 0) >= 4).length;
          const neg = ratings.filter((r) => (r.overall_rating || 0) <= 2).length;
          return [d.name, String(dr.length),
            ratings.length > 0 ? (ratings.reduce((s, r) => s + (r.overall_rating || 0), 0) / ratings.length).toFixed(2) : '0',
            recScores.length > 0 ? (recScores.reduce((s, r) => s + (r.recommendation_score || 0), 0) / recScores.length).toFixed(2) : '0',
            ratings.length > 0 ? Math.round((pos / ratings.length) * 100) + '%' : '0%',
            ratings.length > 0 ? Math.round((neg / ratings.length) * 100) + '%' : '0%',
          ];
        })];
        return { title: 'Department Analytics', headers, rows: rows.slice(1) };

      } else if (selected === 'staff_perf') {
        const { data: srows, error: serr } = await supabase.from('feedback_responses')
          .select('employee_name, taken_by_name, department_name_raw, overall_rating, recommendation_score')
          .gte('submitted_at', start).lte('submitted_at', end);
        if (serr) throw serr;
        type SRow = { employee_name: string | null; taken_by_name: string | null; department_name_raw: string | null; overall_rating: number | null; recommendation_score: number | null };
        const groups = new Map<string, { dept: string; count: number; rated: number[]; recs: number[]; pos: number; neg: number }>();
        for (const r of (srows || []) as SRow[]) {
          const key = r.employee_name || r.taken_by_name || 'Unattributed';
          if (!groups.has(key)) groups.set(key, { dept: r.department_name_raw || '', count: 0, rated: [], recs: [], pos: 0, neg: 0 });
          const g = groups.get(key)!;
          g.count++;
          if (r.overall_rating != null) {
            g.rated.push(r.overall_rating);
            if (r.overall_rating >= 4) g.pos++;
            else if (r.overall_rating <= 2) g.neg++;
          }
          if (r.recommendation_score != null) g.recs.push(r.recommendation_score);
        }
        const sHeaders = ['Staff Member', 'Department', 'Feedback Count', 'Positive (4-5)', 'Negative (1-2)', 'Avg Rating', 'Avg Rec Score'];
        const sBody = Array.from(groups.entries()).sort((a, b) => b[1].count - a[1].count).map(([name, g]) => [
          name, g.dept, String(g.count), String(g.pos), String(g.neg),
          g.rated.length ? (g.rated.reduce((s, r) => s + r, 0) / g.rated.length).toFixed(2) : '-',
          g.recs.length ? (g.recs.reduce((s, r) => s + r, 0) / g.recs.length).toFixed(2) : '-',
        ]);
        return { title: 'Staff Performance Report', headers: sHeaders, rows: sBody };

      } else if (selected === 'questions') {
        const { data: arows, error: aerr } = await supabase.from('feedback_answers')
          .select('question_snapshot, answer_value, rating_value, is_na, feedback_responses!inner(submitted_at)')
          .gte('feedback_responses.submitted_at', start).lte('feedback_responses.submitted_at', end);
        if (aerr) throw aerr;
        type QRow = { question_snapshot: { text_en?: string; type?: string } | null; rating_value: number | null; is_na: boolean };
        const qGroups = new Map<string, { text: string; type: string; ratings: number[]; pos: number; neu: number; neg: number; na: number; total: number }>();
        for (const a of (arows || []) as unknown as QRow[]) {
          const snap = a.question_snapshot || {};
          const qKey = `${snap.text_en || 'Question'}|${snap.type || 'text'}`;
          if (!qGroups.has(qKey)) qGroups.set(qKey, { text: snap.text_en || 'Question', type: snap.type || 'text', ratings: [], pos: 0, neu: 0, neg: 0, na: 0, total: 0 });
          const g = qGroups.get(qKey)!;
          g.total++;
          if (a.is_na) { g.na++; continue; }
          if (a.rating_value != null) {
            g.ratings.push(a.rating_value);
            if (a.rating_value >= 4) g.pos++;
            else if (a.rating_value <= 2) g.neg++;
            else g.neu++;
          }
        }
        const qHeaders = ['Question', 'Type', 'Total Responses', 'Avg Rating', 'Positive', 'Neutral', 'Negative', 'N/A'];
        const qBody = Array.from(qGroups.values()).map((g) => [
          g.text, g.type, String(g.total),
          g.ratings.length ? (g.ratings.reduce((s, r) => s + r, 0) / g.ratings.length).toFixed(2) : '-',
          String(g.pos), String(g.neu), String(g.neg), String(g.na),
        ]);
        return { title: 'Question-wise Analysis', headers: qHeaders, rows: qBody };

      } else if (selected === 'audit') {
        const { data, error } = await supabase.from('audit_logs')
          .select('*').gte('changed_at', start).lte('changed_at', end).order('changed_at', { ascending: false });
        if (error) throw error;
        const headers = ['ID', 'Table', 'Record ID', 'Action', 'Changed By', 'Changed By Name', 'Changed At', 'Reason'];
        const rows: string[][] = [headers, ...(data || []).map((a) => [
          a.id, a.table_name, a.record_id || '', a.action,
          a.changed_by || '', a.changed_by_name || '',
          format(new Date(a.changed_at), 'yyyy-MM-dd HH:mm'), a.reason || ''
        ])];
        return { title: 'Audit Log', headers, rows: rows.slice(1) };
      }
      throw new Error('Unknown report type.');
  };

  const exportCsv = (report: ReportResult) => {
    const all = [report.headers, ...report.rows.map((r) => r.map((c) => String(c ?? '')))];
    const bom = '\uFEFF';
    const csv = bom + all.map((r) => r.map(csvEscape).join(',')).join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `AvronInsights_${report.title.replace(/[^A-Za-z0-9]+/g, '_')}_${dateFrom}.csv`);
  };

  const exportXlsx = async (report: ReportResult) => {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet([report.headers, ...report.rows.map((r) => r.map((c) => String(c ?? '')))]);
    ws['!cols'] = report.headers.map((h, i) => ({
      wch: Math.min(50, Math.max(h.length + 4, ...report.rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 2), 10)),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, report.title.slice(0, 31).replace(/[\\?*\[\]]/g, ''));
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    downloadBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      `AvronInsights_${report.title.replace(/[^A-Za-z0-9]+/g, '_')}_${dateFrom}.xlsx`);
  };

  const printReport = (report: ReportResult) => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const bodyRows = report.rows.map((r) =>
      `<tr>${r.map((c) => `<td>${esc(String(c ?? ''))}</td>`).join('')}</tr>`
    ).join('');
    const win = window.open('', '_blank');
    if (!win) throw new Error('Pop-up blocked. Please allow pop-ups to print.');
    win.document.write(`<!DOCTYPE html><html><head><title>${esc(report.title)}</title><style>
      body { font-family: Arial, sans-serif; padding: 24px; color: #0B2345; }
      h1 { font-size: 18px; margin: 0 0 4px; }
      .meta { color: #666; font-size: 11px; margin-bottom: 16px; }
      table { width: 100%; border-collapse: collapse; font-size: 10px; }
      th { background: #0B2345; color: #fff; text-align: left; padding: 6px 8px; }
      td { border-bottom: 1px solid #DCE4EC; padding: 5px 8px; }
      tr:nth-child(even) td { background: #F5F7FA; }
      @media print { thead { display: table-header-group; } }
    </style></head><body>
      <h1>Avron Insights &ndash; ${esc(report.title)}</h1>
      <div class="meta">Period: ${esc(dateFrom)} to ${esc(dateTo)} &middot; Generated ${new Date().toLocaleString('en-IN')} &middot; ${report.rows.length} rows</div>
      <table><thead><tr>${report.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${bodyRows}</tbody></table>
    </body></html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  const PDF_COLUMNS = ['ID', 'Patient Name', 'Department', 'Doctor', 'Visit Category', 'Visit Date', 'Overall Rating', 'Rec Score', 'Status'];
  const short = (v: string) => (v.length > 18 ? `${v.slice(0, 16)}...` : v);
  const forPdf = (title: string, headers: string[], rows: (string | number | null)[][]) => {
    if (title !== 'Patient Responses') return { headers, rows: rows.map((r) => r.map(String)) };
    const keep = headers.map((h, i) => (PDF_COLUMNS.includes(h) ? i : -1)).filter((i) => i >= 0);
    return { headers: keep.map((i) => headers[i]), rows: rows.map((r) => keep.map((i) => short(String(r[i])))) };
  };

  const handleBrowserPdfExport = async (start: string, end: string) => {
    const report = await buildReport(start, end);
    const { buildTabularReportPdf } = await import('@/lib/pdf-reports');
    const blob = await buildTabularReportPdf({
      title: report.title, dateFrom, dateTo, deptLabel: 'All Departments',
      summary: [{ label: 'Total Records', value: String(report.rows.length) }],
      ...forPdf(report.title, report.headers, report.rows),
    });
    downloadBlob(blob, `avron-${selected}-${dateFrom}_to_${dateTo}-${istStamp()}.pdf`);
    setLastExport(`PDF downloaded (${report.rows.length} rows).`);
  };

  const handlePdfExport = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Please sign in to export reports.');

    const res = await fetch('/api/feedback/export-report-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ reportType: selected, dateFrom: dayStartISO(dateFrom), dateTo: dayEndISO(dateTo), dept }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let msg = 'PDF export failed.';
      try { const e = JSON.parse(text) as { error?: string }; if (e.error) msg = e.error; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    const report = await res.json() as {
      title: string; headers: string[]; rows: Record<string, string | number | null>[];
      summary: { label: string; value: string }[]; deptLabel: string;
    };
    const { buildTabularReportPdf } = await import('@/lib/pdf-reports');
    const blob = await buildTabularReportPdf({
      title: report.title, dateFrom, dateTo, deptLabel: report.deptLabel, summary: report.summary,
      ...forPdf(report.title, report.headers, report.rows.map((r) => report.headers.map((h) => r[h] ?? ''))),
      columnWidths: { Description: 70, 'Resolution Notes': 50, Reason: 60 },
    });
    downloadBlob(blob, `avron-${selected}-${dateFrom}_to_${dateTo}-${istStamp()}.pdf`);
    setLastExport(`PDF downloaded (${report.rows.length} rows).`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Exports & Reports</h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">Download data as CSV or PDF for analysis or compliance</p>
      </div>

      <ResponseDownloads from={dateFrom} to={dateTo} />

      {/* Export type selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {EXPORT_TYPES.map(({ type, label, icon, desc }) => (
          <button key={type} onClick={() => setSelected(type)}
            className={`text-left p-5 rounded-2xl border-2 transition-all ${selected === type ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 bg-white dark:bg-[#0F2035] hover:border-[#00AEEF]/50'}`}>
            <div className={`mb-3 ${selected === type ? 'text-[#00AEEF]' : 'text-gray-400'}`}>{icon}</div>
            <div className={`text-sm font-bold mb-1 ${selected === type ? 'text-[#0B2345] dark:text-white' : 'text-gray-600 dark:text-gray-300'}`}>{label}</div>
            <div className="text-xs text-gray-400">{desc}</div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm space-y-4">
        <h2 className="text-sm font-bold text-[#0B2345] dark:text-white flex items-center gap-2">
          <Filter className="w-4 h-4 text-[#00AEEF]" /> Filters
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">
              <Calendar className="w-3 h-3 inline mr-1" /> Date From
            </label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Date To</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
          </div>
          {selected === 'responses' && (
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Department</label>
              <select value={dept} onChange={(e) => setDept(e.target.value)} onFocus={loadDepts}
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
                <option value="all">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          )}
        </div>

        {/* Format selector */}
        <div className="flex items-center gap-2 pt-2 flex-wrap">
          <span className="text-xs font-semibold text-[#0B2345] dark:text-white">Format:</span>
          {([['csv', 'CSV', <FileSpreadsheet key="c" className="w-3.5 h-3.5" />], ['xlsx', 'Excel (.xlsx)', <FileSpreadsheet key="x" className="w-3.5 h-3.5" />], ['pdf', 'PDF', <FileText key="p" className="w-3.5 h-3.5" />], ['print', 'Print', <Printer key="pr" className="w-3.5 h-3.5" />]] as const).map(([fmt, label, icon]) => (
            <button key={fmt} type="button" onClick={() => setExportFormat(fmt)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${exportFormat === fmt ? 'bg-[#00AEEF] text-white' : 'bg-[#F5F7FA] dark:bg-white/10 text-gray-500 hover:text-[#00AEEF]'}`}>
              {icon} {label}
            </button>
          ))}
        </div>

        {lastExport && (
          <div className="flex items-center gap-2 bg-emerald-50 text-[#16845B] rounded-xl px-4 py-3 text-sm font-medium">
            <CheckCircle2 className="w-4 h-4" /> {lastExport}
          </div>
        )}
        {exportError && (
          <div className="flex items-center gap-2 bg-red-50 text-[#ED1C24] rounded-xl px-4 py-3 text-sm font-medium">
            <AlertCircle className="w-4 h-4" /> {exportError}
          </div>
        )}

        <button onClick={handleExport} disabled={exporting}
          className="flex items-center gap-2 bg-[#0B2345] hover:bg-[#0F2E55] text-white font-bold px-8 py-3.5 rounded-xl transition-all shadow-md disabled:opacity-60 text-sm">
          {exporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
          {exporting ? 'Preparing export...' : `Download ${EXPORT_TYPES.find((t) => t.type === selected)?.label} ${exportFormat.toUpperCase()}`}
        </button>
        <p className="text-xs text-gray-400">
          {exportFormat === 'csv'
            ? 'UTF-8 CSV compatible with Excel, Google Sheets, and most BI tools.'
            : exportFormat === 'xlsx'
            ? 'Formatted Excel workbook with sized columns.'
            : exportFormat === 'print'
            ? 'Opens a clean print view with navigation removed. Requires pop-ups.'
            : 'Hospital-branded PDF with report title, period and page numbers.'}
        </p>
      </div>
    </div>
  );
}
