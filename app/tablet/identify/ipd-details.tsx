'use client';

import { User, Building2, Calendar, BedDouble, DoorOpen, Hash } from 'lucide-react';
import { Field } from '@/components/tablet/field';
import { DoctorPicker } from '@/components/tablet/doctor-picker';
import type { DetailsProps } from '@/components/tablet/types';

interface IpdDetailsProps extends DetailsProps {
  wardOptions: string[];
}

export function IpdDetails({
  tr, info, errors, departments, doctors, today, getDeptName, setField, onDepartmentChange, onDoctorSelect, onDoctorAdded, wardOptions,
}: IpdDetailsProps) {
  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-bold text-[#0B2345] dark:text-white">{tr.ipdDetailsTitle}</h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={tr.caseNumber} required error={errors.patientId} icon={<User className="w-5 h-5 text-gray-400" />}>
          <input type="text" value={info.patientId} onChange={(e) => setField('patientId', e.target.value)}
            placeholder={tr.patientIdPlaceholder} className="input-base pl-12" />
        </Field>
        <Field label={`${tr.ipdNumber} ${tr.optional}`} icon={<Hash className="w-5 h-5 text-gray-400" />}>
          <input type="text" value={info.visitNumber} onChange={(e) => setField('visitNumber', e.target.value)}
            className="input-base pl-12" />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-4">
        <Field label={tr.patientName} required error={errors.patientName} icon={<User className="w-5 h-5 text-gray-400" />}>
          <input type="text" value={info.patientName} onChange={(e) => setField('patientName', e.target.value)}
            placeholder={tr.patientNamePlaceholder} className="input-base pl-12" />
        </Field>
        <Field label={`${tr.age} ${tr.optional}`} error={errors.age}>
          <input type="text" inputMode="numeric" value={info.age}
            onChange={(e) => setField('age', e.target.value.replace(/\D/g, '').slice(0, 3))}
            className="input-base" />
        </Field>
      </div>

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
        label={tr.consultingDoctor}
        tr={tr}
        onSelect={onDoctorSelect}
        onDoctorAdded={onDoctorAdded}
      />

      <Field label={tr.admissionDate} required error={errors.visitFromDate} icon={<Calendar className="w-5 h-5 text-gray-400" />}>
        <input type="date" value={info.visitFromDate} max={today}
          onChange={(e) => setField('visitFromDate', e.target.value)} className="input-base pl-12" />
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={`${tr.ward} ${tr.optional}`} icon={<BedDouble className="w-5 h-5 text-gray-400" />}>
          <input type="text" list="ward-options" value={info.wardType}
            onChange={(e) => setField('wardType', e.target.value)}
            placeholder={tr.typeOrSelect} className="input-base pl-12" />
          <datalist id="ward-options">
            {wardOptions.map((w) => <option key={w} value={w} />)}
          </datalist>
        </Field>
        <Field label={`${tr.bedNumber} ${tr.optional}`} icon={<DoorOpen className="w-5 h-5 text-gray-400" />}>
          <input type="text" value={info.roomNumber} onChange={(e) => setField('roomNumber', e.target.value)}
            placeholder={tr.typeOrSelect} className="input-base pl-12" />
        </Field>
      </div>
    </div>
  );
}
