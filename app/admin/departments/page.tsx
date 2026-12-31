'use client';

import { useState, useEffect, Fragment } from 'react';
import { supabase } from '@/lib/supabase';
import { Plus, Edit2, CheckCircle2, XCircle, Building2, Save, X } from 'lucide-react';

interface Department {
  id: string;
  name: string;
  name_hi: string | null;
  name_gu: string | null;
  code: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

interface FormState {
  name: string;
  name_hi: string;
  name_gu: string;
  code: string;
  description: string;
  is_active: boolean;
}

const empty: FormState = { name: '', name_hi: '', name_gu: '', code: '', description: '', is_active: true };

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState<FormState>(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from('departments').select('*').order('name');
    setDepartments(data || []);
    setLoading(false);
  };

  const startEdit = (d: Department) => {
    setEditing(d.id);
    setForm({ name: d.name, name_hi: d.name_hi || '', name_gu: d.name_gu || '', code: d.code || '', description: d.description || '', is_active: d.is_active });
    setShowAdd(false);
    setError('');
  };

  const cancelEdit = () => { setEditing(null); setShowAdd(false); setForm(empty); setError(''); };

  const save = async () => {
    if (!form.name.trim()) { setError('Department name is required.'); return; }
    setSaving(true);
    setError('');
    const payload = { name: form.name.trim(), name_hi: form.name_hi || null, name_gu: form.name_gu || null, code: form.code || null, description: form.description || null, is_active: form.is_active };
    if (editing) {
      const { error: e } = await supabase.from('departments').update(payload).eq('id', editing);
      if (e) { setError(e.message); setSaving(false); return; }
    } else {
      const { error: e } = await supabase.from('departments').insert(payload);
      if (e) { setError(e.message); setSaving(false); return; }
    }
    await load();
    cancelEdit();
    setSaving(false);
  };

  const toggleActive = async (d: Department) => {
    await supabase.from('departments').update({ is_active: !d.is_active }).eq('id', d.id);
    await load();
  };

  const FormFields = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Department Name (English) *</label>
        <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="e.g. Cardiology" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Hindi Name</label>
        <input value={form.name_hi} onChange={(e) => setForm((f) => ({ ...f, name_hi: e.target.value }))}
          placeholder="हिंदी नाम" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Gujarati Name</label>
        <input value={form.name_gu} onChange={(e) => setForm((f) => ({ ...f, name_gu: e.target.value }))}
          placeholder="ગુજરાતી નામ" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Code</label>
        <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
          placeholder="e.g. CARD" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold text-[#0B2345] dark:text-white mb-1">Description</label>
        <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          placeholder="Brief description of the department..." rows={2}
          className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF] resize-none" />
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
          <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Department'}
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
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Departments</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">{departments.length} departments configured</p>
        </div>
        {!showAdd && !editing && (
          <button onClick={() => { setShowAdd(true); setForm(empty); setError(''); }}
            className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm w-full sm:w-auto justify-center shrink-0 whitespace-nowrap">
            <Plus className="w-4 h-4" /> Add Department
          </button>
        )}
      </div>

      {showAdd && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm border-2 border-[#00AEEF]/30">
          <h2 className="text-base font-bold text-[#0B2345] dark:text-white mb-4">New Department</h2>
          {FormFields()}
        </div>
      )}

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
                  <th className="px-6 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold hidden sm:table-cell">Hindi</th>
                  <th className="px-4 py-3 font-semibold hidden sm:table-cell">Gujarati</th>
                  <th className="px-4 py-3 font-semibold hidden md:table-cell">Code</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE4EC] dark:divide-white/5">
                {departments.map((d) => (
                  <Fragment key={d.id}>
                    <tr className={`hover:bg-[#F5F7FA]/50 dark:hover:bg-white/5 transition-colors ${editing === d.id ? 'bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : ''}`}>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-xl bg-[#EBF5FB] dark:bg-[#00AEEF]/10 flex items-center justify-center">
                            <Building2 className="w-4 h-4 text-[#00AEEF]" />
                          </div>
                          <span className="font-semibold text-[#0B2345] dark:text-white">{d.name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-gray-500 dark:text-gray-400 hidden sm:table-cell">{d.name_hi || '—'}</td>
                      <td className="px-4 py-4 text-gray-500 dark:text-gray-400 hidden sm:table-cell">{d.name_gu || '—'}</td>
                      <td className="px-4 py-4 hidden md:table-cell">
                        {d.code ? <span className="font-mono text-xs bg-[#F5F7FA] dark:bg-white/10 px-2 py-1 rounded-lg">{d.code}</span> : '—'}
                      </td>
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
                        <td colSpan={6} className="px-6 pb-5 pt-1 bg-[#EBF5FB]/50 dark:bg-[#00AEEF]/5">
                          {FormFields()}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {departments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-400">
                      <Building2 className="w-10 h-10 mx-auto mb-2 opacity-30" />
                      <p>No departments yet. Add your first department above.</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[#DCE4EC] dark:divide-white/10 bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm">
            {departments.map((d) => (
              <Fragment key={d.id}>
                <div className="p-4">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-8 h-8 rounded-xl bg-[#EBF5FB] dark:bg-[#00AEEF]/10 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4 text-[#00AEEF]" />
                    </div>
                    <span className="font-semibold text-[#0B2345] dark:text-white flex-1 min-w-0 truncate">{d.name}</span>
                  </div>
                  <div className="text-xs text-gray-400 space-y-1 mb-3 pl-11">
                    {d.name_hi && <div>HI: {d.name_hi}</div>}
                    {d.name_gu && <div>GU: {d.name_gu}</div>}
                    {d.code && <div>Code: <span className="font-mono bg-[#F5F7FA] dark:bg-white/10 px-2 py-0.5 rounded">{d.code}</span></div>}
                  </div>
                  <div className="flex items-center gap-2 pl-11">
                    <button onClick={() => toggleActive(d)} className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-full transition-all ${d.is_active ? 'bg-emerald-50 text-[#16845B]' : 'bg-red-50 text-[#ED1C24]'}`}>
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
            {departments.length === 0 && (
              <div className="p-12 text-center text-gray-400">
                <Building2 className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>No departments yet.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
