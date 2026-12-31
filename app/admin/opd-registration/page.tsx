'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import type { PatientInfo } from '@/components/tablet/types';
import { WARD_NAMES, ROOM_CLASSES } from '@/lib/wards';
import {
  Plus, Search, Loader2, AlertCircle, CheckCircle2, X,
  UserPlus, Eye, Pencil, PlayCircle, Clock, Users, CalendarDays,
  UserCheck, RotateCcw, FileText, Phone, BedDouble,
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
  opd_visit_date: string | null;
  admission_date: string | null;
  discharge_date: string | null;
  ward_type: string | null;
  ward_class: string | null;
  room_number: string | null;
  mobile_number: string | null;
  age: string | null;
  is_archived: boolean;
  created_at: string;
  has_feedback: boolean;
  feedback_response_id: string | null;
  department_name: string | null;
  doctor_name: string | null;
  extra: Record<string, string> | null;
  source: string;
}

interface Department { id: string; name: string; }
interface Doctor { id: string; name: string; department_id: string | null; }

const VIEW_COLUMNS = 'id,uhid,patient_name,visit_number,patient_type,effective_department_id,department_id,doctor_id,opd_visit_date,admission_date,discharge_date,ward_type,ward_class,room_number,mobile_number,age,is_archived,created_at,has_feedback,feedback_response_id,extra,source';

export default function OpdRegistrationPage() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('OPD');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const pageSize = 20;
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [detailVisit, setDetailVisit] = useState<Visit | null>(null);
  const [stats, setStats] = useState({ total: 0, today: 0, newPatients: 0, followup: 0, pending: 0, completed: 0 });

  useEffect(() => {
    supabase.from('departments').select('id,name').eq('is_active', true).order('name').then(({ data }) => setDepartments(data || []));
    supabase.from('doctors').select('id,name,department_id').eq('is_active', true).order('name').then(({ data }) => setDoctors(data || []));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let query = supabase.from('patient_visits_with_status').select(VIEW_COLUMNS, { count: 'exact' });
      query = query.eq('is_archived', false);
      if (typeFilter) query = query.eq('patient_type', typeFilter);
      if (statusFilter === 'pending') query = query.eq('has_feedback', false);
      else if (statusFilter === 'completed') query = query.eq('has_feedback', true);
      if (deptFilter) query = query.eq('effective_department_id', deptFilter);
      const s = search.replace(/[,()%*\\]/g, ' ').trim();
      if (s) query = query.or(`uhid.ilike.%${s}%,patient_name.ilike.%${s}%,visit_number.ilike.%${s}%,mobile_number.ilike.%${s}%`);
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
      })));
      setTotal(count || 0);

      const today = new Date().toISOString().split('T')[0];
      const [totalRes, todayOpdRes, todayIpdRes, opdRes, ipdRes, pendingRes, completedRes] = await Promise.all([
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('is_archived', false),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('patient_type', 'OPD').eq('is_archived', false).eq('opd_visit_date', today),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('patient_type', 'IPD').eq('is_archived', false).eq('admission_date', today),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('patient_type', 'OPD').eq('is_archived', false),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('patient_type', 'IPD').eq('is_archived', false),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('is_archived', false).eq('has_feedback', false),
        supabase.from('patient_visits_with_status').select('id', { count: 'exact', head: true }).eq('is_archived', false).eq('has_feedback', true),
      ]);
      setStats({
        total: (totalRes.count || 0),
        today: (todayOpdRes.count || 0) + (todayIpdRes.count || 0),
        newPatients: opdRes.count || 0,
        followup: ipdRes.count || 0,
        pending: pendingRes.count || 0,
        completed: completedRes.count || 0,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load OPD patients.');
    } finally {
      setLoading(false);
    }
  }, [search, deptFilter, statusFilter, typeFilter, page]);

  useEffect(() => { load(); }, [load]);

  const totalPages = Math.ceil(total / pageSize);

  const startFeedback = (visit: Visit) => {
    const isIpd = visit.patient_type === 'IPD';
    const patient: PatientInfo = {
      patientId: visit.uhid,
      patientName: visit.patient_name,
      doctorId: visit.doctor_id || '',
      doctorName: visit.doctor_name || '',
      departmentId: visit.department_id || visit.effective_department_id || '',
      departmentName: visit.department_name || '',
      visitCategory: isIpd ? 'INPATIENT' : 'OPD',
      visitFromDate: isIpd ? (visit.admission_date || new Date().toISOString().split('T')[0]) : (visit.opd_visit_date || new Date().toISOString().split('T')[0]),
      age: visit.age || '',
      visitNumber: visit.visit_number || '',
      wardType: visit.ward_type || '',
      roomNumber: visit.room_number || '',
      lang: 'en',
      visitId: visit.id,
    };
    const session = { lang: 'en', startedAt: `admin-${Date.now()}`, patient };
    sessionStorage.setItem('avron_session', JSON.stringify(session));
    window.open('/tablet/identify', '_blank');
  };

  const statCards = [
    { label: 'Total Patients', value: stats.total, icon: Users, color: 'text-[#00AEEF]' },
    { label: "Today's Registrations", value: stats.today, icon: CalendarDays, color: 'text-[#0B2345] dark:text-white' },
    { label: 'Feedback Pending', value: stats.pending, icon: Clock, color: 'text-[#D97706]' },
    { label: 'Feedback Done', value: stats.completed, icon: CheckCircle2, color: 'text-[#16845B]' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Patient Registration</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Register OPD and IPD patients manually and manage feedback.</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm">
          <UserPlus className="w-4 h-4" /> Add Patient
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((s) => (
          <div key={s.label} className="bg-white dark:bg-[#0F2035] rounded-xl p-4 border border-[#DCE4EC] dark:border-white/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-2xl font-bold text-[#0B2345] dark:text-white">{s.value}</div>
                <div className="text-xs text-gray-400 mt-0.5">{s.label}</div>
              </div>
              <s.icon className={`w-6 h-6 ${s.color}`} />
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            placeholder="Search by name, UHID, OPD number, or mobile..."
            className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white" />
        </div>
        <select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="OPD">OPD Patients</option>
          <option value="IPD">IPD Patients</option>
          <option value="">All Patients</option>
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Feedback</option>
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
        </select>
        <select value={deptFilter} onChange={(e) => { setDeptFilter(e.target.value); setPage(0); }}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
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
          No OPD patients found. Register a new patient to get started.
        </div>
      ) : (
        <>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl border border-[#DCE4EC] dark:border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F5F7FA] dark:bg-white/5 text-left text-xs text-gray-500 dark:text-gray-400">
                    <th className="px-4 py-3 font-semibold">Patient Name</th>
                    <th className="px-4 py-3 font-semibold">OPD/IPD No.</th>
                    <th className="px-4 py-3 font-semibold">UHID</th>
                    <th className="px-4 py-3 font-semibold">Mobile</th>
                    <th className="px-4 py-3 font-semibold">Department</th>
                    <th className="px-4 py-3 font-semibold">Visit Date</th>
                    <th className="px-4 py-3 font-semibold">Feedback</th>
                    <th className="px-4 py-3 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visits.map((v) => (
                    <tr key={v.id} className="border-t border-[#DCE4EC] dark:border-white/10 hover:bg-[#F5F7FA]/50 dark:hover:bg-white/5">
                      <td className="px-4 py-3 font-medium text-[#0B2345] dark:text-white">{v.patient_name}</td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-300"><span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EBF5FB] text-[#087CC1] dark:bg-[#00AEEF]/10 mr-1.5">{v.patient_type}</span>{v.visit_number}</td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600 dark:text-gray-300">{v.uhid}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{v.mobile_number || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{v.department_name || '—'}</td>
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{v.patient_type === 'IPD' ? (v.admission_date || '—') : (v.opd_visit_date || '—')}</td>
                      <td className="px-4 py-3">
                        {v.has_feedback ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#16845B] bg-emerald-50 dark:bg-emerald-900/20 px-2 py-1 rounded-lg">
                            <CheckCircle2 className="w-3 h-3" /> Completed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D97706] bg-amber-50 dark:bg-amber-900/20 px-2 py-1 rounded-lg">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={() => setDetailVisit(v)} title="View" className="p-1.5 rounded-lg text-gray-400 hover:text-[#00AEEF] hover:bg-[#EBF5FB] dark:hover:bg-[#00AEEF]/10">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button onClick={() => { setEditingVisit(v); setShowEdit(true); }} title="Edit" className="p-1.5 rounded-lg text-gray-400 hover:text-[#00AEEF] hover:bg-[#EBF5FB] dark:hover:bg-[#00AEEF]/10">
                            <Pencil className="w-4 h-4" />
                          </button>
                          {!v.has_feedback && (
                            <button onClick={() => startFeedback(v)} title="Start Feedback" className="p-1.5 rounded-lg text-gray-400 hover:text-[#16845B] hover:bg-emerald-50 dark:hover:bg-emerald-900/20">
                              <PlayCircle className="w-4 h-4" />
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

          {totalPages > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-xs text-gray-400">Page {page + 1} of {totalPages} ({total} patients)</p>
              <div className="flex gap-2">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE4EC] dark:border-white/10 text-sm disabled:opacity-40 text-[#0B2345] dark:text-white">Prev</button>
                <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE4EC] dark:border-white/10 text-sm disabled:opacity-40 text-[#0B2345] dark:text-white">Next</button>
              </div>
            </div>
          )}
        </>
      )}

      {showForm && (
        <RegistrationForm
          departments={departments}
          doctors={doctors}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); load(); }}
        />
      )}

      {showEdit && editingVisit && (
        <EditForm visit={editingVisit} departments={departments} doctors={doctors}
          onClose={() => { setShowEdit(false); setEditingVisit(null); }}
          onSaved={() => { setShowEdit(false); setEditingVisit(null); load(); }}
        />
      )}

      {detailVisit && (
        <DetailModal visit={detailVisit} onClose={() => setDetailVisit(null)} onStartFeedback={() => { setDetailVisit(null); startFeedback(detailVisit); }} />
      )}
    </div>
  );
}

function generateOpdNumber(): string {
  const d = new Date();
  const y = d.getFullYear().toString().slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `OPD${y}${m}${day}${rand}`;
}

function generateUhid(): string {
  const rand = Math.floor(Math.random() * 1000000).toString().padStart(6, '0');
  return `UH${rand}`;
}

function generateIpdNumber(): string {
  const d = new Date();
  const y = d.getFullYear().toString().slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `IPD${y}${m}${day}${rand}`;
}

function RegistrationForm({ departments, doctors, onClose, onSaved }: {
  departments: Department[];
  doctors: Doctor[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [patientType, setPatientType] = useState<'OPD' | 'IPD'>('OPD');
  const [form, setForm] = useState({
    patientName: '', uhid: '', age: '', dob: '', gender: '', mobile: '', altMobile: '',
    visitDate: new Date().toISOString().split('T')[0], departmentId: '', doctorId: '',
    visitType: 'New Visit', patientCategory: 'New', tokenNumber: '', remarks: '',
    address: '', city: '', reference: '',
    admissionDate: new Date().toISOString().split('T')[0], dischargeDate: '',
    wardName: '', roomClass: '', admissionNumber: '',
    caseNumber: '', admissionTime: '', ac: '', pc: '', admissionType: '', corpInfo: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [duplicates, setDuplicates] = useState<Visit[]>([]);
  const [checking, setChecking] = useState(false);
  const [showDuplicates, setShowDuplicates] = useState(false);

  const filteredDoctors = form.departmentId ? doctors.filter((d) => !d.department_id || d.department_id === form.departmentId) : doctors;

  const checkDuplicates = async () => {
    setChecking(true);
    setDuplicates([]);
    setShowDuplicates(false);
    try {
      let query = supabase.from('patient_visits_with_status').select(VIEW_COLUMNS).eq('patient_type', 'OPD').eq('is_archived', false);
      const conditions: string[] = [];
      if (form.uhid.trim()) conditions.push(`uhid.ilike.%${form.uhid.trim()}%`);
      if (form.mobile.trim()) conditions.push(`mobile_number.ilike.%${form.mobile.trim()}%`);
      if (form.patientName.trim()) conditions.push(`patient_name.ilike.%${form.patientName.trim()}%`);
      if (conditions.length > 0) {
        query = query.or(conditions.join(','));
        const { data } = await query.limit(5);
        if (data && data.length > 0) {
          setDuplicates(data as Visit[]);
          setShowDuplicates(true);
        }
      }
    } catch { /* ignore */ }
    setChecking(false);
  };

  const save = async () => {
    if (!form.patientName.trim()) { setError('Patient name is required.'); return; }
    if (!form.departmentId) { setError('Department is required.'); return; }
    if (!form.doctorId) { setError('Consulting doctor is required.'); return; }
    if (!form.mobile.trim()) { setError('Mobile number is required.'); return; }
    if (patientType === 'IPD' && !form.wardName) { setError('Ward name is required for IPD admission.'); return; }

    setSaving(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const manualIpdNo = patientType === 'IPD' ? form.admissionNumber.trim() : '';
      if (manualIpdNo) {
        const { data: existing, error: lookupError } = await supabase.from('patient_visits')
          .select('id').eq('visit_number', manualIpdNo).limit(1);
        if (lookupError) throw lookupError;
        if (existing && existing.length > 0) {
          setError(`IPD number ${manualIpdNo} is already in use.`);
          setSaving(false);
          return;
        }
      }
      const visitNumber = patientType === 'OPD' ? generateOpdNumber() : (manualIpdNo || generateIpdNumber());
      const uhid = form.uhid.trim() || generateUhid();

      const { error: insertError } = await supabase.from('patient_visits').insert({
        uhid,
        patient_name: form.patientName.trim(),
        visit_number: visitNumber,
        patient_type: patientType,
        department_id: form.departmentId,
        doctor_id: form.doctorId,
        opd_visit_date: patientType === 'OPD' ? form.visitDate : null,
        admission_date: patientType === 'IPD' ? form.admissionDate : null,
        discharge_date: patientType === 'IPD' && form.dischargeDate ? form.dischargeDate : null,
        ward_type: patientType === 'IPD' ? (form.wardName || null) : null,
        ward_class: patientType === 'IPD' ? (form.roomClass || null) : null,
        room_number: null,
        mobile_number: form.mobile.trim() || null,
        age: form.age.trim() || null,
        source: 'manual',
        is_archived: false,
        extra: {
          dob: form.dob || null,
          gender: form.gender || null,
          alt_mobile: form.altMobile || null,
          visit_type: patientType === 'OPD' ? form.visitType : null,
          patient_category: patientType === 'OPD' ? form.patientCategory : null,
          token_number: form.tokenNumber || null,
          remarks: form.remarks || null,
          address: form.address || null,
          city: form.city || null,
          reference: form.reference || null,
          case_number: patientType === 'IPD' ? (form.caseNumber.trim() || null) : null,
          admission_time: patientType === 'IPD' ? (form.admissionTime || null) : null,
          ac: patientType === 'IPD' ? (form.ac.trim() || null) : null,
          pc: patientType === 'IPD' ? (form.pc.trim() || null) : null,
          admission_type: patientType === 'IPD' ? (form.admissionType.trim() || null) : null,
          corp_info: patientType === 'IPD' ? (form.corpInfo.trim() || null) : null,
          registered_by: session?.user.id,
          registered_by_name: session?.user.email,
        },
      });
      if (insertError) throw insertError;

      await supabase.from('audit_logs').insert({
        table_name: 'patient_visits',
        action: 'patient_registered_manually',
        record_id: visitNumber,
        changed_by: session?.user.id,
        changed_by_name: session?.user.email || '',
        new_value: { uhid, patient_name: form.patientName, visit_number: visitNumber, patient_type: patientType, source: 'manual' },
      });

      setSuccess(`Patient registered successfully. ${patientType} Number: ${visitNumber}`);
      setTimeout(() => onSaved(), 1500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to register patient.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-xl max-w-2xl w-full my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-[#DCE4EC] dark:border-white/10 sticky top-0 bg-white dark:bg-[#0F2035] z-10">
          <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Register {patientType === 'OPD' ? 'OPD' : 'IPD'} Patient</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-6">
          <div className="flex gap-2">
            {(['OPD', 'IPD'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setPatientType(t)}
                className={`flex-1 py-2.5 rounded-xl text-sm font-semibold transition-all ${patientType === t ? 'bg-[#00AEEF] text-white shadow-sm' : 'border border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-300'}`}>
                {t === 'OPD' ? 'OPD (Outpatient)' : 'IPD (Inpatient)'}
              </button>
            ))}
          </div>

          <FormSection title="Patient Information">
            <FormField label="Patient Full Name *" value={form.patientName} onChange={(v) => setForm((f) => ({ ...f, patientName: v }))} />
            <FormField label="UHID (auto if blank)" value={form.uhid} onChange={(v) => setForm((f) => ({ ...f, uhid: v }))} placeholder="Auto-generated" />
            <FormField label="Age" value={form.age} onChange={(v) => setForm((f) => ({ ...f, age: v }))} type="number" />
            <FormField label="Date of Birth" value={form.dob} onChange={(v) => setForm((f) => ({ ...f, dob: v }))} type="date" />
            <SelectField label="Gender" value={form.gender} onChange={(v) => setForm((f) => ({ ...f, gender: v }))} options={['Male', 'Female', 'Other']} />
            <FormField label="Mobile Number *" value={form.mobile} onChange={(v) => setForm((f) => ({ ...f, mobile: v }))} type="tel" />
            <FormField label="Alt. Mobile" value={form.altMobile} onChange={(v) => setForm((f) => ({ ...f, altMobile: v }))} type="tel" />
          </FormSection>

          {patientType === 'OPD' ? (
            <FormSection title="Visit Information">
              <FormField label="Visit Date" value={form.visitDate} onChange={(v) => setForm((f) => ({ ...f, visitDate: v }))} type="date" />
              <SelectField label="OPD Department *" value={form.departmentId} onChange={(v) => setForm((f) => ({ ...f, departmentId: v, doctorId: '' }))} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField label="Consulting Doctor *" value={form.doctorId} onChange={(v) => setForm((f) => ({ ...f, doctorId: v }))} options={filteredDoctors.map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField label="Visit Type" value={form.visitType} onChange={(v) => setForm((f) => ({ ...f, visitType: v }))} options={['New Visit', 'Follow-up', 'Emergency', 'Referral']} />
              <SelectField label="Patient Category" value={form.patientCategory} onChange={(v) => setForm((f) => ({ ...f, patientCategory: v }))} options={['New', 'Follow-up']} />
              <FormField label="Token Number" value={form.tokenNumber} onChange={(v) => setForm((f) => ({ ...f, tokenNumber: v }))} />
              <FormField label="Visit Remarks" value={form.remarks} onChange={(v) => setForm((f) => ({ ...f, remarks: v }))} fullWidth />
            </FormSection>
          ) : (
            <FormSection title="Admission Information">
              <FormField label="Admission Date *" value={form.admissionDate} onChange={(v) => setForm((f) => ({ ...f, admissionDate: v }))} type="date" />
              <SelectField label="Department *" value={form.departmentId} onChange={(v) => setForm((f) => ({ ...f, departmentId: v, doctorId: '' }))} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField label="Consulting Doctor *" value={form.doctorId} onChange={(v) => setForm((f) => ({ ...f, doctorId: v }))} options={filteredDoctors.map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField label="Ward Name *" value={form.wardName} onChange={(v) => setForm((f) => ({ ...f, wardName: v }))} options={WARD_NAMES.map((w) => ({ value: w, label: w }))} />
              <FormField label="Admission Time" value={form.admissionTime} onChange={(v) => setForm((f) => ({ ...f, admissionTime: v }))} type="time" />
              <FormField label="IPD No. (auto if blank)" value={form.admissionNumber} onChange={(v) => setForm((f) => ({ ...f, admissionNumber: v }))} placeholder="Auto-generated" />
              <FormField label="Case #" value={form.caseNumber} onChange={(v) => setForm((f) => ({ ...f, caseNumber: v }))} />
              <SelectField label="Room Class" value={form.roomClass} onChange={(v) => setForm((f) => ({ ...f, roomClass: v }))} options={ROOM_CLASSES.map((c) => ({ value: c, label: c }))} />
              <FormField label="Type" value={form.admissionType} onChange={(v) => setForm((f) => ({ ...f, admissionType: v }))} />
              <FormField label="AC" value={form.ac} onChange={(v) => setForm((f) => ({ ...f, ac: v }))} />
              <FormField label="PC" value={form.pc} onChange={(v) => setForm((f) => ({ ...f, pc: v }))} />
              <FormField label="Corp. Info" value={form.corpInfo} onChange={(v) => setForm((f) => ({ ...f, corpInfo: v }))} fullWidth />
              <FormField label="Discharge Date" value={form.dischargeDate} onChange={(v) => setForm((f) => ({ ...f, dischargeDate: v }))} type="date" />
            </FormSection>
          )}

          <FormSection title="Additional Information">
            <FormField label="Address" value={form.address} onChange={(v) => setForm((f) => ({ ...f, address: v }))} fullWidth />
            <FormField label="City" value={form.city} onChange={(v) => setForm((f) => ({ ...f, city: v }))} />
            <FormField label="Patient Reference" value={form.reference} onChange={(v) => setForm((f) => ({ ...f, reference: v }))} />
          </FormSection>

          {showDuplicates && duplicates.length > 0 && (
            <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-4 border border-amber-200 dark:border-amber-800">
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400 mb-2">Possible duplicate patients found:</p>
              <div className="space-y-2">
                {duplicates.map((d) => (
                  <div key={d.id} className="flex items-center justify-between text-xs bg-white dark:bg-[#0F2035] rounded-lg px-3 py-2">
                    <div>
                      <span className="font-semibold text-[#0B2345] dark:text-white">{d.patient_name}</span>
                      <span className="text-gray-400 ml-2">UHID: {d.uhid} · OPD: {d.visit_number} · Mobile: {d.mobile_number || '—'}</span>
                    </div>
                    <button onClick={() => { setShowDuplicates(false); onClose(); }} className="text-[#00AEEF] font-medium">Use existing</button>
                  </div>
                ))}
              </div>
              <button onClick={() => setShowDuplicates(false)} className="text-xs text-amber-600 dark:text-amber-400 underline mt-2">Continue with new registration</button>
            </div>
          )}

          {error && <div className="flex items-center gap-2 text-[#ED1C24] text-sm"><AlertCircle className="w-4 h-4" /> {error}</div>}
          {success && <div className="flex items-center gap-2 text-[#16845B] bg-emerald-50 dark:bg-emerald-900/20 rounded-xl px-4 py-3 text-sm font-medium"><CheckCircle2 className="w-4 h-4" /> {success}</div>}

          <div className="flex gap-3">
            <button onClick={checkDuplicates} disabled={checking}
              className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-300 px-5 py-2.5 rounded-xl text-sm hover:border-[#00AEEF] transition-all">
              {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Check Duplicates
            </button>
            <button onClick={save} disabled={saving}
              className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Register Patient
            </button>
            <button onClick={onClose} className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 px-5 py-2.5 rounded-xl text-sm hover:border-[#ED1C24] hover:text-[#ED1C24] transition-all">
              <X className="w-4 h-4" /> Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function EditForm({ visit, departments, doctors, onClose, onSaved }: {
  visit: Visit;
  departments: Department[];
  doctors: Doctor[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const extra = visit.extra || {};
  const [form, setForm] = useState({
    patientName: visit.patient_name, mobile: visit.mobile_number || '', age: visit.age || '',
    departmentId: visit.department_id || '', doctorId: visit.doctor_id || '',
    visitDate: visit.opd_visit_date || '', gender: extra.gender || '',
    address: extra.address || '', city: extra.city || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!form.patientName.trim()) { setError('Patient name is required.'); return; }
    setSaving(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { error: updateError } = await supabase.from('patient_visits').update({
        patient_name: form.patientName.trim(),
        mobile_number: form.mobile.trim() || null,
        age: form.age.trim() || null,
        department_id: form.departmentId || null,
        doctor_id: form.doctorId || null,
        opd_visit_date: form.visitDate || null,
        extra: { ...extra, gender: form.gender || null, address: form.address || null, city: form.city || null },
      }).eq('id', visit.id);
      if (updateError) throw updateError;

      await supabase.from('audit_logs').insert({
        table_name: 'patient_visits', action: 'patient_record_updated',
        record_id: visit.id, changed_by: session?.user.id, changed_by_name: session?.user.email || '',
        old_value: { patient_name: visit.patient_name, mobile: visit.mobile_number },
        new_value: { patient_name: form.patientName, mobile: form.mobile },
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update patient.');
    } finally {
      setSaving(false);
    }
  };

  const filteredDoctors = form.departmentId ? doctors.filter((d) => !d.department_id || d.department_id === form.departmentId) : doctors;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-xl max-w-xl w-full my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-[#DCE4EC] dark:border-white/10">
          <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Edit Patient</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          <FormField label="Patient Name *" value={form.patientName} onChange={(v) => setForm((f) => ({ ...f, patientName: v }))} />
          <FormField label="Mobile" value={form.mobile} onChange={(v) => setForm((f) => ({ ...f, mobile: v }))} type="tel" />
          <FormField label="Age" value={form.age} onChange={(v) => setForm((f) => ({ ...f, age: v }))} />
          <SelectField label="Department" value={form.departmentId} onChange={(v) => setForm((f) => ({ ...f, departmentId: v, doctorId: '' }))} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
          <SelectField label="Doctor" value={form.doctorId} onChange={(v) => setForm((f) => ({ ...f, doctorId: v }))} options={filteredDoctors.map((d) => ({ value: d.id, label: d.name }))} />
          <FormField label="Visit Date" value={form.visitDate} onChange={(v) => setForm((f) => ({ ...f, visitDate: v }))} type="date" />
          {error && <div className="flex items-center gap-2 text-[#ED1C24] text-sm"><AlertCircle className="w-4 h-4" /> {error}</div>}
          <div className="flex gap-3">
            <button onClick={save} disabled={saving} className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Save Changes
            </button>
            <button onClick={onClose} className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 px-5 py-2.5 rounded-xl text-sm">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailModal({ visit, onClose, onStartFeedback }: { visit: Visit; onClose: () => void; onStartFeedback: () => void }) {
  const extra = visit.extra || {};
  const isIpd = visit.patient_type === 'IPD';
  const extraRows: [string, string][] = isIpd ? [
      ['Admission Date', visit.admission_date || '—'],
      ['Discharge Date', visit.discharge_date || '—'],
      ['Case #', extra.case_number || '—'],
      ['Admission Time', extra.admission_time || '—'],
      ['Ward', visit.ward_type || '—'],
      ['Class', visit.ward_class || '—'],
      ['Room / Bed', visit.room_number || '—'],
      ['Type', extra.admission_type || '—'],
      ['AC', extra.ac || '—'],
      ['PC', extra.pc || '—'],
      ['Corp. Info', extra.corp_info || '—'],
      ['Admission Status', visit.discharge_date ? 'Discharged' : 'Admitted'],
    ] : [
      ['Visit Date', visit.opd_visit_date || '—'], ['Visit Type', extra.visit_type || '—'],
      ['Patient Category', extra.patient_category || '—'], ['Token Number', extra.token_number || '—'],
    ];
  const rows: [string, string][] = [
    ['UHID', visit.uhid], [isIpd ? 'IPD Number' : 'OPD Number', visit.visit_number], ['Patient Name', visit.patient_name],
    ['Age', visit.age || '—'], ['Gender', extra.gender || '—'], ['Mobile', visit.mobile_number || '—'],
    ['Department', visit.department_name || '—'], ['Doctor', visit.doctor_name || '—'],
    ...extraRows,
    ['Address', extra.address || '—'], ['City', extra.city || '—'],
    ['Feedback Status', visit.has_feedback ? 'Completed' : 'Pending'],
    ['Registration Source', visit.source || 'import'],
  ];
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-xl max-w-lg w-full max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-[#DCE4EC] dark:border-white/10">
          <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Patient Details</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-[#DCE4EC] dark:border-white/10 pb-2">
              <span className="text-sm text-gray-500 dark:text-gray-400">{label}</span>
              <span className="text-sm font-medium text-[#0B2345] dark:text-white text-right max-w-[60%] break-words">{value}</span>
            </div>
          ))}
          {!visit.has_feedback && (
            <button onClick={onStartFeedback} className="w-full mt-4 flex items-center justify-center gap-2 bg-[#16845B] hover:bg-[#127050] text-white font-semibold py-3 rounded-xl text-sm transition-all">
              <PlayCircle className="w-4 h-4" /> Start Feedback
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-bold text-[#0B2345] dark:text-white mb-3">{title}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{children}</div>
    </div>
  );
}

function FormField({ label, value, onChange, type = 'text', placeholder, fullWidth }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; fullWidth?: boolean;
}) {
  return (
    <div className={fullWidth ? 'sm:col-span-2' : ''}>
      <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">{label}</label>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
    </div>
  );
}

function SelectField({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: (string | { value: string; label: string })[];
}) {
  return (
    <div>
      <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
        <option value="">Select...</option>
        {options.map((o) => {
          const val = typeof o === 'string' ? o : o.value;
          const lbl = typeof o === 'string' ? o : o.label;
          return <option key={val} value={val}>{lbl}</option>;
        })}
      </select>
    </div>
  );
}
