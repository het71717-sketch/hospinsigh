'use client';

import { useState, useEffect, Fragment } from 'react';
import { supabase } from '@/lib/supabase';
import { Plus, Edit2, CheckCircle2, XCircle, Stethoscope, Save, X } from 'lucide-react';

interface Doctor {
  id: string;
  name: string;
  department_id: string | null;
  specialization: string | null;
  email: string | null;
  phone: string | null;
  employee_id: string | null;
  is_active: boolean;
  created_at: string;
}

interface Department { id: string; name: string; }

interface FormState {
  name: string;
  department_id: string;
  specialization: string;
  email: string;
  phone: string;
  employee_id: string;
  is_active: boolean;
}

const empty: FormState = { name: '', department_id: '', specialization: '', email: '', phone: '', employee_id: '', is_active: true };

export default function DoctorsPage() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<FormState>(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [filterDept, setFilterDept] = useState('all');
  const [search, setSearch] = useState('');

  useEffect(() => { loadAll(); }, []);

  const loadAll = async () => {
    setLoading(true);
    const [{ data: docs }, { data: depts }] = await Promise.all([
      supabase.from('doctors').select('*').order('name'),
      supabase.from('departments').select('id,name').eq('is_active', true).order('name'),
    ]);
    setDoctors(docs || []);
    setDepartments(depts || []);
    setLoading(false);
  };

  const startEdit = (d: Doctor) => {
    setEditing(d.id);
    setForm({ name: d.name, department_id: d.department_id || '', specialization: d.specialization || '', email: d.email || '', phone: d.phone || '', employee_id: d.employee_id || '', is_active: d.is_active });
    setShowAdd(false);
    setError('');
  };

  const cancelEdit = () => { setEditing(null); setShowAdd(false); setForm(empty); setError(''); };

  const save = async () => {
    if (!form.name.trim()) { setError('Doctor name is required.'); return; }
    setSaving(true);
    setError('');
    const payload = { name: form.name.trim(), department_id: form.department_id || null, specialization: form.specialization || null, email: form.email || null, phone: form.phone || null, employee_id: form.employee_id || null, is_active: form.is_active };
    if (editing) {
      const { error: e } = await supabase.from('doctors').update(payload).eq('id', editing);
      if (e) { setError(e.message); setSaving(false); return; }
    } else {
      const { error: e } = await supabase.from('doctors').insert(payload);
      if (e) { setError(e.message); setSaving(false); return; }
    }
    await loadAll();
    cancelEdit();
    setSaving(false);
  };

  const toggleActive = async (d: Doctor) => {
    await supabase.from('doctors').update({ is_active: !d.is_active }).eq('id', d.id);
    await loadAll();
  };

  const filtered = doctors.filter((d) => {
    const matchDept = filterDept === 'all' || d.department_id === filterDept;
    const matchSearch = !search || d.name.toLowerCase().includes(search.toLowerCase()) || (d.specialization || '').toLowerCase().includes(search.toLowerCase());
    return matchDept && matchSearch;
  });

  const deptName = (id: string | null) => departments.find((d) => d.id === id)?.name || '—';

  const FormFields = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Doctor Name *</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="Dr. Anil Sharma" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Department</label>
        <select value={form.department_id} onChange={(e) => setForm((f) => ({ ...f, department_id: e.target.value }))}
          className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">-- Select Department --</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Specialization</label>
        <input value={form.specialization} onChange={(e) => setForm((f) => ({ ...f, specialization: e.target.value }))}
          placeholder="e.g. Interventional Cardiology" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Employee ID</label>
        <input value={form.employee_id} onChange={(e) => setForm((f) => ({ ...f, employee_id: e.target.value }))}
          placeholder="e.g. DOC-001" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Work Email</label>
        <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          placeholder="dr.sharma@avronhospital.com" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Contact Number</label>
        <input type="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          placeholder="+91 98765 43210" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div className="flex items-center gap-3 pt-5">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} className="w-4 h-4 accent-[#00AEEF]" />
          <span className="text-sm font-medium text-[#0B2345] dark:text-white">Active</span>
        </label>
      </div>
      {error && <p className="sm:col-span-2 text-[#ED1C24] text-sm">{error}</p>}
      <div className="sm:col-span-2 flex gap-3">
        <button onClick={save} disabled={saving}
          className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all disabled:opacity-60">
          <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Doctor'}
        </button>
        <button onClick={cancelEdit} className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-400 px-5 py-2.5 rounded-xl text-sm hover:border-[#ED1C24] hover:text-[#ED1C24] transition-all">
          <X className="w-4 h-4" /> Cancel
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Doctors</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">{doctors.length} doctors configured</p>
        </div>
        {!showAdd && !editing && (
          <button onClick={() => { setShowAdd(true); setForm(empty); setError(''); }}
            className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm w-full sm:w-auto justify-center shrink-0 whitespace-nowrap">
            <Plus className="w-4 h-4" /> Add Doctor
          </button>
        )}
      </div>

      {showAdd && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm border-2 border-[#00AEEF]/30">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-4">New Doctor</h2>
          {FormFields()}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search doctors..."
          className="min-w-0 w-full flex-1 border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        <select value={filterDept} onChange={(e) => setFilterDept(e.target.value)}
          className="w-full sm:w-auto border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0F2035] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="all">All Departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array(5).fill(0).map((_, i) => (
            <div key={i} className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-white/10 rounded w-48 mb-2" />
              <div className="h-3 bg-gray-100 dark:bg-white/5 rounded w-32" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden md:block bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F5F7FA] dark:bg-[#0B1929]">
                <tr className="text-left text-xs text-gray-400 uppercase tracking-wide">
                  <th className="px-6 py-3 font-semibold">Doctor</th>
                  <th className="px-4 py-3 font-semibold hidden sm:table-cell">Department</th>
                  <th className="px-4 py-3 font-semibold hidden md:table-cell">Specialization</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE4EC] dark:divide-white/5">
                {filtered.map((d) => (
                  <Fragment key={d.id}>
                    <tr className={`hover:bg-[#F5F7FA]/50 dark:hover:bg-white/5 transition-colors ${editing === d.id ? 'bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : ''}`}>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center">
                            <Stethoscope className="w-4 h-4 text-[#16845B]" />
                          </div>
                          <span className="font-semibold text-[#0B2345] dark:text-white">{d.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-gray-500 dark:text-gray-400 hidden sm:table-cell">{deptName(d.department_id)}</td>
                      <td className="px-4 py-4 text-gray-500 dark:text-gray-400 hidden md:table-cell">{d.specialization || '—'}</td>
                      <td className="px-4 py-4">
                        <button onClick={() => toggleActive(d)} className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full transition-all ${d.is_active ? 'bg-emerald-50 text-[#16845B] hover:bg-red-50 hover:text-[#ED1C24]' : 'bg-red-50 text-[#ED1C24] hover:bg-emerald-50 hover:text-[#16845B]'}`}>
                          {d.is_active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                          {d.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <button onClick={() => editing === d.id ? cancelEdit() : startEdit(d)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#00AEEF] hover:text-[#0099D6] px-3 py-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all">
                          <Edit2 className="w-3.5 h-3.5" /> Edit
                        </button>
                      </td>
                    </tr>
                    {editing === d.id && (
                      <tr>
                        <td colSpan={5} className="px-6 pb-5 pt-1 bg-[#EBF5FB]/50 dark:bg-[#00AEEF]/5">
                          {FormFields()}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-400">
                      <Stethoscope className="w-10 h-10 mx-auto mb-2 opacity-30" />
                      <p>{search || filterDept !== 'all' ? 'No doctors match your filters.' : 'No doctors yet. Add your first doctor above.'}</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[#DCE4EC] dark:divide-white/10 bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm">
            {filtered.map((d) => (
              <Fragment key={d.id}>
                <div className="p-4">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                      <Stethoscope className="w-4 h-4 text-[#16845B]" />
                    </div>
                    <span className="font-semibold text-[#0B2345] dark:text-white flex-1 min-w-0 truncate">{d.name}</span>
                  </div>
                  <div className="text-xs text-gray-400 space-y-1 mb-3 pl-11">
                    <div>Dept: {deptName(d.department_id)}</div>
                    {d.specialization && <div>Spec: {d.specialization}</div>}
                  </div>
                  <div className="flex items-center gap-2 pl-11">
                    <button onClick={() => toggleActive(d)} className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-full ${d.is_active ? 'bg-emerald-50 text-[#16845B]' : 'bg-red-50 text-[#ED1C24]'}`}>
                      {d.is_active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {d.is_active ? 'Active' : 'Inactive'}
                    </button>
                    <button onClick={() => editing === d.id ? cancelEdit() : startEdit(d)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#00AEEF] px-3 py-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all min-h-[40px]">
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                  </div>
                </div>
                {editing === d.id && (
                  <div className="p-4 bg-[#EBF5FB]/50 dark:bg-[#00AEEF]/5">
                    {FormFields()}
                  </div>
                )}
              </Fragment>
            ))}
            {filtered.length === 0 && (
              <div className="p-12 text-center text-gray-400">
                <Stethoscope className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>{search || filterDept !== 'all' ? 'No doctors match your filters.' : 'No doctors yet.'}</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
