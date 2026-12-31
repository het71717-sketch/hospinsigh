'use client';

import { User, Building2, Calendar } from 'lucide-react';
import { Field } from '@/components/tablet/field';
import { DoctorPicker } from '@/components/tablet/doctor-picker';
import type { DetailsProps } from '@/components/tablet/types';

export function OpdDetails({
  tr, info, errors, departments, doctors, today, getDeptName, setField, onDepartmentChange, onDoctorSelect, onDoctorAdded,
}: DetailsProps) {
  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-bold text-[#0B2345] dark:text-white">{tr.opdDetailsTitle}</h2>

      <Field label={tr.patientId} required error={errors.patientId} icon={<User className="w-5 h-5 text-gray-400" />}>
        <input type="text" value={info.patientId} onChange={(e) => setField('patientId', e.target.value)}
          placeholder={tr.patientIdPlaceholder} className="input-base pl-12" />
      </Field>

      <Field label={tr.patientName} required error={errors.patientName} icon={<User className="w-5 h-5 text-gray-400" />}>
        <input type="text" value={info.patientName} onChange={(e) => setField('patientName', e.target.value)}
          placeholder={tr.patientNamePlaceholder} className="input-base pl-12" />
      </Field>

      <Field label={tr.department} required error={errors.departmentId} icon={<Building2 className="w-5 h-5 text-gray-400" />} select>
        <select value={info.departmentId} onChange={(e) => onDepartmentChange(e.target.value)}
          className="input-base pl-12 pr-12 appearance-none">
          <option value="">{tr.selectDepartment}</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{getDeptName(d)}</option>)}
        </select>
      </Field>

      <DoctorPicker
        doctors={doctors}
        departmentId={info.departmentId}
        value={info.doctorId}
        error={errors.doctorId}
        label={tr.doctorName}
        tr={tr}
        onSelect={onDoctorSelect}
        onDoctorAdded={onDoctorAdded}
      />

      <Field label={tr.visitDate} required error={errors.visitFromDate} icon={<Calendar className="w-5 h-5 text-gray-400" />}>
        <input type="date" value={info.visitFromDate} max={today}
          onChange={(e) => setField('visitFromDate', e.target.value)} className="input-base pl-12" />
      </Field>
    </div>
  );
}
