'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation, type Lang } from '@/lib/translations';
import { supabase } from '@/lib/supabase';
import { ChevronLeft, ChevronRight, Activity, BedDouble } from 'lucide-react';
import { format } from 'date-fns';
import { WARD_NAMES } from '@/lib/wards';
import { TabletHeader } from '@/components/tablet/tablet-header';
import type { Department, Doctor, PatientInfo, VisitCategory } from '@/components/tablet/types';
import { OpdDetails } from './opd-details';
import { IpdDetails } from './ipd-details';

interface SessionShape {
  lang?: Lang;
  startedAt?: string;
  patient?: PatientInfo;
  draft?: unknown;
}

interface PatientVisitWardRow { ward_type: string | null; }

export default function TabletIdentify() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>('en');
  const tr = useTranslation(lang);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [wardOptions, setWardOptions] = useState<string[]>([...WARD_NAMES]);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const today = format(new Date(), 'yyyy-MM-dd');

  const [info, setInfo] = useState<PatientInfo>({
    patientId: '',
    patientName: '',
    doctorId: '',
    doctorName: '',
    departmentId: '',
    departmentName: '',
    visitCategory: 'OPD',
    visitFromDate: today,
    age: '',
    visitNumber: '',
    wardType: '',
    roomNumber: '',
    lang: 'en',
    visitId: null,
  });

  useEffect(() => {
    let existing: SessionShape;
    const stored = sessionStorage.getItem('avron_session');
    if (stored) {
      existing = JSON.parse(stored);
    } else {
      existing = { lang: 'en', startedAt: new Date().toISOString() };
      sessionStorage.setItem('avron_session', JSON.stringify(existing));
    }
    if (existing.lang) {
      setLang(existing.lang);
      setInfo((p) => ({ ...p, lang: existing.lang! }));
    }
    loadData(existing);
  }, []);

  const loadData = async (existing: SessionShape) => {
    const [deptRes, docRes, wardRes] = await Promise.all([
      supabase.from('departments').select('id,name,name_hi,name_gu').eq('is_active', true).order('name'),
      supabase.from('doctors').select('id,name,department_id').eq('is_active', true).order('name'),
      supabase.from('patient_visits').select('ward_type').not('ward_type', 'is', null).limit(1000),
    ]);
    const depts = (deptRes.data || []) as Department[];
    const docs = (docRes.data || []) as Doctor[];
    const seenWards = ((wardRes.data || []) as PatientVisitWardRow[])
      .map((r) => r.ward_type?.trim() ?? '')
      .filter(Boolean);
    setDepartments(depts);
    setDoctors(docs);
    setWardOptions(Array.from(new Set([...WARD_NAMES, ...seenWards])));
    setLoading(false);

    if (existing.patient) {
      const p = existing.patient;
      const isImported = !!p.visitId;
      const doc = docs.find((d) => d.id === p.doctorId);
      const docOk = !!doc && (!doc.department_id || doc.department_id === p.departmentId);
      setInfo({
        patientId: p.patientId ?? '',
        patientName: p.patientName ?? '',
        doctorId: isImported ? p.doctorId ?? '' : (docOk ? p.doctorId : ''),
        doctorName: isImported ? p.doctorName ?? '' : (docOk ? p.doctorName : ''),
        departmentId: p.departmentId ?? '',
        departmentName: p.departmentName ?? '',
        visitCategory: p.visitCategory ?? 'OPD',
        visitFromDate: p.visitFromDate || today,
        age: p.age ?? '',
        visitNumber: p.visitNumber ?? '',
        wardType: p.wardType ?? '',
        roomNumber: p.roomNumber ?? '',
        lang: existing.lang || p.lang || 'en',
        visitId: p.visitId ?? null,
      });
    }
  };

  const getDeptName = (dept: Department) => {
    if (lang === 'hi' && dept.name_hi) return dept.name_hi;
    if (lang === 'gu' && dept.name_gu) return dept.name_gu;
    return dept.name;
  };

  const clearError = (key: string) => {
    setErrors((e) => {
      if (!(key in e)) return e;
      const n = { ...e };
      delete n[key];
      return n;
    });
  };

  const setField = <K extends keyof PatientInfo>(key: K, val: PatientInfo[K]) => {
    setInfo((p) => ({
      ...p,
      [key]: val,
      ...(key === 'patientId' ? { visitId: null } : {}),
    }));
    clearError(key as string);
  };

  const setCategory = (cat: VisitCategory) => {
    if (cat === info.visitCategory) return;
    setInfo((p) => ({
      ...p,
      visitCategory: cat,
      visitId: null,
      ...(cat === 'OPD' ? { age: '', visitNumber: '', wardType: '', roomNumber: '' } : {}),
    }));
    setErrors({});
    const stored = sessionStorage.getItem('avron_session');
    if (stored) {
      const session: SessionShape = JSON.parse(stored);
      delete session.draft;
      sessionStorage.setItem('avron_session', JSON.stringify(session));
    }
  };

  const handleDepartmentChange = (departmentId: string) => {
    const dept = departments.find((d) => d.id === departmentId);
    setInfo((p) => ({
      ...p,
      departmentId,
      departmentName: dept ? getDeptName(dept) : '',
      doctorId: '',
      doctorName: '',
    }));
    setErrors((e) => {
      const n = { ...e };
      delete n.departmentId;
      delete n.doctorId;
      return n;
    });
  };

  const handleDoctorSelect = (doc: Doctor | null) => {
    if (!doc) {
      setInfo((p) => ({ ...p, doctorId: '', doctorName: '' }));
      return;
    }
    setInfo((p) => {
      const autoDeptId = doc.department_id && !p.departmentId ? doc.department_id : null;
      const autoDept = autoDeptId ? departments.find((d) => d.id === autoDeptId) : undefined;
      return {
        ...p,
        doctorId: doc.id,
        doctorName: doc.name,
        ...(autoDeptId ? { departmentId: autoDeptId, departmentName: autoDept ? getDeptName(autoDept) : '' } : {}),
      };
    });
    setErrors((e) => {
      const n = { ...e };
      delete n.doctorId;
      delete n.departmentId;
      return n;
    });
  };

  const handleDoctorAdded = (doc: Doctor) => {
    setDoctors((prev) => (prev.some((d) => d.id === doc.id) ? prev : [...prev, doc]));
  };

  const validate = () => {
    const e: Record<string, string> = {};
    const isIpd = info.visitCategory === 'INPATIENT';
    if (!info.patientId.trim()) e.patientId = tr.fieldRequired;
    if (!info.patientName.trim()) e.patientName = tr.fieldRequired;
    if (!info.departmentId) e.departmentId = tr.fieldRequired;
    // Imported visits may have no doctor linked; only require a doctor when
    // this is not a pre-selected imported visit.
    if (!info.visitId && !info.doctorId) {
      e.doctorId = tr.fieldRequired;
    } else if (info.doctorId) {
      const doc = doctors.find((d) => d.id === info.doctorId);
      if (doc?.department_id && doc.department_id !== info.departmentId) e.doctorId = tr.fieldRequired;
    }
    if (!info.visitFromDate) e.visitFromDate = isIpd ? tr.admissionDateRequired : tr.visitDateFromRequired;
    else if (info.visitFromDate > today) e.visitFromDate = tr.visitDateFuture;
    if (isIpd && info.age && Number(info.age) > 120) e.age = tr.ageInvalid;
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleContinue = () => { if (validate()) setStep('confirm'); };

  const handleProceed = () => {
    const session: SessionShape = JSON.parse(sessionStorage.getItem('avron_session') || '{}');
    const normalized: PatientInfo = info.visitCategory === 'OPD'
      ? { ...info, age: '', visitNumber: '', wardType: '', roomNumber: '' }
      : info;
    sessionStorage.setItem('avron_session', JSON.stringify({ ...session, patient: normalized }));
    router.push('/tablet/form');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA] dark:bg-[#020817]">
        <div className="text-[#00AEEF] text-xl font-semibold animate-pulse">Loading...</div>
      </div>
    );
  }

  if (step === 'confirm') {
    const isIpd = info.visitCategory === 'INPATIENT';
    const dept = departments.find((d) => d.id === info.departmentId);
    const rows: { label: string; value: string }[] = [
      { label: tr.visitCategory, value: isIpd ? tr.ipdPatient : tr.opdPatient },
      { label: isIpd ? tr.caseNumber : tr.patientId, value: info.patientId },
      ...(isIpd && info.visitNumber ? [{ label: tr.ipdNumber, value: info.visitNumber }] : []),
      { label: tr.patientName, value: info.patientName },
      ...(isIpd && info.age ? [{ label: tr.age, value: info.age }] : []),
      { label: tr.department, value: dept ? getDeptName(dept) : info.departmentName },
      { label: tr.doctorName, value: info.doctorName },
      { label: isIpd ? tr.admissionDate : tr.visitDate, value: info.visitFromDate },
      ...(isIpd && info.wardType ? [{ label: tr.ward, value: info.wardType }] : []),
      ...(isIpd && info.roomNumber ? [{ label: tr.bedNumber, value: info.roomNumber }] : []),
      { label: tr.language, value: info.lang === 'en' ? 'English' : info.lang === 'hi' ? 'हिंदी' : 'ગુજરાતી' },
    ];

    return (
      <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#020817] flex flex-col">
        <TabletHeader tr={tr} />
        <div className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="bg-white dark:bg-[#0B1929] rounded-3xl shadow-lg p-6 sm:p-8 max-w-xl w-full">
            <h2 className="text-2xl font-bold text-[#0B2345] dark:text-white mb-2">{tr.confirmDetails}</h2>
            <p className="text-gray-500 dark:text-gray-400 mb-6">{tr.confirmSubtitle}</p>

            <div className="space-y-4 mb-8">
              {rows.map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-4 border-b border-[#DCE4EC] dark:border-[#1E3A5F] pb-3">
                  <span className="text-gray-500 dark:text-gray-400 font-medium">{label}</span>
                  <span className="text-[#0B2345] dark:text-white font-semibold text-right max-w-[60%] break-words">{value}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button onClick={() => setStep('form')}
                className="flex-1 flex items-center justify-center gap-2 border-2 border-[#DCE4EC] dark:border-[#1E3A5F] text-[#4A4A4A] dark:text-gray-300 font-semibold py-4 rounded-2xl hover:border-[#00AEEF] hover:text-[#00AEEF] transition-all text-lg touch-target">
                <ChevronLeft className="w-5 h-5" /> {tr.editDetails}
              </button>
              <button onClick={handleProceed}
                className="flex-1 flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-semibold py-4 rounded-2xl hover:bg-[#0099D6] transition-all text-lg shadow-md touch-target">
                {tr.proceedToForm} <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const detailsProps = {
    tr,
    info,
    errors,
    departments,
    doctors,
    today,
    getDeptName,
    setField,
    onDepartmentChange: handleDepartmentChange,
    onDoctorSelect: handleDoctorSelect,
    onDoctorAdded: handleDoctorAdded,
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#020817] flex flex-col">
      <TabletHeader tr={tr} />
      <div className="flex-1 flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
        <div className="bg-white dark:bg-[#0B1929] rounded-3xl shadow-lg p-5 sm:p-8 max-w-xl w-full my-4">
          <h2 className="text-2xl font-bold text-[#0B2345] dark:text-white mb-2">{tr.patientDetails}</h2>
          <p className="text-gray-500 dark:text-gray-400 mb-6">{tr.patientDetailsSubtitle}</p>

          <div className="mb-8">
            <p className="block text-sm font-semibold text-[#0B2345] dark:text-white mb-3">
              {tr.visitCategory} <span className="text-[#ED1C24]">*</span>
            </p>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
              {([
                { cat: 'OPD' as const, label: tr.opdPatient, hint: tr.opdPatientHint, Icon: Activity },
                { cat: 'INPATIENT' as const, label: tr.ipdPatient, hint: tr.ipdPatientHint, Icon: BedDouble },
              ]).map(({ cat, label, hint, Icon }) => {
                const active = info.visitCategory === cat;
                return (
                  <button key={cat} type="button" onClick={() => setCategory(cat)} aria-pressed={active}
                    className={`flex items-start gap-3 p-4 min-w-0 rounded-2xl border-2 transition-all text-left active:scale-[0.99] ${active ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/50'}`}>
                    <span className={`flex items-center justify-center w-10 h-10 rounded-xl shrink-0 ${active ? 'bg-[#00AEEF] text-white' : 'bg-[#F5F7FA] dark:bg-white/5 text-gray-400'}`}>
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="min-w-0">
                      <span className={`block font-semibold text-base leading-tight ${active ? 'text-[#0B2345] dark:text-white' : 'text-gray-600 dark:text-gray-300'}`}>{label}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400 mt-1">{hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {info.visitCategory === 'OPD'
            ? <OpdDetails {...detailsProps} />
            : <IpdDetails {...detailsProps} wardOptions={wardOptions} />}

          <button onClick={handleContinue}
            className="mt-8 w-full flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-bold py-4 rounded-2xl text-xl hover:bg-[#0099D6] transition-all shadow-md touch-target">
            {tr.continue} <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
}
