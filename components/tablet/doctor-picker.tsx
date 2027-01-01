'use client';

import { useMemo, useState } from 'react';
import { Stethoscope, PlusCircle, Loader2, Search, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Field } from './field';
import type { Doctor, TabletTr } from './types';

interface DoctorPickerProps {
  doctors: Doctor[];
  departmentId: string;
  value: string;
  error?: string;
  label: string;
  tr: TabletTr;
  onSelect: (doctor: Doctor | null) => void;
  onDoctorAdded: (doctor: Doctor) => void;
}

/** Case/space/dot-insensitive match: "drjane smith" finds "Dr. Jane Smith". */
const norm = (s: string) => s.toLowerCase().replace(/[\s\u00a0.]/g, '').replace(/^dr/, '');

export function DoctorPicker({ doctors, departmentId, value, error, label, tr, onSelect, onDoctorAdded }: DoctorPickerProps) {
  const [addingDoctor, setAddingDoctor] = useState(false);
  const [newDoctorName, setNewDoctorName] = useState('');
  const [doctorError, setDoctorError] = useState('');
  const [notice, setNotice] = useState('');
  const [addingLoading, setAddingLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const visibleDoctors = useMemo(
    () => doctors.filter((d) => !departmentId || !d.department_id || d.department_id === departmentId),
    [doctors, departmentId],
  );

  const filteredDoctors = useMemo(() => {
    const key = norm(search.trim());
    if (!key) return visibleDoctors;
    return visibleDoctors.filter((d) => norm(d.name).includes(key));
  }, [visibleDoctors, search]);

  const selectedDoctor = doctors.find((d) => d.id === value) ?? null;

  const handleAddDoctor = async () => {
    setDoctorError('');
    const raw = newDoctorName.trim();
    if (raw.length < 3 || raw.length > 80) { setDoctorError(tr.doctorNameInvalid); return; }
    // "&" and "." allowed (real names contain them, e.g. "Head & Neck Associates")
    if (/[0-9<>{}|;@#$%^*=+_\/"`~[\]\\]/.test(raw)) { setDoctorError(tr.doctorNameInvalid); return; }
    let name = raw;
    if (/^[a-zA-Z]/.test(name) && !/^dr\.?\s/i.test(name)) name = `Dr. ${name}`;

    setAddingLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('add_doctor_quick', { p_name: name, p_department_id: departmentId });
      if (rpcError) throw rpcError;
      const result = data as { id: string; name: string; department_id: string };
      const doctor: Doctor = { id: result.id, name: result.name, department_id: result.department_id };
      onDoctorAdded(doctor);
      onSelect(doctor);
      setAddingDoctor(false);
      setNewDoctorName('');
      setNotice(tr.doctorAdded);
      setTimeout(() => setNotice(''), 4000);
    } catch (e) {
      console.error('add_doctor_quick error', e);
      setDoctorError(tr.doctorAddFailed);
    } finally {
      setAddingLoading(false);
    }
  };

  const cancelAdd = () => {
    setAddingDoctor(false);
    setNewDoctorName('');
    setDoctorError('');
    onSelect(null);
  };

  const choose = (d: Doctor) => {
    onSelect(d);
    setPickerOpen(false);
    setSearch('');
  };

  return (
    <>
      <Field label={label} required error={error} icon={<Stethoscope className="w-5 h-5 text-gray-400" />} select>
        <button
          type="button"
          onClick={() => { if (departmentId) { setPickerOpen(true); setSearch(''); } }}
          className={`input-base pl-12 pr-12 text-left flex items-center justify-between ${!departmentId ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          <span className={selectedDoctor ? 'text-[#0B2345] dark:text-white truncate' : 'text-gray-400 truncate'}>
            {selectedDoctor ? selectedDoctor.name : (departmentId ? tr.selectDoctor : tr.selectDeptFirst)}
          </span>
        </button>
      </Field>
      {!departmentId && <p className="text-xs text-gray-400 -mt-3">{tr.selectDeptFirst}</p>}
      {!addingDoctor && pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/40" onClick={() => setPickerOpen(false)}>
          <div
            className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-2xl w-full max-w-md mt-16 sm:mt-24 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[#DCE4EC] dark:border-white/10">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setPickerOpen(false); }}
                  placeholder={tr.typeOrSelect}
                  className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl pl-10 pr-10 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  autoFocus
                />
                {search && (
                  <button type="button" onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {filteredDoctors.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => choose(d)}
                  className={`w-full text-left px-5 py-3 text-sm border-b border-[#DCE4EC] dark:border-white/5 last:border-b-0 transition-colors
                    ${d.id === value ? 'bg-[#EBF5FB] text-[#00AEEF] font-semibold' : 'text-[#0B2345] dark:text-white hover:bg-[#F5F7FA] dark:hover:bg-white/5'}`}
                >
                  {d.name}
                </button>
              ))}
              {filteredDoctors.length === 0 && (
                <p className="px-5 py-6 text-sm text-gray-400 text-center">No doctors match &ldquo;{search}&rdquo;</p>
              )}
            </div>
            <div className="p-3 border-t border-[#DCE4EC] dark:border-white/10">
              <button
                type="button"
                onClick={() => { setPickerOpen(false); setAddingDoctor(true); setDoctorError(''); }}
                disabled={!departmentId}
                className="w-full flex items-center justify-center gap-2 text-[#00AEEF] text-sm font-semibold py-2.5 rounded-xl hover:bg-[#EBF5FB] dark:hover:bg-[#00AEEF]/10 disabled:opacity-50"
              >
                <PlusCircle className="w-4 h-4" /> {tr.addNewDoctor}
              </button>
            </div>
          </div>
        </div>
      )}
      {addingDoctor && (
        <div className="bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-2xl p-4 space-y-3 -mt-2">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-[#00AEEF]" />
            <span className="text-sm font-semibold text-[#0B2345] dark:text-white">{tr.newDoctorName}</span>
          </div>
          <input
            type="text"
            value={newDoctorName}
            onChange={(e) => { setNewDoctorName(e.target.value); setDoctorError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddDoctor(); } }}
            placeholder={tr.newDoctorName}
            className="input-base"
            autoFocus
          />
          {doctorError && <p className="text-[#ED1C24] text-sm">{doctorError}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={handleAddDoctor} disabled={addingLoading}
              className="flex-1 flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-semibold py-2.5 rounded-xl hover:bg-[#0099D6] disabled:opacity-60 text-sm">
              {addingLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {tr.add}
            </button>
            <button type="button" onClick={cancelAdd}
              className="flex-1 flex items-center justify-center gap-2 border-2 border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-300 font-semibold py-2.5 rounded-xl hover:border-gray-400 text-sm">
              {tr.cancel}
            </button>
          </div>
        </div>
      )}
      {notice && (
        <p className="text-[#16845B] text-sm -mt-2 flex items-center gap-1.5">
          <CheckCircleIcon /> {notice}
        </p>
      )}
    </>
  );
}

function CheckCircleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}
