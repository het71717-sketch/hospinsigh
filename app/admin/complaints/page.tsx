'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Loader2, AlertCircle, Search, Filter, ChevronDown, ChevronUp,
  UserPlus, MessageSquareWarning, Clock, CheckCircle2, XCircle,
  FileText, Save, RotateCcw,
} from 'lucide-react';

interface Complaint {
  id: string;
  description: string;
  category: string | null;
  complaint_category: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  assigned_name: string | null;
  assigned_department_id: string | null;
  assigned_department_name: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  resolution_notes: string | null;
  investigation_notes: string | null;
  reported_at: string | null;
  reported_by_name: string | null;
  patient_visit_id: string | null;
  created_at: string;
  updated_at: string;
  patient_name: string | null;
  department_name: string | null;
}

interface StaffMember { id: string; full_name: string; role: string; }

const STATUS_OPTS = ['open', 'assigned', 'in_progress', 'resolved', 'closed'] as const;
const STATUS_LABELS: Record<string, string> = {
  open: 'New', assigned: 'Assigned', in_progress: 'In Progress', resolved: 'Resolved', closed: 'Closed',
};
const STATUS_COLORS: Record<string, string> = {
  open: 'bg-gray-100 text-gray-600', assigned: 'bg-[#EBF5FB] text-[#087CC1]',
  in_progress: 'bg-[#FEF3C7] text-[#92400E]', resolved: 'bg-emerald-50 text-[#16845B]',
  closed: 'bg-[#F5F7FA] text-gray-500',
};
const PRIORITY_OPTS = ['low', 'normal', 'high', 'urgent', 'critical'] as const;
const PRIORITY_COLORS: Record<string, string> = {
  low: 'bg-gray-100 text-gray-500', normal: 'bg-blue-50 text-blue-600',
  high: 'bg-orange-50 text-[#D97706]', urgent: 'bg-red-50 text-[#ED1C24]',
  critical: 'bg-red-100 text-[#ED1C24] border border-red-300',
};
const PRIORITY_LABELS: Record<string, string> = {
  low: 'Low', normal: 'Medium', high: 'High', urgent: 'High', critical: 'Critical',
};
const COMPLAINT_CATEGORIES = [
  'Wait Time', 'Staff Behavior', 'Cleanliness', 'Billing', 'Medical Care',
  'Facilities', 'Food Services', 'Discharge Process', 'Communication', 'Other',
];

export default function ComplaintsPage() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [currentUserId, setCurrentUserId] = useState('');
  const [currentUserRole, setCurrentUserRole] = useState('');
  const [statusHistory, setStatusHistory] = useState<Record<string, unknown[]>>({});

  // Stats
  const [stats, setStats] = useState({ total: 0, open: 0, inProgress: 0, resolved: 0, avgResolutionHours: 0 });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { data: prof } = await supabase.from('profiles').select('id,role').eq('id', session.user.id).maybeSingle();
        if (prof) { setCurrentUserId(prof.id); setCurrentUserRole(prof.role); }
      }

      const [compRes, staffRes, deptRes] = await Promise.all([
        supabase.from('complaints').select(`
          id,description,category,complaint_category,status,priority,assigned_to,resolved_at,closed_at,
          resolution_notes,investigation_notes,reported_at,reported_by_name,patient_visit_id,
          assigned_department_id,created_at,updated_at,
          feedback_responses(patient_name,department_name_raw)
        `).order('created_at', { ascending: false }),
        supabase.from('profiles').select('id,full_name,role').eq('is_active', true).order('full_name'),
        supabase.from('departments').select('id,name').eq('is_active', true).order('name'),
      ]);

      if (compRes.error) throw compRes.error;

      const staffMap = new Map((staffRes.data || []).map((s) => [s.id, s]));
      const deptMap = new Map((deptRes.data || []).map((d) => [d.id, d.name]));
      setDepartments(deptRes.data || []);
      const mapped: Complaint[] = (compRes.data || []).map((c) => {
        const fr = c.feedback_responses as unknown as { patient_name: string; department_name_raw: string } | null;
        const assigned = c.assigned_to ? staffMap.get(c.assigned_to) : null;
        return {
          id: c.id, description: c.description, category: c.category,
          complaint_category: c.complaint_category,
          status: c.status, priority: c.priority, assigned_to: c.assigned_to,
          assigned_name: assigned ? assigned.full_name : null,
          assigned_department_id: c.assigned_department_id,
          assigned_department_name: c.assigned_department_id ? deptMap.get(c.assigned_department_id) || null : null,
          resolved_at: c.resolved_at, closed_at: c.closed_at,
          resolution_notes: c.resolution_notes, investigation_notes: c.investigation_notes,
          reported_at: c.reported_at, reported_by_name: c.reported_by_name,
          patient_visit_id: c.patient_visit_id,
          created_at: c.created_at, updated_at: c.updated_at,
          patient_name: fr?.patient_name || null, department_name: fr?.department_name_raw || null,
        };
      });
      setComplaints(mapped);
      setStaff(staffRes.data || []);

      // Calculate stats
      const resolved = mapped.filter((c) => c.status === 'resolved' || c.status === 'closed');
      const avgMs = resolved.length > 0
        ? resolved.reduce((sum, c) => {
            const resolvedAt = new Date(c.resolved_at || c.closed_at || c.updated_at).getTime();
            return sum + (resolvedAt - new Date(c.created_at).getTime());
          }, 0) / resolved.length
        : 0;
      setStats({
        total: mapped.length,
        open: mapped.filter((c) => c.status === 'open').length,
        inProgress: mapped.filter((c) => c.status === 'assigned' || c.status === 'in_progress').length,
        resolved: resolved.length,
        avgResolutionHours: Math.round(avgMs / (1000 * 60 * 60) * 10) / 10,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = complaints.filter((c) => {
    if (statusFilter && c.status !== statusFilter) return false;
    if (priorityFilter && c.priority !== priorityFilter) return false;
    if (deptFilter && c.assigned_department_id !== deptFilter && c.department_name !== deptFilter) return false;
    if (categoryFilter && c.complaint_category !== categoryFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return c.description.toLowerCase().includes(s) || c.patient_name?.toLowerCase().includes(s) || c.id.includes(s);
    }
    return true;
  });

  const logStatus = async (complaintId: string, oldStatus: string, newStatus: string, notes?: string) => {
    const { data: { session } } = await supabase.auth.getSession();
    const { data: prof } = await supabase.from('profiles').select('full_name').eq('id', session?.user.id || '').maybeSingle();
    await supabase.rpc('log_complaint_status', {
      p_complaint_id: complaintId, p_old_status: oldStatus, p_new_status: newStatus,
      p_changed_by: session?.user.id || null, p_changed_by_name: prof?.full_name || '',
      p_notes: notes || null,
    });
    await supabase.from('audit_logs').insert({
      table_name: 'complaints', action: 'complaint_status_changed', record_id: complaintId,
      changed_by: session?.user.id, changed_by_name: prof?.full_name || '',
      old_value: { status: oldStatus }, new_value: { status: newStatus },
    });
  };

  const updateStatus = async (id: string, newStatus: string, resolutionNotes?: string, investigationNotes?: string) => {
    setUpdating(true);
    const comp = complaints.find((c) => c.id === id);
    if (!comp) return;
    const updates: Record<string, unknown> = { status: newStatus, updated_at: new Date().toISOString() };
    if (resolutionNotes !== undefined) updates.resolution_notes = resolutionNotes;
    if (investigationNotes !== undefined) updates.investigation_notes = investigationNotes;
    if (newStatus === 'resolved' && !comp.resolved_at) { updates.resolved_at = new Date().toISOString(); }
    if (newStatus === 'closed' && !comp.closed_at) { updates.closed_at = new Date().toISOString(); }

    if (newStatus === 'resolved' && (!resolutionNotes && !comp.resolution_notes)) {
      alert('Resolution notes are required before resolving a complaint.');
      setUpdating(false);
      return;
    }

    await supabase.from('complaints').update(updates).eq('id', id);
    await logStatus(id, comp.status, newStatus, resolutionNotes);
    setUpdating(false);
    load();
  };

  const assignComplaint = async (id: string, staffId: string) => {
    setUpdating(true);
    const comp = complaints.find((c) => c.id === id);
    if (!comp) return;
    const updates: Record<string, unknown> = { assigned_to: staffId, updated_at: new Date().toISOString() };
    if (comp.status === 'open') updates.status = 'assigned';
    if (comp.status === 'open' && !comp.assigned_to) updates.assigned_at = new Date().toISOString();
    await supabase.from('complaints').update(updates).eq('id', id);
    await logStatus(id, comp.status, comp.status === 'open' ? 'assigned' : comp.status, 'Assigned to staff');
    const { data: { session } } = await supabase.auth.getSession();
    const { data: prof } = await supabase.from('profiles').select('full_name').eq('id', session?.user.id || '').maybeSingle();
    await supabase.from('audit_logs').insert({
      table_name: 'complaints', action: 'complaint_assigned', record_id: id,
      changed_by: session?.user.id, changed_by_name: prof?.full_name || '',
      new_value: { assigned_to: staffId },
    });
    setUpdating(false);
    load();
  };

  const loadHistory = async (complaintId: string) => {
    const { data } = await supabase.from('complaint_status_history')
      .select('old_status,new_status,changed_by_name,changed_at,notes')
      .eq('complaint_id', complaintId).order('changed_at', { ascending: false });
    setStatusHistory((prev) => ({ ...prev, [complaintId]: data || [] }));
  };

  const toggleExpand = (id: string) => {
    if (expanded === id) { setExpanded(null); return; }
    setExpanded(id);
    loadHistory(id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Complaint Management</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Track, assign, and resolve patient complaints across OPD and IPD.</p>
        </div>
        <button onClick={() => setShowRegister(true)}
          className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm">
          <UserPlus className="w-4 h-4" /> Register Complaint
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total', value: stats.total, icon: MessageSquareWarning, color: 'text-[#0B2345] dark:text-white' },
          { label: 'New / Open', value: stats.open, icon: Clock, color: 'text-gray-500' },
          { label: 'In Progress', value: stats.inProgress, icon: Loader2, color: 'text-[#D97706]' },
          { label: 'Resolved', value: stats.resolved, icon: CheckCircle2, color: 'text-[#16845B]' },
          { label: 'Avg Resolve', value: `${stats.avgResolutionHours}h`, icon: FileText, color: 'text-[#00AEEF]' },
        ].map((s) => (
          <div key={s.label} className="bg-white dark:bg-[#0F2035] rounded-xl p-3 border border-[#DCE4EC] dark:border-white/10">
            <s.icon className={`w-4 h-4 ${s.color} mb-1`} />
            <div className={`text-xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-xs text-gray-400">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search complaints..."
            className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Statuses</option>
          {STATUS_OPTS.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Priorities</option>
          {PRIORITY_OPTS.map((p) => <option key={p} value={p} className="capitalize">{PRIORITY_LABELS[p] || p}</option>)}
        </select>
        <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}
          className="border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white">
          <option value="">All Categories</option>
          {COMPLAINT_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
        </select>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 text-[#00AEEF] animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400 text-sm">No complaints match your filters.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((c) => (
            <div key={c.id} className="bg-white dark:bg-[#0F2035] rounded-xl border border-[#DCE4EC] dark:border-white/10 overflow-hidden">
              <button onClick={() => toggleExpand(c.id)}
                className="w-full flex items-start gap-3 p-4 text-left hover:bg-gray-50 dark:hover:bg-white/5">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[c.status]}`}>{STATUS_LABELS[c.status]}</span>
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full capitalize ${PRIORITY_COLORS[c.priority]}`}>{PRIORITY_LABELS[c.priority] || c.priority}</span>
                    {c.complaint_category && <span className="text-xs text-gray-400">{c.complaint_category}</span>}
                    {c.category && !c.complaint_category && <span className="text-xs text-gray-400">{c.category}</span>}
                  </div>
                  <p className="text-sm text-[#0B2345] dark:text-white truncate">{c.description}</p>
                  <div className="text-xs text-gray-400 mt-1 flex items-center gap-2 flex-wrap">
                    {c.patient_name && <span>Patient: {c.patient_name}</span>}
                    {c.department_name && <span>· Dept: {c.department_name}</span>}
                    {c.assigned_name && <span>· Assigned: {c.assigned_name}</span>}
                    {c.assigned_department_name && <span>· Dept: {c.assigned_department_name}</span>}
                    <span>· {new Date(c.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
                {expanded === c.id ? <ChevronUp className="w-5 h-5 text-gray-400 shrink-0" /> : <ChevronDown className="w-5 h-5 text-gray-400 shrink-0" />}
              </button>

              {expanded === c.id && (
                <ComplaintDetail
                  complaint={c}
                  staff={staff}
                  currentUserId={currentUserId}
                  currentUserRole={currentUserRole}
                  updating={updating}
                  onAssign={assignComplaint}
                  onUpdateStatus={updateStatus}
                  history={statusHistory[c.id] || []}
                />
              )}
            </div>
          ))}
        </div>
      )}

      {showRegister && (
        <RegisterComplaintModal
          departments={departments}
          staff={staff}
          currentUserId={currentUserId}
          onClose={() => setShowRegister(false)}
          onSaved={() => { setShowRegister(false); load(); }}
        />
      )}
    </div>
  );
}

function RegisterComplaintModal({ departments, staff, currentUserId, onClose, onSaved }: {
  departments: { id: string; name: string }[];
  staff: StaffMember[];
  currentUserId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    description: '', complaintCategory: '', priority: 'normal',
    assignedDepartmentId: '', assignedTo: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!form.description.trim()) { setError('Complaint description is required.'); return; }
    setSaving(true);
    setError('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data: prof } = await supabase.from('profiles').select('full_name').eq('id', session?.user.id || '').maybeSingle();
      const { error: insertError } = await supabase.from('complaints').insert({
        description: form.description.trim(),
        complaint_category: form.complaintCategory || null,
        category: form.complaintCategory || null,
        priority: form.priority,
        status: form.assignedTo ? 'assigned' : 'open',
        assigned_department_id: form.assignedDepartmentId || null,
        assigned_to: form.assignedTo || null,
        assigned_at: form.assignedTo ? new Date().toISOString() : null,
        reported_by: session?.user.id,
        reported_by_name: prof?.full_name || '',
        reported_at: new Date().toISOString(),
        response_id: null,
      });
      if (insertError) throw insertError;
      await supabase.from('audit_logs').insert({
        table_name: 'complaints', action: 'complaint_created',
        changed_by: session?.user.id, changed_by_name: prof?.full_name || '',
        new_value: { description: form.description, category: form.complaintCategory, priority: form.priority },
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to register complaint.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
      <div className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-xl max-w-lg w-full max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-[#DCE4EC] dark:border-white/10">
          <h2 className="text-lg font-bold text-[#0B2345] dark:text-white">Register Complaint</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><XCircle className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Complaint Category</label>
            <select value={form.complaintCategory} onChange={(e) => setForm((f) => ({ ...f, complaintCategory: e.target.value }))}
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white">
              <option value="">Select category...</option>
              {COMPLAINT_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Description *</label>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={4} placeholder="Describe the complaint..."
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Priority</label>
            <select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white">
              {PRIORITY_OPTS.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p] || p}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Assigned Department</label>
            <select value={form.assignedDepartmentId} onChange={(e) => setForm((f) => ({ ...f, assignedDepartmentId: e.target.value, assignedTo: '' }))}
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white">
              <option value="">None</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Assigned Staff</label>
            <select value={form.assignedTo} onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white">
              <option value="">Unassigned</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
            </select>
          </div>
          {error && <div className="flex items-center gap-2 text-[#ED1C24] text-sm"><AlertCircle className="w-4 h-4" /> {error}</div>}
          <div className="flex gap-3">
            <button onClick={save} disabled={saving}
              className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm disabled:opacity-60">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Register Complaint
            </button>
            <button onClick={onClose} className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 px-5 py-2.5 rounded-xl text-sm">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ComplaintDetail({
  complaint: c, staff, currentUserId, currentUserRole, updating, onAssign, onUpdateStatus, history,
}: {
  complaint: Complaint;
  staff: StaffMember[];
  currentUserId: string;
  currentUserRole: string;
  updating: boolean;
  onAssign: (id: string, staffId: string) => void;
  onUpdateStatus: (id: string, status: string, resolutionNotes?: string, investigationNotes?: string) => void;
  history: unknown[];
}) {
  const [resolution, setResolution] = useState(c.resolution_notes || '');
  const [investigation, setInvestigation] = useState(c.investigation_notes || '');
  const canManage = currentUserRole === 'admin' || c.assigned_to === currentUserId;

  return (
    <div className="border-t border-[#DCE4EC] dark:border-white/10 p-4 space-y-4">
      {/* Assignment */}
      <div>
        <label className="block text-xs font-semibold text-gray-500 mb-1">Assigned To</label>
        <select
          value={c.assigned_to || ''}
          onChange={(e) => onAssign(c.id, e.target.value)}
          disabled={!canManage || updating}
          className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white disabled:opacity-60"
        >
          <option value="">Unassigned</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
        </select>
      </div>

      {/* Investigation Notes */}
      <div>
        <label className="block text-xs font-semibold text-gray-500 mb-1">Investigation Notes</label>
        <textarea value={investigation} onChange={(e) => setInvestigation(e.target.value)} disabled={!canManage || updating}
          rows={3} placeholder="Add investigation notes..."
          className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white disabled:opacity-60" />
        {canManage && (
          <button onClick={() => onUpdateStatus(c.id, c.status === 'open' ? 'in_progress' : c.status, undefined, investigation)}
            disabled={updating} className="mt-1 text-xs text-[#00AEEF] font-semibold flex items-center gap-1">
            <Save className="w-3 h-3" /> Save Investigation
          </button>
        )}
      </div>

      {/* Resolution Notes */}
      <div>
        <label className="block text-xs font-semibold text-gray-500 mb-1">Resolution Notes <span className="text-[#ED1C24]">*</span></label>
        <textarea value={resolution} onChange={(e) => setResolution(e.target.value)} disabled={!canManage || updating}
          rows={3} placeholder="Required before resolving..."
          className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white disabled:opacity-60" />
      </div>

      {/* Status Actions */}
      {canManage && (
        <div className="flex flex-wrap gap-2">
          {c.status !== 'in_progress' && (
            <button onClick={() => onUpdateStatus(c.id, 'in_progress')} disabled={updating}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FEF3C7] text-[#92400E] text-xs font-semibold hover:bg-amber-100 disabled:opacity-60">
              <Loader2 className="w-3 h-3" /> Start Progress
            </button>
          )}
          <button onClick={() => onUpdateStatus(c.id, 'resolved', resolution)} disabled={updating || (!resolution.trim() && !c.resolution_notes)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-[#16845B] text-xs font-semibold hover:bg-emerald-100 disabled:opacity-60">
            <CheckCircle2 className="w-3 h-3" /> Resolve
          </button>
          {c.status === 'resolved' && (
            <button onClick={() => onUpdateStatus(c.id, 'closed')} disabled={updating}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 text-xs font-semibold hover:bg-gray-200 disabled:opacity-60">
              <XCircle className="w-3 h-3" /> Close
            </button>
          )}
          {(c.status === 'resolved' || c.status === 'closed') && (
            <button onClick={() => onUpdateStatus(c.id, 'in_progress')} disabled={updating}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 text-[#D97706] text-xs font-semibold hover:bg-orange-100 disabled:opacity-60">
              <RotateCcw className="w-3 h-3" /> Reopen
            </button>
          )}
        </div>
      )}

      {/* Status History */}
      {history.length > 0 && (
        <div>
          <label className="block text-xs font-semibold text-gray-500 mb-1">Status History</label>
          <div className="space-y-1">
            {(history as Array<{ old_status: string | null; new_status: string; changed_by_name: string; changed_at: string; notes: string | null }>).map((h, i) => (
              <div key={i} className="text-xs text-gray-500 flex items-center gap-2">
                <span className="font-medium">{h.old_status ? STATUS_LABELS[h.old_status] || h.old_status : 'New'}</span>
                → <span className="font-medium">{STATUS_LABELS[h.new_status] || h.new_status}</span>
                by {h.changed_by_name || 'System'} · {new Date(h.changed_at).toLocaleString()}
                {h.notes && <span className="text-gray-400">— {h.notes}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}