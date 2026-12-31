'use client';

import { useState } from 'react';
import { Stethoscope, PlusCircle, Loader2 } from 'lucide-react';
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

export function DoctorPicker({ doctors, departmentId, value, error, label, tr, onSelect, onDoctorAdded }: DoctorPickerProps) {
  const [addingDoctor, setAddingDoctor] = useState(false);
  const [newDoctorName, setNewDoctorName] = useState('');
  const [doctorError, setDoctorError] = useState('');
  const [notice, setNotice] = useState('');
  const [addingLoading, setAddingLoading] = useState(false);

  const visibleDoctors = doctors.filter((d) => !departmentId || !d.department_id || d.department_id === departmentId);

  const handleAddDoctor = async () => {
    setDoctorError('');
    const raw = newDoctorName.trim();
    if (raw.length < 3 || raw.length > 80) { setDoctorError(tr.doctorNameInvalid); return; }
    if (/[0-9<>{}|;@#$%^&*=+_/"`~[\]\\]/.test(raw)) { setDoctorError(tr.doctorNameInvalid); return; }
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

  return (
    <>
      <Field label={label} required error={error} icon={<Stethoscope className="w-5 h-5 text-gray-400" />} select>
        <select
          value={addingDoctor ? '__new__' : value}
          onChange={(e) => {
            if (e.target.value === '__new__') {
              setAddingDoctor(true);
              setDoctorError('');
              return;
            }
            setAddingDoctor(false);
            onSelect(doctors.find((d) => d.id === e.target.value) ?? null);
          }}
          className="input-base pl-12 pr-12 appearance-none"
        >
          <option value="">{tr.selectDoctor}</option>
          {visibleDoctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          <option value="__new__" disabled={!departmentId}>＋ {tr.addNewDoctor}</option>
        </select>
      </Field>
      {!departmentId && <p className="text-xs text-gray-400 -mt-3">{tr.selectDeptFirst}</p>}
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
