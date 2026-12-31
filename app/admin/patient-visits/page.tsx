'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import type { PatientInfo } from '@/components/tablet/types';
import type { Lang } from '@/lib/translations';
import { DeveloperCredit } from '@/components/developer-credit';
import {
  Search, Loader2, AlertCircle, Eye, Archive, ChevronLeft, ChevronRight,
  CheckCircle2, Clock, PlayCircle, FileText, Languages,
} from 'lucide-react';

interface Visit {
  id: string;
  uhid: string;
  patient_name: string;
  visit_number: string;
  patient_type: string;
  effective_department_id: string | null;
  department_id: string | null;
  doctor_id: string | null;
  admission_date: string | null;
  opd_visit_date: string | null;
  mobile_number: string | null;
  age: string | null;
  ward_type: string | null;
  ward_class: string | null;
  room_number: string | null;
  extra: Record<string, string> | null;
  is_archived: boolean;
  created_at: string;
  has_feedback: boolean;
  feedback_response_id: string | null;
  department_name: string | null;
  doctor_name: string | null;
  feedback_status: 'pending' | 'completed';
}

const VIEW_COLUMNS = 'id,uhid,patient_name,visit_number,patient_type,effective_department_id,department_id,doctor_id,admission_date,opd_visit_date,mobile_number,age,ward_type,ward_class,room_number,extra,is_archived,created_at,has_feedback,feedback_response_id';

export default function PatientVisitsPage() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; name: string }[]>([]);
  const [doctorFilter, setDoctorFilter] = useState('');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const pageSize = 25;
  const [detailVisit, setDetailVisit] = useState<Visit | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [langVisit, setLangVisit] = useState<Visit | null>(null);
  const [stats, setStats] = useState({ total: 0, pending: 0, completed: 0 });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let query = supabase.from('patient_visits_with_status').select(VIEW_COLUMNS, { count: 'exact' });

      // Server-side filters (before range) so paging and counts are correct
      query = query.eq('is_archived', statusFilter === 'archived');
      if (statusFilter === 'pending') query = query.eq('has_feedback', false);
      else if (statusFilter === 'completed') query = query.eq('has_feedback', true);
      if (typeFilter) query = query.eq('patient_type', typeFilter);
      if (deptFilter) query = query.eq('effective_department_id', deptFilter);
      if (doctorFilter) query = query.eq('doctor_id', doctorFilter);

      const s = search.replace(/[,()%*\\]/g, ' ').trim();
      if (s) query = query.or(`uhid.ilike.%${s}%,patient_name.ilike.%${s}%,visit_number.ilike.%${s}%`);

      query = query.order('created_at', { ascending: false }).range(page * pageSize, (page + 1) * pageSize - 1);
      const { data, count, error: err } = await query;
      if (err) throw err;
      const rows = data || [];

      const deptIds = Array.from(new Set(rows.map((v) => v.effective_department_id).filter(Boolean))) as string[];
      const docIds = Array.from(new Set(rows.map((v) => v.doctor_id).filter(Boolean))) as string[];

      const [deptRes, docRes] = await Promise.all([
        deptIds.length ? supabase.from('departments').select('id,name').in('id', deptIds) : Promise.resolve({ data: [] }),
        docIds.length ? supabase.from('doctors').select('id,name').in('id', docIds) : Promise.resolve({ data: [] }),
      ]);
      const deptMap = new Map((deptRes.data || []).map((d) => [d.id, d.name]));
      const docMap = new Map((docRes.data || []).map((d) => [d.id, d.name]));

      setVisits(rows.map((v) => ({
        ...v,
        extra: (v.extra as Record<string, string> | null) || null,
        department_name: v.effective_department_id ? deptMap.get(v.effective_department_id) || null : null,
        doctor_name: v.doctor_id ? docMap.get(v.doctor_id) || null : null,
        feedback_status: v.has_feedback ? 'completed' as const : 'pending' as const,
      })));

      const [totalRes, completedRes, pendingRes] = await Promise.all([
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('is_archived', false),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('is_archived', false).eq('has_feedback', true),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('is_archived', false).eq('has_feedback', false),
      ]);
      setStats({
        total: totalRes.count || 0,
        pending: pendingRes.count || 0,
        completed: completedRes.count || 0,
      });

      setTotal(count || 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load patient visits.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, deptFilter, doctorFilter, statusFilter, page]);

  useEffect(() => {
    supabase.from('departments').select('id,name').eq('is_active', true).order('name').then(({ data }) => setDepartments(data || []));
    supabase.from('doctors').select('id,name').eq('is_active', true).order('name').then(({ data }) => setDoctors(data || []));
  }, []);

  useEffect(() => { load(); }, [load]);

  const startFeedback = (visit: Visit, lang: Lang = 'en') => {
    const isIpd = visit.patient_type === 'IPD';
    const patient: PatientInfo = {
      patientId: visit.uhid,
      patientName: visit.patient_name,
      doctorId: visit.doctor_id || '',
      doctorName: visit.doctor_name || '',
      departmentId: visit.effective_department_id || '',
      departmentName: visit.department_name || '',
      visitCategory: isIpd ? 'INPATIENT' : 'OPD',
      visitFromDate: isIpd ? visit.admission_date || '' : visit.opd_visit_date || '',
      age: visit.age || '',
      visitNumber: visit.visit_number || '',
      wardType: visit.ward_type || '',
      roomNumber: visit.room_number || '',
      lang,
      visitId: visit.id,
    };
    const session = {
      lang,
      startedAt: `admin-${Date.now()}`,
      patient,
    };
    sessionStorage.setItem('avron_session', JSON.stringify(session));
    window.open('/tablet/identify', '_blank');
  };

  const archiveVisit = async (visit: Visit) => {
    setArchiving(true);
    const { data: { session } } = await supabase.auth.getSession();
    const { count } = await supabase.from('feedback_responses').select('id', { count: 'exact', head: true }).eq('patient_visit_id', visit.id);
    if (count && count > 0) {
      await supabase.from('patient_visits').update({ is_archived: true }).eq('id', visit.id);
      await supabase.from('audit_logs').insert({
        table_name: 'patient_visits', action: 'patient_record_archived',
        record_id: visit.id, changed_by: session?.user.id,
        changed_by_name: session?.user.email || '',
        new_value: { reason: 'Has linked feedback, archived instead of deleted' },
      });
    } else {
      await supabase.from('patient_visits').delete().eq('id', visit.id);
      await supabase.from('audit_logs').insert({
        table_name: 'patient_visits', action: 'delete',
        record_id: visit.id, changed_by: session?.user.id,
        changed_by_name: session?.user.email || '',
        old_value: { uhid: visit.uhid, visit_number: visit.visit_number },
      });
    }
    setArchiving(false);
    setDetailVisit(null);
    load();
  };

  const totalPages = Math.ceil(total / pageSize);

  const dateLabel = (v: Visit) => {
    if (v.patient_type === 'IPD') {
      const base = v.admission_date || '—';
      const time = v.extra?.admission_time;
      return time ? `${base} ${time}` : base;
    }
    return v.opd_visit_date || '—';
  };

  const wardBedLabel = (v: Visit) => [v.ward_type, v.room_number].filter(Boolean).join(' · ') || '-';

  const detailRows: [string, string][] = detailVisit ? [
    [detailVisit.patient_type === 'IPD' ? 'Case # / UHID' : 'UHID', detailVisit.uhid],
    ['Patient', detailVisit.patient_name],
    [detailVisit.patient_type === 'IPD' ? 'IPD No.' : 'Visit Number', detailVisit.visit_number],
    ['Type', detailVisit.patient_type],
    ['Department', detailVisit.department_name || '—'],
    ['Doctor', detailVisit.doctor_name || '—'],
    ['Admission Date', detailVisit.admission_date
      ? (detailVisit.extra?.admission_time ? `${detailVisit.admission_date} ${detailVisit.extra.admission_time}` : detailVisit.admission_date)
      : '—'],
    ['Age', detailVisit.age || '—'],
    ['Ward', detailVisit.ward_type || '—'],
    ['Class', detailVisit.ward_class || '—'],
    ['Bed', detailVisit.room_number || '—'],
    ...(detailVisit.patient_type !== 'IPD' ? [['OPD Visit Date', detailVisit.opd_visit_date || '—'] as [string, string]] : []),
    ['Mobile', detailVisit.mobile_number || '—'],
    ['Feedback', detailVisit.feedback_status === 'completed' ? 'Completed' : 'Pending'],
    ...(detailVisit.patient_type === 'IPD' ? [
      ...(detailVisit.extra?.ac ? [['AC', detailVisit.extra.ac] as [string, string]] : []),
      ...(detailVisit.extra?.pc ? [['PC', detailVisit.extra.pc] as [string, string]] : []),
      ...(detailVisit.extra?.type ? [['Payer Type', detailVisit.extra.type] as [string, string]] : []),
      ...(detailVisit.extra?.corp_info ? [['Corp. Info', detailVisit.extra.corp_info] as [string, string]] : []),
    ] : []),
  ] : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Patient Visits</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Manage imported patient visits and start feedback collection.</p>
        </div>
        {/* Stats badges */}
        <div className="flex gap-3">
          <div className="bg-white dark:bg-[#0F2035] rounded-xl px-4 py-2 border border-[#DCE4EC] dark:border-white/10 text-center">
            <div className="text-lg font-bold text-[#D97706]">{stats.pending}</div>
            <div className="text-xs text-gray-400">Pending</div>
          </div>
          <div className="bg-white dark:bg-[#0F2035] rounded-xl px-4 py-2 border border-[#DCE4EC] dark:border-white/10 text-center">
            <div className="text-lg font-bold text-[#16845B]">{stats.completed}</div>
            <div className="text-xs text-gray-400">Completed</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder="Search Case # / UHID, name, or IPD / visit number..."
            className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white"
          />
        </div>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Feedback</option>
          <option value="pending">Pending Feedback</option>
          <option value="completed">Completed Feedback</option>
          <option value="archived">Archived</option>
        </select>
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Types</option>
          <option value="OPD">OPD</option>
          <option value="IPD">IPD</option>
        </select>
        <select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={doctorFilter} onChange={(e) => { setDoctorFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Doctors</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#00AEEF] animate-spin" /></div>
      ) : visits.length === 0 ? (
        <div className="text-center py-12 text-gray-400 text-sm">
          <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          {statusFilter === 'pending' ? 'No pending feedback. Import patient visits to get started.' : 'No patient visits found. Import visits from the Visit Import page.'}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden lg:block bg-white dark:bg-[#0F2035] rounded-2xl border border-[#DCE4EC] dark:border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F5F7FA] dark:bg-white/5 text-left text-xs text-gray-500 dark:text-gray-400">
                    <th className="px-4 py-3 font-semibold">Case # / UHID</th>
                    <th className="px-4 py-3 font-semibold">Patient</th>
                    <th className="px-4 py-3 font-semibold">IPD / Visit #</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Ward / Bed</th>
                    <th className="px-4 py-3 font-semibold">Department</th>
                    <th className="px-4 py-3 font-semibold">Doctor</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Feedback</th>
                    <th className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visits.map((v) => (
                    <tr key={v.id} className="border-t border-[#DCE4EC] dark:border-white/5 hover:bg-gray-50 dark:hover:bg-white/5">
                      <td className="px-4 py-3 font-mono text-xs">{v.uhid}</td>
                      <td className="px-4 py-3 truncate max-w-[120px]">{v.patient_name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{v.visit_number}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${v.patient_type === 'OPD' ? 'bg-[#EBF5FB] text-[#087CC1]' : 'bg-[#FEF3C7] text-[#92400E]'}`}>{v.patient_type}</span>
                      </td>
                      <td className="px-4 py-3 text-xs">{wardBedLabel(v)}</td>
                      <td className="px-4 py-3 text-xs">{v.department_name || '—'}</td>
                      <td className="px-4 py-3 text-xs">{v.doctor_name || '—'}</td>
                      <td className="px-4 py-3 text-xs">{dateLabel(v)}</td>
                      <td className="px-4 py-3">
                        {v.feedback_status === 'completed' ? (
                          <span className="flex items-center gap-1 text-xs font-semibold text-[#16845B]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-xs font-semibold text-[#D97706]">
                            <Clock className="w-3.5 h-3.5" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <button onClick={() => setDetailVisit(v)} className="text-gray-400 hover:text-[#00AEEF] text-xs font-semibold">
                            <Eye className="w-4 h-4 inline" />
                          </button>
                          {v.feedback_status === 'pending' && !v.is_archived && (
                            <button onClick={() => setLangVisit(v)}
                              className="flex items-center gap-1 text-[#00AEEF] hover:text-[#0099D6] text-xs font-semibold">
                              <PlayCircle className="w-4 h-4" /> Start Feedback
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="lg:hidden space-y-3">
            {visits.map((v) => (
              <div key={v.id} className="bg-white dark:bg-[#0F2035] rounded-xl p-4 border border-[#DCE4EC] dark:border-white/10">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#0B2345] dark:text-white truncate">{v.patient_name}</div>
                    <div className="font-mono text-xs text-gray-400">{v.uhid} · {v.visit_number}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${v.patient_type === 'OPD' ? 'bg-[#EBF5FB] text-[#087CC1]' : 'bg-[#FEF3C7] text-[#92400E]'}`}>{v.patient_type}</span>
                    {v.feedback_status === 'completed' ? (
                      <span className="flex items-center gap-1 text-xs font-semibold text-[#16845B]"><CheckCircle2 className="w-3 h-3" /></span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-semibold text-[#D97706]"><Clock className="w-3 h-3" /></span>
                    )}
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-gray-500">
                  <div>Dept: {v.department_name || '—'}</div>
                  <div>Doctor: {v.doctor_name || '—'}</div>
                  <div>Ward/Bed: {wardBedLabel(v)}</div>
                  <div>Date: {dateLabel(v)}</div>
                  <div>Feedback: {v.feedback_status === 'completed' ? 'Completed' : 'Pending'}</div>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <button onClick={() => setDetailVisit(v)} className="text-gray-400 text-xs font-semibold">View details →</button>
                  {v.feedback_status === 'pending' && !v.is_archived && (
                    <button onClick={() => setLangVisit(v)} className="flex items-center gap-1 text-[#00AEEF] text-xs font-semibold">
                      <PlayCircle className="w-3.5 h-3.5" /> Start Feedback
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-xs text-gray-400">Page {page + 1} of {totalPages}</p>
              <div className="flex gap-2">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                  className="p-2 rounded-lg border border-[#DCE4EC] dark:border-white/10 disabled:opacity-40">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="p-2 rounded-lg border border-[#DCE4EC] dark:border-white/10 disabled:opacity-40">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Language picker modal before starting feedback for an imported patient */}
      {langVisit && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setLangVisit(null)}>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-2xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 mb-2">
              <Languages className="w-5 h-5 text-[#00AEEF]" />
              <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Select feedback language</h2>
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
              Choose the language for {langVisit.patient_name}&apos;s feedback session. Questions, buttons and messages will all use this language.
            </p>
            <div className="space-y-2">
              {([
                { lang: 'en' as const, label: 'English', native: 'English' },
                { lang: 'hi' as const, label: 'Hindi', native: 'हिंदी' },
                { lang: 'gu' as const, label: 'Gujarati', native: 'ગુજરાતી' },
              ]).map(({ lang, label, native }) => (
                <button key={lang} onClick={() => { const v = langVisit; setLangVisit(null); startFeedback(v, lang); }}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 border-[#DCE4EC] dark:border-white/10 text-[#0B2345] dark:text-white font-semibold hover:border-[#00AEEF] hover:bg-[#EBF5FB] dark:hover:bg-[#00AEEF]/10 transition-all">
                  <span>{label}</span>
                  <span className="text-gray-400">{native}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <DeveloperCredit />

      {/* Detail modal */}
      {detailVisit && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setDetailVisit(null)}>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Visit Details</h2>
              <div className="flex items-center gap-2">
                {detailVisit.feedback_status === 'completed' && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-[#16845B] bg-emerald-50 dark:bg-emerald-900/20 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" /> Feedback Done
                  </span>
                )}
                {detailVisit.is_archived && <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">Archived</span>}
              </div>
            </div>
            <div className="space-y-2 text-sm">
              {detailRows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-gray-100 dark:border-white/5 pb-1">
                  <span className="text-gray-500 shrink-0">{label}</span>
                  <span className="font-medium text-[#0B2345] dark:text-white text-right break-all">{value}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              {detailVisit.feedback_status === 'pending' && !detailVisit.is_archived && (
                <button
                  onClick={() => { setLangVisit(detailVisit); setDetailVisit(null); }}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#00AEEF] text-white text-sm font-semibold hover:bg-[#0099D6]"
                >
                  <PlayCircle className="w-4 h-4" /> Start Feedback
                </button>
              )}
              <button
                onClick={() => archiveVisit(detailVisit)}
                disabled={archiving}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-50 dark:bg-red-900/20 text-[#ED1C24] text-sm font-semibold hover:bg-red-100 disabled:opacity-60"
              >
                {archiving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
                {detailVisit.feedback_status === 'completed' ? 'Archive' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
