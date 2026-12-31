'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import type { ResponseDetailData } from '@/lib/pdf-reports';
import { downloadBlob, istStamp } from '@/lib/download';
import { t } from '@/lib/translations';
import {
  Search, Download, Eye, Star, Mic2, AlertCircle,
  ChevronLeft, ChevronRight, X, CheckCircle2, Clock, Flag,
  FileText, Trash2, MessageSquare, Send, Loader2, ShieldAlert,
  History, ImageIcon
} from 'lucide-react';

interface Response {
  id: string;
  response_number: string;
  patient_id: string;
  patient_name: string;
  doctor_name_raw: string | null;
  department_name_raw: string | null;
  visit_date: string | null;
  visit_category: 'OPD' | 'INPATIENT';
  visit_from_date: string | null;
  patient_visits?: { visit_number: string | null } | null;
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
  submitted_by: string | null;
}

interface Answer {
  id: string;
  question_id: string | null;
  question_snapshot: { text_en: string; type: string; order_index: number };
  answer_value: string | null;
  rating_value: number | null;
  is_na: boolean;
}

interface ResponseAttachment {
  id: string;
  question_id: string | null;
  file_name: string;
  file_type: 'image' | 'video' | 'audio';
  url: string | null;
}

interface Comment {
  id: string;
  comment_type: 'text' | 'audio' | 'image';
  text_content: string | null;
  attachment_id: string | null;
  author_id: string | null;
  author_name: string;
  created_at: string;
}

interface StatusHistoryEntry {
  id: string;
  old_status: string | null;
  new_status: string;
  changed_by: string | null;
  changed_at: string;
  changed_by_name?: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  reviewed: 'bg-blue-50 text-blue-700 border-blue-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  flagged: 'bg-red-50 text-red-700 border-red-200',
};

const LANG_LABELS: Record<string, string> = { en: 'EN', hi: 'हि', gu: 'ગુ' };
const PAGE_SIZE = 20;

export default function ResponsesPage() {
  const [responses, setResponses] = useState<Response[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [langFilter, setLangFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [visitCategoryFilter, setVisitCategoryFilter] = useState('');
  const [fromDateFilter, setFromDateFilter] = useState('');
  const [takenByFilter, setTakenByFilter] = useState('');
  const [staffNames, setStaffNames] = useState<string[]>([]);
  const [selected, setSelected] = useState<Response | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Answer[]>([]);
  const [selectedAttachments, setSelectedAttachments] = useState<ResponseAttachment[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [exporting, setExporting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkExporting, setBulkExporting] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'idle' | 'downloading' | 'confirming' | 'deleting'>('idle');
  const [deleteToken, setDeleteToken] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [commentLoading, setCommentLoading] = useState(false);
  const [statusHistory, setStatusHistory] = useState<StatusHistoryEntry[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [collectedBy, setCollectedBy] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('departments').select('id,name').eq('is_active', true).order('name')
      .then(({ data }) => { if (data) setDepartments(data); });
    supabase.from('feedback_responses').select('taken_by_name').not('taken_by_name', 'is', null).limit(1000)
      .then(({ data }) => {
        const names = new Set<string>();
        for (const row of data ?? []) {
          const n = (row as { taken_by_name: string | null }).taken_by_name?.trim();
          if (n) names.add(n);
        }
        setStaffNames(Array.from(names).sort((a, b) => a.localeCompare(b)));
      });
  }, []);

  const loadResponses = useCallback(async () => {
    setLoading(true);
    let query = supabase
      .from('feedback_responses')
      .select('*', { count: 'exact' })
      .order('submitted_at', { ascending: false })
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

    if (search) query = query.or(`patient_name.ilike.%${search}%,patient_id.ilike.%${search}%`);
    if (deptFilter) query = query.eq('department_name_raw', deptFilter);
    if (langFilter) query = query.eq('language', langFilter);
    if (statusFilter) query = query.eq('status', statusFilter);
    if (ratingFilter) query = query.eq('overall_rating', parseInt(ratingFilter));
    if (visitCategoryFilter) query = query.eq('visit_category', visitCategoryFilter);
    if (takenByFilter) query = query.eq('taken_by_name', takenByFilter);
    if (fromDateFilter) query = query.gte('visit_from_date', fromDateFilter);

    const { data, count, error } = await query;
    if (!error && data) { setResponses(data); setTotal(count || 0); }
    setLoading(false);
  }, [page, search, deptFilter, langFilter, statusFilter, ratingFilter, visitCategoryFilter, takenByFilter, fromDateFilter]);

  useEffect(() => { loadResponses(); }, [loadResponses]);

  const openDetail = async (r: Response) => {
    setSelected(r);
    setComments([]);
    setStatusHistory([]);
    setCollectedBy(null);
    setSelectedAttachments([]);
    if (r.submitted_by) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', r.submitted_by)
        .maybeSingle();
      setCollectedBy(prof?.full_name || null);
    }
    const { data: ansData } = await supabase
      .from('feedback_answers')
      .select('*')
      .eq('response_id', r.id)
      .order('id');
    if (ansData) {
      setSelectedAnswers(ansData.sort((a, b) =>
        (a.question_snapshot?.order_index || 0) - (b.question_snapshot?.order_index || 0)
      ));
    }
    const { data: attData, error: attErr } = await supabase
      .from('feedback_attachments')
      .select('id, question_id, file_name, file_type, storage_path')
      .eq('response_id', r.id)
      .order('created_at', { ascending: true });
    if (!attErr && attData && attData.length > 0) {
      const { data: signed } = await supabase.storage
        .from('feedback-attachments')
        .createSignedUrls(attData.map((a) => a.storage_path), 3600);
      const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
      setSelectedAttachments(attData.map((a) => ({
        id: a.id,
        question_id: a.question_id,
        file_name: a.file_name,
        file_type: a.file_type,
        url: urlByPath.get(a.storage_path) ?? null,
      })));
    }
    // Load comments
    const { data: commentData, error: commentErr } = await supabase
      .from('feedback_comments')
      .select('id, comment_type, text_content, author_id, author_name, attachment_id, created_at')
      .eq('response_id', r.id)
      .order('created_at', { ascending: true });
    if (commentErr) {
      setComments([]);
    } else if (commentData) {
      setComments(commentData.map((c: any) => ({
        id: c.id,
        comment_type: c.comment_type,
        text_content: c.text_content,
        attachment_id: c.attachment_id,
        author_id: c.author_id,
        author_name: c.author_name || 'Staff',
        created_at: c.created_at,
      })));
    }
    // Load status history (no profile embed — changed_by references auth.users, use changed_by_name column)
    const { data: historyData, error: historyErr } = await supabase
      .from('feedback_status_history')
      .select('id, old_status, new_status, changed_by, changed_by_name, changed_at')
      .eq('response_id', r.id)
      .order('changed_at', { ascending: true });
    if (historyErr) {
      setStatusHistory([]);
    } else if (historyData) {
      setStatusHistory(historyData.map((h: any) => ({
        id: h.id,
        old_status: h.old_status,
        new_status: h.new_status,
        changed_by: h.changed_by,
        changed_at: h.changed_at,
        changed_by_name: h.changed_by_name || 'System',
      })));
    }
  };

  const updateStatus = async (id: string, status: string) => {
    const { error } = await supabase.rpc('change_feedback_status', {
      p_response_id: id,
      p_new_status: status,
    });
    if (error) return;
    setResponses((prev) => prev.map((r) => r.id === id ? { ...r, status } : r));
    if (selected?.id === id) setSelected((p) => p ? { ...p, status } : null);
    // Refresh history
    if (selected?.id === id) {
      const { data: historyData } = await supabase
        .from('feedback_status_history')
        .select('id, old_status, new_status, changed_by, changed_by_name, changed_at')
        .eq('response_id', id)
        .order('changed_at', { ascending: true });
      if (historyData) {
        setStatusHistory(historyData.map((h: any) => ({
          id: h.id,
          old_status: h.old_status,
          new_status: h.new_status,
          changed_by: h.changed_by,
          changed_at: h.changed_at,
          changed_by_name: h.changed_by_name || 'System',
        })));
      }
    }
  };

  const addComment = async () => {
    if (!selected || !newComment.trim()) return;
    setCommentLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    let authorName = 'Staff';
    if (user) {
      const { data: prof } = await supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle();
      if (prof?.full_name) authorName = prof.full_name;
    }
    const { data, error } = await supabase
      .from('feedback_comments')
      .insert({
        response_id: selected.id,
        comment_type: 'text',
        text_content: newComment.trim(),
        author_id: user?.id || null,
        author_name: authorName,
      })
      .select('id, comment_type, text_content, author_id, author_name, attachment_id, created_at')
      .single();
    if (!error && data) {
      setComments((prev) => [...prev, {
        id: (data as any).id,
        comment_type: (data as any).comment_type,
        text_content: (data as any).text_content,
        attachment_id: (data as any).attachment_id,
        author_id: (data as any).author_id,
        author_name: (data as any).author_name || 'Staff',
        created_at: (data as any).created_at,
      }]);
      setNewComment('');
    }
    setCommentLoading(false);
  };

  const fetchResponsesForPdf = async (ids: string[]): Promise<ResponseDetailData[]> => {
    const [responsesRes, answersRes, commentsRes, historyRes, attachmentsRes] = await Promise.all([
      supabase.from('feedback_responses').select('*').in('id', ids).order('submitted_at', { ascending: false }),
      supabase.from('feedback_answers').select('*').in('response_id', ids).order('id'),
      supabase.from('feedback_comments').select('id, response_id, comment_type, text_content, author_name, created_at').in('response_id', ids).order('created_at', { ascending: true }),
      supabase.from('feedback_status_history').select('response_id, old_status, new_status, changed_by_name, changed_at').in('response_id', ids).order('changed_at', { ascending: true }),
      supabase.from('feedback_attachments').select('response_id, question_id, file_name, file_type').in('response_id', ids).order('created_at', { ascending: true }),
    ]);
    const failed = [responsesRes, answersRes, commentsRes, historyRes, attachmentsRes].find((r) => r.error);
    if (failed?.error) throw failed.error;
    const responseRows = (responsesRes.data ?? []) as Response[];
    const answerRows = (answersRes.data ?? []) as (Answer & { response_id: string })[];
    const commentRows = (commentsRes.data ?? []) as (Comment & { response_id: string })[];
    const historyRows = (historyRes.data ?? []) as (StatusHistoryEntry & { response_id: string })[];
    const attachmentRows = (attachmentsRes.data ?? []) as { response_id: string; question_id: string | null; file_name: string; file_type: string }[];
    return responseRows.map((r) => ({
      response: r,
      answers: answerRows.filter((a) => a.response_id === r.id),
      attachments: attachmentRows
        .filter((f) => f.response_id === r.id)
        .map((f) => ({ question_id: f.question_id, file_name: f.file_name, file_type: f.file_type })),
      comments: commentRows.filter((c) => c.response_id === r.id),
      statusHistory: historyRows
        .filter((h) => h.response_id === r.id)
        .map((h) => ({ ...h, changed_by_name: h.changed_by_name ?? null })),
    }));
  };

  const buildAndDownloadPdf = async (items: ResponseDetailData[], filename: string): Promise<boolean> => {
    try {
      const { buildBulkResponsesPdf } = await import('@/lib/pdf-reports');
      const blob = await buildBulkResponsesPdf(items);
      downloadBlob(blob, `${filename}-${istStamp()}.pdf`);
      return true;
    } catch {
      setDeleteError('Failed to create the PDF.');
      return false;
    }
  };

  const downloadPDF = async (responseId: string): Promise<boolean> => {
    setPdfLoading(true);
    try {
      const items = await fetchResponsesForPdf([responseId]);
      if (items.length === 0) {
        setDeleteError('Response not found.');
        return false;
      }
      return await buildAndDownloadPdf(items, `feedback-${responseId.slice(0, 8)}`);
    } catch {
      setDeleteError('Failed to load the response for PDF.');
      return false;
    } finally {
      setPdfLoading(false);
    }
  };

  const bulkExportPDF = async (): Promise<boolean> => {
    if (selectedIds.size === 0) return false;
    setBulkExporting(true);
    try {
      const items = await fetchResponsesForPdf(Array.from(selectedIds));
      return await buildAndDownloadPdf(items, 'feedback-selected');
    } catch {
      setDeleteError('Failed to load the selected responses for PDF.');
      return false;
    } finally {
      setBulkExporting(false);
    }
  };

  const requestDeletionToken = async (bulk: boolean, ids: string[]) => {
    setDeleteError(null);
    setDeleteStep('downloading');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const ok = bulk ? await bulkExportPDF() : await downloadPDF(ids[0]);
      if (!ok) {
        setDeleteError('PDF backup failed - deletion blocked.');
        setDeleteStep('idle');
        return;
      }

      // Then request token
      const res = await fetch('/api/feedback/delete', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
        body: JSON.stringify(bulk ? { bulk: true, responseIds: ids } : { responseId: ids[0] }),
      });
      if (res.ok) {
        const data = await res.json();
        setDeleteToken(data.token);
        setDeleteStep('confirming');
      } else {
        const err = await res.json().catch(() => ({ error: 'Failed' }));
        setDeleteError(err.error || 'Failed to authorize deletion');
        setDeleteStep('idle');
      }
    } catch {
      setDeleteError('Download failed — deletion blocked');
      setDeleteStep('idle');
    }
  };

  const executeDelete = async (bulk: boolean, ids: string[]) => {
    if (!deleteToken) return;
    setDeleteStep('deleting');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/feedback/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
        body: JSON.stringify(bulk ? { bulk: true, token: deleteToken } : { responseId: ids[0], token: deleteToken }),
      });
      if (res.ok) {
        const data = await res.json();
        // Remove from state
        setResponses((prev) => prev.filter((r) => !ids.includes(r.id)));
        setSelectedIds(new Set());
        if (selected && ids.includes(selected.id)) setSelected(null);
        setDeleteMode(false);
        setDeleteStep('idle');
        setDeleteToken(null);
      } else {
        const err = await res.json().catch(() => ({ error: 'Delete failed' }));
        setDeleteError(err.error || 'Failed to delete');
        setDeleteStep('confirming');
      }
    } catch {
      setDeleteError('Failed to delete');
      setDeleteStep('confirming');
    }
  };

  const exportCSV = async () => {
    setExporting(true);
    let query = supabase.from('feedback_responses').select('*, patient_visits(visit_number)').order('submitted_at', { ascending: false });
    if (search) query = query.or(`patient_name.ilike.%${search}%,patient_id.ilike.%${search}%`);
    if (deptFilter) query = query.eq('department_name_raw', deptFilter);
    if (langFilter) query = query.eq('language', langFilter);
    if (statusFilter) query = query.eq('status', statusFilter);
    if (ratingFilter) query = query.eq('overall_rating', parseInt(ratingFilter));
    if (visitCategoryFilter) query = query.eq('visit_category', visitCategoryFilter);
    if (takenByFilter) query = query.eq('taken_by_name', takenByFilter);
    if (fromDateFilter) query = query.gte('visit_from_date', fromDateFilter);

    const { data } = await query;
    if (!data) { setExporting(false); return; }

    const esc = (v: string | number | null | undefined) => {
      if (v == null) return '';
      const s = String(v);
      if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };

    const headers = ['Response No.','Patient ID','Patient Name','Department','Doctor','Visit Category','Visit Date','IPD No.','Age','Ward','Bed','Submitted','Overall Rating','NPS Score','Language','Status','Voice Note','Taken By'];
    const ipd = (r: Response) => r.visit_category === 'INPATIENT';
    const rows = data.map((r) => [
      esc(r.response_number), esc(r.patient_id), esc(r.patient_name),
      esc(r.department_name_raw), esc(r.doctor_name_raw), esc(r.visit_category),
      esc(r.visit_from_date || r.visit_date),
      esc(ipd(r) ? (r.patient_visits as unknown as { visit_number: string | null } | null)?.visit_number : ''), esc(r.patient_age), esc(ipd(r) ? r.ward_type : ''), esc(ipd(r) ? r.room_number : ''),
      esc(r.submitted_at),
      esc(r.overall_rating), esc(r.recommendation_score),
      esc(r.language), esc(r.status), esc(r.has_voice_note ? 'Yes' : 'No'),
      esc(r.taken_by_name),
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `avron-responses-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click(); URL.revokeObjectURL(url);
    setExporting(false);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const clearFilters = () => { setSearch(''); setDeptFilter(''); setLangFilter(''); setStatusFilter(''); setRatingFilter(''); setVisitCategoryFilter(''); setTakenByFilter(''); setFromDateFilter(''); setPage(0); };
  const hasFilters = search || deptFilter || langFilter || statusFilter || ratingFilter || visitCategoryFilter || takenByFilter || fromDateFilter;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === responses.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(responses.map((r) => r.id)));
    }
  };

  const RatingStars = ({ v }: { v: number | null }) => {
    if (!v) return <span className="text-gray-300 text-xs">—</span>;
    return <span className="text-amber-400">{'★'.repeat(v)}{'☆'.repeat(5 - v)}</span>;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">All Responses</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{total.toLocaleString()} total records</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {selectedIds.size > 0 && (
            <button onClick={bulkExportPDF} disabled={bulkExporting}
              className="flex-1 sm:flex-none justify-center flex items-center gap-2 bg-[#00AEEF] text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-[#0099D6] transition-all disabled:opacity-60">
              {bulkExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              Export {selectedIds.size} as PDF
            </button>
          )}
          {deleteMode && selectedIds.size > 0 && (
            <button onClick={() => requestDeletionToken(true, Array.from(selectedIds))}
              className="flex-1 sm:flex-none justify-center flex items-center gap-2 bg-[#ED1C24] text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-[#c51519] transition-all">
              <Trash2 className="w-4 h-4" /> Delete {selectedIds.size} Records
            </button>
          )}
          <button onClick={() => setDeleteMode(!deleteMode)}
            className={`flex-1 sm:flex-none justify-center flex items-center gap-2 border px-4 py-2 rounded-xl text-sm font-medium transition-all
              ${deleteMode ? 'border-[#ED1C24] text-[#ED1C24] bg-red-50' : 'border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 hover:border-[#ED1C24] hover:text-[#ED1C24]'}`}>
            <Trash2 className="w-4 h-4" /> {deleteMode ? 'Cancel Delete' : 'Delete Mode'}
          </button>
          <button onClick={exportCSV} disabled={exporting}
            className="flex-1 sm:flex-none justify-center flex items-center gap-2 bg-[#0B2345] dark:bg-white/10 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-[#0d2d58] transition-all disabled:opacity-60">
            <Download className="w-4 h-4" /> {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {/* Delete warning banner */}
      {deleteMode && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-[#ED1C24] flex-shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-semibold text-[#ED1C24]">Safe Deletion Mode Active</div>
            <div className="text-red-600 dark:text-red-400 mt-0.5">
              Select records, then click "Delete" to export them as PDF first, then authorize deletion with a single-use token.
              Records cannot be deleted without downloading first.
            </div>
          </div>
        </div>
      )}

      {deleteError && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-3 text-sm text-[#ED1C24] flex items-center justify-between">
          <span>{deleteError}</span>
          <button onClick={() => setDeleteError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Deletion confirmation dialog */}
      {deleteStep === 'confirming' && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center" onClick={() => setDeleteStep('idle')}>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 max-w-md w-full mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center">
                <Trash2 className="w-5 h-5 text-[#ED1C24]" />
              </div>
              <div>
                <h3 className="font-bold text-[#0B2345] dark:text-white">Confirm Deletion</h3>
                <p className="text-xs text-gray-500">PDF has been downloaded. Proceed with permanent deletion?</p>
              </div>
            </div>
            <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-3 text-xs text-amber-700 dark:text-amber-400 mb-4">
              This action cannot be undone. The feedback record, answers, and related data will be permanently removed.
            </div>
            <div className="flex gap-3">
              <button onClick={() => { setDeleteStep('idle'); setDeleteToken(null); }}
                className="flex-1 border border-[#DCE4EC] dark:border-white/10 text-gray-600 dark:text-gray-300 py-2.5 rounded-xl text-sm font-medium hover:bg-gray-50 dark:hover:bg-white/5">
                Cancel
              </button>
              <button onClick={() => executeDelete(selectedIds.size > 0, selectedIds.size > 0 ? Array.from(selectedIds) : (selected ? [selected.id] : []))}
                className="flex-1 bg-[#ED1C24] text-white py-2.5 rounded-xl text-sm font-medium hover:bg-[#c51519]">
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteStep === 'deleting' && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center">
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#00AEEF] animate-spin" />
            <span className="text-sm font-medium text-[#0B2345] dark:text-white">Deleting records...</span>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 shadow-sm flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder="Search patient name or ID..."
            className="w-full pl-9 pr-4 py-2.5 border border-[#DCE4EC] dark:border-white/10 rounded-xl text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
          />
        </div>
        <select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(0); }}
          className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
        </select>
        <select value={langFilter} onChange={(e) => { setLangFilter(e.target.value); setPage(0); }}
          className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Languages</option><option value="en">English</option><option value="hi">Hindi</option><option value="gu">Gujarati</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
          className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Status</option><option value="pending">Pending</option><option value="reviewed">Reviewed</option><option value="resolved">Resolved</option><option value="flagged">Flagged</option>
        </select>
        <select value={ratingFilter} onChange={(e) => { setRatingFilter(e.target.value); setPage(0); }}
          className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Ratings</option>{[5,4,3,2,1].map((r) => <option key={r} value={r}>{'★'.repeat(r)} ({r}/5)</option>)}
        </select>
        <select value={visitCategoryFilter} onChange={(e) => { setVisitCategoryFilter(e.target.value); setPage(0); }}
          className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All Visit Types</option><option value="OPD">OPD</option><option value="INPATIENT">Inpatient</option>
        </select>
        <input type="date" value={fromDateFilter} onChange={(e) => { setFromDateFilter(e.target.value); setPage(0); }} title="Visit from date" className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        <select value={takenByFilter} onChange={(e) => { setTakenByFilter(e.target.value); setPage(0); }}
          className="flex-1 min-w-[140px] border border-[#DCE4EC] dark:border-white/10 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">All staff</option>
          {staffNames.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        {hasFilters && <button onClick={clearFilters} className="flex items-center gap-1 text-sm text-gray-400 hover:text-[#ED1C24]"><X className="w-4 h-4" /> Clear</button>}
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="border-b border-[#DCE4EC] dark:border-white/10 bg-[#F5F7FA] dark:bg-white/5">
                {(deleteMode || selectedIds.size > 0) && (
                  <th className="px-4 py-3 w-10">
                    <input type="checkbox" checked={selectedIds.size === responses.length && responses.length > 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-[#DCE4EC] text-[#00AEEF] focus:ring-[#00AEEF]" />
                  </th>
                )}
                {['Patient','Dept / Doctor','Visit Period','Taken By','Rating','NPS','Lang','Status',''].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array(8).fill(0).map((_, i) => (
                  <tr key={i} className="border-b border-[#DCE4EC] dark:border-white/10">
                    {Array(deleteMode ? 10 : 9).fill(0).map((_, j) => (
                      <td key={j} className="px-4 py-3"><div className="h-4 bg-gray-100 dark:bg-white/10 rounded animate-pulse" /></td>
                    ))}
                  </tr>
                ))
              ) : responses.length === 0 ? (
                <tr><td colSpan={deleteMode ? 10 : 9} className="px-4 py-16 text-center text-gray-400">
                  No responses found. {hasFilters && <button onClick={clearFilters} className="text-[#00AEEF] underline ml-1">Clear filters</button>}
                </td></tr>
              ) : responses.map((r) => (
                <tr key={r.id} className={`border-b border-[#DCE4EC] dark:border-white/10 hover:bg-[#F5F7FA] dark:hover:bg-white/5 transition-colors ${selectedIds.has(r.id) ? 'bg-[#EBF5FB] dark:bg-[#00AEEF]/5' : ''}`}>
                  {(deleteMode || selectedIds.size > 0) && (
                    <td className="px-4 py-3">
                      <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleSelect(r.id)}
                        className="w-4 h-4 rounded border-[#DCE4EC] text-[#00AEEF] focus:ring-[#00AEEF]" />
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0B2345] dark:text-white">{r.patient_name}</div>
                    <div className="text-xs text-gray-400">{r.patient_id} · {r.response_number}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-gray-700 dark:text-gray-300">{r.department_name_raw || '—'}</div>
                    <div className="text-xs text-gray-400">{r.doctor_name_raw || '—'}</div>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                    <span className="font-medium">{r.visit_category === 'INPATIENT' ? 'IPD' : 'OPD'}</span>
                    <div className="text-xs text-gray-400">{r.visit_from_date || r.visit_date || '—'}</div>
                    <div className="text-xs text-gray-400">Submitted {format(new Date(r.submitted_at), 'MMM d, HH:mm')}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-400">{r.taken_by_name || '-'}</td>
                  <td className="px-4 py-3"><RatingStars v={r.overall_rating} /></td>
                  <td className="px-4 py-3">
                    {r.recommendation_score != null ? (
                      <span className={`font-semibold ${r.recommendation_score >= 9 ? 'text-[#16845B]' : r.recommendation_score >= 7 ? 'text-[#D97706]' : 'text-[#ED1C24]'}`}>
                        {r.recommendation_score}/10
                      </span>
                    ) : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-bold text-gray-500 bg-gray-100 dark:bg-white/10 px-2 py-0.5 rounded-full">{LANG_LABELS[r.language] || r.language}</span>
                    {r.has_voice_note && <Mic2 className="w-3.5 h-3.5 text-[#00AEEF] inline ml-2" />}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full border capitalize ${STATUS_COLORS[r.status] || STATUS_COLORS.pending}`}>{r.status}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => openDetail(r)} className="text-[#00AEEF] hover:text-[#0099D6] p-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all">
                        <Eye className="w-4 h-4" />
                      </button>
                      <button onClick={() => downloadPDF(r.id)} disabled={pdfLoading}
                        className="text-gray-400 hover:text-[#00AEEF] p-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all" title="Download PDF">
                        <FileText className="w-4 h-4" />
                      </button>
                      {deleteMode && (
                        <button onClick={() => { setSelected(r); requestDeletionToken(false, [r.id]); }}
                          className="text-gray-400 hover:text-[#ED1C24] p-1.5 rounded-lg hover:bg-red-50 transition-all" title="Delete this record">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-[#DCE4EC] dark:border-white/10">
            <span className="text-xs text-gray-500">
              Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total}
            </span>
            <div className="flex gap-2">
              <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                className="p-1.5 rounded-lg border border-[#DCE4EC] dark:border-white/10 text-gray-500 hover:border-[#00AEEF] hover:text-[#00AEEF] disabled:opacity-40">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm text-gray-600 dark:text-gray-400 px-2 py-1">{page + 1} / {totalPages}</span>
              <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                className="p-1.5 rounded-lg border border-[#DCE4EC] dark:border-white/10 text-gray-500 hover:border-[#00AEEF] hover:text-[#00AEEF] disabled:opacity-40">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Panel */}
      {selected && (
        <div className="fixed inset-0 bg-black/40 z-50 flex justify-end" onClick={() => setSelected(null)}>
          <div className="bg-white dark:bg-[#0F2035] w-full max-w-xl h-full overflow-y-auto shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-6 border-b border-[#DCE4EC] dark:border-white/10 sticky top-0 bg-white dark:bg-[#0F2035] z-10">
              <div>
                <h2 className="font-bold text-[#0B2345] dark:text-white text-lg">{selected.patient_name}</h2>
                <p className="text-xs text-gray-400">{selected.response_number}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => downloadPDF(selected.id)} disabled={pdfLoading}
                  className="text-gray-400 hover:text-[#00AEEF] p-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all" title="Download PDF">
                  {pdfLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
                </button>
                <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-[#ED1C24] p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 flex-1 space-y-5">
              {/* Patient info */}
              <div className="bg-[#F5F7FA] dark:bg-white/5 rounded-2xl p-4 grid grid-cols-2 gap-3">
                {[
                  ['Patient ID', selected.patient_id],
                  ['Department', selected.department_name_raw || '—'],
                  ['Doctor', selected.doctor_name_raw || '—'],
                  [selected.visit_category === 'INPATIENT' ? 'Admission Date' : 'Visit Date', selected.visit_from_date || selected.visit_date || '—'],
                  ['Language', LANG_LABELS[selected.language] || selected.language],
                  ['Submitted', format(new Date(selected.submitted_at), 'MMM d, yyyy HH:mm')],
                  ['Collected by', collectedBy || (selected.submitted_by ? 'Staff' : 'Kiosk')],
                  [t.en.feedbackTakenBy, selected.taken_by_name || '—'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="text-xs text-gray-400">{k}</div>
                    <div className="text-sm font-semibold text-[#0B2345] dark:text-white">{v}</div>
                  </div>
                ))}
              </div>

              {/* Scores */}
              <div className="flex gap-4">
                <div className="flex-1 bg-amber-50 dark:bg-amber-900/20 rounded-2xl p-4 text-center">
                  <div className="text-2xl font-bold text-amber-600">{selected.overall_rating ? `${selected.overall_rating}/5` : '—'}</div>
                  <div className="text-xs text-amber-500 mt-1">Satisfaction</div>
                </div>
                <div className="flex-1 bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-2xl p-4 text-center">
                  <div className="text-2xl font-bold text-[#00AEEF]">{selected.recommendation_score != null ? `${selected.recommendation_score}/10` : '—'}</div>
                  <div className="text-xs text-[#00AEEF] mt-1">NPS Score</div>
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase mb-2 block">Update Status</label>
                <div className="flex gap-2 flex-wrap">
                  {(['pending','reviewed','resolved','flagged'] as const).map((s) => (
                    <button key={s} onClick={() => updateStatus(selected.id, s)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border capitalize transition-all
                        ${selected.status === s ? STATUS_COLORS[s] + ' border-current' : 'border-[#DCE4EC] dark:border-white/10 text-gray-500 hover:border-gray-400'}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status History */}
              {statusHistory.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-[#0B2345] dark:text-white mb-3 flex items-center gap-2">
                    <History className="w-4 h-4 text-gray-400" /> Status History
                  </h3>
                  <div className="space-y-2">
                    {statusHistory.map((h, i) => (
                      <div key={h.id} className="flex items-center gap-3 text-xs">
                        <div className="w-2 h-2 rounded-full bg-[#00AEEF] flex-shrink-0" />
                        <div className="flex-1">
                          <span className="text-gray-500 capitalize">{h.old_status || 'new'}</span>
                          <span className="text-gray-300 mx-1">→</span>
                          <span className="font-semibold text-[#0B2345] dark:text-white capitalize">{h.new_status}</span>
                          <span className="text-gray-400 ml-2">by {h.changed_by_name}</span>
                        </div>
                        <span className="text-gray-400 whitespace-nowrap">{format(new Date(h.changed_at), 'MMM d, HH:mm')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Answers */}
              <div>
                <h3 className="text-sm font-bold text-[#0B2345] dark:text-white mb-3">Responses</h3>
                <div className="space-y-3">
                  {selectedAnswers.map((a) => (
                    <div key={a.id} className="bg-[#F5F7FA] dark:bg-white/5 rounded-xl p-4">
                      <div className="text-xs text-gray-500 mb-1">{a.question_snapshot?.text_en}</div>
                      {a.is_na ? (
                        <span className="text-xs text-gray-400 italic">Not applicable</span>
                      ) : a.rating_value != null ? (
                        <div className="text-base font-semibold text-[#0B2345] dark:text-white">
                          {a.question_snapshot?.type === 'scale' ? `${a.rating_value}/10` : `${a.rating_value}/5 ${'★'.repeat(a.rating_value)}`}
                        </div>
                      ) : a.answer_value ? (
                        <p className="text-sm text-gray-700 dark:text-gray-300">{a.answer_value}</p>
                      ) : (
                        <span className="text-xs text-gray-300">—</span>
                      )}
                      {selectedAttachments.filter((att) => att.question_id === a.question_id).map((att) => (
                        <div key={att.id} className="mt-3">
                          {att.url && att.file_type === 'image' && (
                            <a href={att.url} target="_blank" rel="noreferrer">
                              <img src={att.url} alt={att.file_name} className="max-h-48 rounded-lg border border-[#DCE4EC] dark:border-white/10" />
                            </a>
                          )}
                          {att.url && att.file_type === 'video' && (
                            <video src={att.url} controls preload="metadata" className="max-h-48 rounded-lg" />
                          )}
                          <div className="text-xs text-gray-400 mt-1">{att.file_name}</div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              {/* Comments */}
              <div>
                <h3 className="text-sm font-bold text-[#0B2345] dark:text-white mb-3 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-gray-400" /> Comments & Notes
                </h3>
                <div className="space-y-2 mb-3">
                  {comments.length === 0 ? (
                    <p className="text-xs text-gray-400 italic">No comments yet.</p>
                  ) : comments.map((c) => (
                    <div key={c.id} className="bg-[#F5F7FA] dark:bg-white/5 rounded-xl p-3">
                      <div className="flex items-center gap-2 mb-1">
                        {c.comment_type === 'audio' && <Mic2 className="w-3.5 h-3.5 text-[#00AEEF]" />}
                        {c.comment_type === 'image' && <ImageIcon className="w-3.5 h-3.5 text-[#00AEEF]" />}
                        {c.comment_type === 'text' && <MessageSquare className="w-3.5 h-3.5 text-gray-400" />}
                        <span className="text-xs font-semibold text-[#0B2345] dark:text-white">{c.author_name}</span>
                        <span className="text-xs text-gray-400">{format(new Date(c.created_at), 'MMM d, HH:mm')}</span>
                      </div>
                      {c.text_content && <p className="text-sm text-gray-700 dark:text-gray-300">{c.text_content}</p>}
                      {c.comment_type === 'audio' && c.attachment_id && (
                        <audio controls className="w-full mt-2 h-8"><source src={`/api/attachments/${c.attachment_id}`} /></audio>
                      )}
                      {c.comment_type === 'image' && c.attachment_id && (
                        <img src={`/api/attachments/${c.attachment_id}`} alt="Comment attachment" className="rounded-lg mt-2 max-h-48" />
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input value={newComment} onChange={(e) => setNewComment(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') addComment(); }}
                    placeholder="Add a comment..."
                    className="flex-1 border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
                  <button onClick={addComment} disabled={commentLoading || !newComment.trim()}
                    className="bg-[#00AEEF] text-white p-2.5 rounded-xl hover:bg-[#0099D6] transition-all disabled:opacity-40">
                    {commentLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Voice note indicator */}
              {selected.has_voice_note && (
                <div className="bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-2xl p-4 flex items-center gap-3">
                  <Mic2 className="w-5 h-5 text-[#00AEEF]" />
                  <div>
                    <div className="text-sm font-semibold text-[#0B2345] dark:text-white">Voice Note Available</div>
                    <a href={`/admin/voice-notes?response=${selected.id}`} className="text-xs text-[#00AEEF] hover:underline">Go to Voice Notes →</a>
                  </div>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="p-6 border-t border-[#DCE4EC] dark:border-white/10 space-y-2">
              <button onClick={() => downloadPDF(selected.id)} disabled={pdfLoading}
                className="w-full flex items-center justify-center gap-2 bg-[#00AEEF] text-white py-2.5 rounded-xl text-sm font-medium hover:bg-[#0099D6] transition-all disabled:opacity-60">
                {pdfLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                Download PDF
              </button>
              <button onClick={() => requestDeletionToken(false, [selected.id])}
                className="w-full flex items-center justify-center gap-2 border border-red-200 text-[#ED1C24] py-2.5 rounded-xl text-sm font-medium hover:bg-red-50 transition-all">
                <Trash2 className="w-4 h-4" /> Delete Record (Export First)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
