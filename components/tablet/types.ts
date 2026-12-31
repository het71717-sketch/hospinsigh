import type { Lang, useTranslation } from '@/lib/translations';

export type TabletTr = ReturnType<typeof useTranslation>;

export type VisitCategory = 'OPD' | 'INPATIENT';

export interface Department {
  id: string;
  name: string;
  name_hi: string | null;
  name_gu: string | null;
}

export interface Doctor {
  id: string;
  name: string;
  department_id: string | null;
}

export interface DetailsProps {
  tr: TabletTr;
  info: PatientInfo;
  errors: Record<string, string>;
  departments: Department[];
  doctors: Doctor[];
  today: string;
  getDeptName: (dept: Department) => string;
  setField: <K extends keyof PatientInfo>(key: K, val: PatientInfo[K]) => void;
  onDepartmentChange: (departmentId: string) => void;
  onDoctorSelect: (doctor: Doctor | null) => void;
  onDoctorAdded: (doctor: Doctor) => void;
}

export interface PatientInfo {
  patientId: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  departmentId: string;
  departmentName: string;
  visitCategory: VisitCategory;
  visitFromDate: string;
  age: string;
  visitNumber: string;
  wardType: string;
  roomNumber: string;
  lang: Lang;
  visitId: string | null;
}
