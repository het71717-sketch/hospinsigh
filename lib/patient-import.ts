/*
 * Patient visit import utilities — shared between the import UI and validation.
 * All parsing happens client-side; server-side import is done via supabase client.
 */

import * as XLSX from 'xlsx';
import { WARD_NAMES, ROOM_CLASSES, matchKnownValue, normalizeSpaces } from '@/lib/wards';

export type PatientType = 'OPD' | 'IPD';

export interface RawRow {
  rowIndex: number;
  [key: string]: string | number;
}

export interface MappedVisit {
  rowIndex: number;
  uhid: string;
  patient_name: string;
  visit_number: string;
  patient_type: string;
  department_name: string;
  doctor_name: string;
  admission_date: string;
  opd_visit_date: string;
  mobile_number: string;
  ward_type: string;
  ward_class: string;
  age: string;
  extra: Record<string, string>;
  action: 'insert' | 'update' | 'skip';
  errors: string[];
  warnings: string[];
  department_id?: string | null;
  doctor_id?: string | null;
}

export const FIELD_KEYS = [
  'uhid', 'visit_number', 'patient_name', 'age', 'admission_date',
  'ward_type', 'ward_class', 'doctor_name',
  'ac', 'pc', 'visit_type_raw', 'corp_info',
  'patient_type', 'department_name', 'opd_visit_date', 'mobile_number',
] as const;

export type FieldKey = typeof FIELD_KEYS[number];

export const FIELD_LABELS: Record<FieldKey, string> = {
  uhid: 'Case # / UHID',
  visit_number: 'IPD No. / Visit Number',
  patient_name: 'Patient Name',
  age: 'Age',
  admission_date: 'D.O.A. / Time',
  ward_type: 'Ward',
  ward_class: 'Class',
  doctor_name: 'Consulting Dr. / Doctor',
  ac: 'AC',
  pc: 'PC',
  visit_type_raw: 'Type (payer)',
  corp_info: 'Corp. Info',
  patient_type: 'Patient Type (OPD/IPD)',
  department_name: 'Department',
  opd_visit_date: 'OPD Visit Date',
  mobile_number: 'Mobile Number',
};

/** Normalise a header or name for matching: lowercase, letters and digits only. */
export function normaliseHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// All synonyms are stored in normalised form (see normaliseHeader).
const HEADER_SYNONYMS: Record<FieldKey, string[]> = {
  uhid: ['case', 'caseno', 'casenumber', 'uhid', 'patientid', 'patientno', 'patientnumber', 'mrn', 'medicalrecordnumber'],
  visit_number: ['ipdno', 'ipdnumber', 'admissionno', 'admissionnumber', 'visitno', 'visitnumber', 'visit', 'visitsno'],
  patient_name: ['name', 'patientname', 'patient'],
  age: ['age'],
  admission_date: ['doatime', 'doa', 'dateofadmission', 'admissiondate', 'admitdate'],
  ward_type: ['ward', 'wardname', 'wardtype'],
  ward_class: ['class', 'wardclass', 'roomclass'],
  doctor_name: ['consultingdr', 'consultingdoctor', 'consultant', 'doctor', 'doctorname', 'treatingdoctor', 'physician'],
  ac: ['ac'],
  pc: ['pc'],
  visit_type_raw: ['type'],
  corp_info: ['corpinfo', 'corporateinfo', 'corporate'],
  patient_type: ['patienttype', 'type', 'visittype', 'ipdopd', 'opdipd'],
  department_name: ['department', 'departmentname', 'dept', 'deptname'],
  opd_visit_date: ['opddate', 'visitdate', 'opdvisitdate', 'dateofvisit'],
  mobile_number: ['mobile', 'mobilenumber', 'mobileno', 'phone', 'phonenumber', 'contact'],
};

/** Headers of the hospital IPD census export (13 columns, normalised). */
const IPD_CENSUS_HEADERS = new Set([
  'case', 'ipdno', 'ac', 'doatime', 'name', 'age', 'ward', 'class', 'pc', 'bed', 'consultingdr', 'type', 'corpinfo',
]);

export function detectIpdCensusFormat(headers: string[]): boolean {
  const norms = headers.map(normaliseHeader);
  if (norms.includes('ipdno') && norms.includes('consultingdr')) return true;
  const matched = new Set(norms.filter((n) => IPD_CENSUS_HEADERS.has(n)));
  return matched.size >= 8;
}

function synonymsFor(field: FieldKey, census: boolean): string[] {
  const syn = HEADER_SYNONYMS[field];
  // In the IPD census, "Type" is the payer type, so it is never patient_type.
  if (field === 'patient_type' && census) return syn.filter((s) => s !== 'type');
  return syn;
}

export function detectColumnMapping(headers: string[]): Record<string, FieldKey | ''> {
  const census = detectIpdCensusFormat(headers);
  const fields = FIELD_KEYS.filter((f) => f !== 'visit_type_raw' || census);
  const norms = headers.map(normaliseHeader);
  const mapping: Record<string, FieldKey | ''> = {};
  headers.forEach((h) => { mapping[h] = ''; });
  const taken = new Set<FieldKey>();

  // Pass 1: exact normalised synonyms
  norms.forEach((n, i) => {
    if (!n || mapping[headers[i]]) return;
    const field = fields.find((f) => !taken.has(f) && synonymsFor(f, census).includes(n));
    if (field) { mapping[headers[i]] = field; taken.add(field); }
  });

  // Pass 2: includes-fallback only for synonyms of 6+ characters (never short terms like name, type, ward, bed, class, age, ac, pc)
  norms.forEach((n, i) => {
    if (!n || mapping[headers[i]]) return;
    const field = fields.find((f) => !taken.has(f) && synonymsFor(f, census).some((s) => s.length >= 6 && n.includes(s)));
    if (field) { mapping[headers[i]] = field; taken.add(field); }
  });

  return mapping;
}

export function sanitizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  // Prevent formula injection: strip leading =, +, -, @, tabs
  if (/^[=+\-@]/.test(str) || str.includes('\t')) {
    return `'${str}`;
  }
  return str;
}

export function normalizePatientType(raw: string): string {
  const v = raw.toUpperCase().trim();
  if (v === 'OPD' || v === 'O' || v === 'OUTPATIENT') return 'OPD';
  if (v === 'IPD' || v === 'I' || v === 'INPATIENT' || v === 'INPATIENT (IPD)') return 'IPD';
  return raw;
}

/** Doctor name key used on both sides of the doctor map. */
export function normalizeDoctorName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\b(dr|doctor|prof)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Department name key (lowercase, collapsed spaces). */
export function normalizeDeptName(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Returns YYYY-MM-DD when the date exists, otherwise ''. */
function buildDate(y: number, m: number, d: number): string {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2999) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function todayYmd(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/**
 * Parses a date cell into YYYY-MM-DD, or '' when it cannot be read.
 * Accepts ISO, dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy (2 or 4 digit years),
 * dd-MMM-yyyy / dd MMM yyyy / dd/MMM/yy (English month names) and Excel serial numbers.
 * A trailing time (e.g. "01/11/2026 14:30") is ignored.
 */
export function parseDate(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';

  // Excel serial number
  if (/^\d+(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial >= 20000 && serial <= 80000) {
      const p = XLSX.SSF.parse_date_code(Math.floor(serial)) as { y: number; m: number; d: number } | null;
      if (p) return buildDate(p.y, p.m, p.d);
    }
    return '';
  }

  // ISO YYYY-MM-DD
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (iso) return buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  // dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy (day first)
  const dmy = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})(?!\d)/);
  if (dmy) {
    const y = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    return buildDate(y, Number(dmy[2]), Number(dmy[1]));
  }

  // dd-MMM-yyyy, dd MMM yyyy, dd/MMM/yy
  const named = s.match(/^(\d{1,2})[\s\/\-.]*([A-Za-z]{3,})[\s\/\-.,]*(\d{4}|\d{2})(?!\d)/);
  if (named) {
    const month = MONTHS[named[2].slice(0, 3).toLowerCase()];
    if (!month) return '';
    const y = named[3].length === 2 ? 2000 + Number(named[3]) : Number(named[3]);
    return buildDate(y, month, Number(named[1]));
  }

  return '';
}

export function isValidDate(dateStr: string): boolean {
  if (!dateStr) return true;
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  return buildDate(Number(m[1]), Number(m[2]), Number(m[3])) === dateStr;
}

/**
 * Parses a time or date-time cell into HH:mm, or '' when there is none.
 * Supports 14:30, 02:30 PM, 2.30pm and "01/11/2026 14:30".
 */
export function parseTime(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';

  const colon = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([ap])\.?m\.?)?/i);
  const dot = colon ? null
    : s.match(/(\d{1,2})\.(\d{2})\s*([ap])\.?m\.?/i) || s.match(/(?:^|\s)(\d{1,2})\.(\d{2})(?![.\d\/])/);
  const found = colon || dot;
  if (!found) return '';

  let h = Number(found[1]);
  const mi = Number(found[2]);
  const ap = found[3] ? found[3].toLowerCase() : '';
  if (mi > 59) return '';
  if (ap) {
    if (h < 1 || h > 12) return '';
    const pm = ap === 'p';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  } else if (h > 23) {
    return '';
  }
  return `${pad2(h)}:${pad2(mi)}`;
}

export interface ValidationContext {
  /** Normalised (normalizeDeptName) department names in the system */
  departmentNames: Set<string>;
  /** Normalised (normalizeDoctorName) doctor names in the system */
  doctorNames: Set<string>;
  /** Keys of existing visits: `${uhid.trim().toLowerCase()}|${visit_number}` */
  existingVisitKeys: Set<string>;
  /** When set, every row gets this patient type and no patient-type column is needed */
  defaultPatientType?: PatientType;
  /** When true, unknown doctors are reported as "will be created" */
  createMissingDoctors?: boolean;
}

export function visitKeyOf(uhid: string, visitNumber: string): string {
  return `${uhid.trim().toLowerCase()}|${visitNumber.trim()}`;
}

export function validateRow(
  row: Record<string, string>,
  rowIndex: number,
  ctx: ValidationContext
): MappedVisit {
  const errors: string[] = [];
  const warnings: string[] = [];

  const visit_number = (row.visit_number || '').trim();
  const uhid = (row.uhid || '').trim();
  const patient_name = (row.patient_name || '').trim();

  if (!uhid) errors.push('Case # / UHID is required');
  if (!visit_number) errors.push('IPD No. / Visit number is required');
  if (!patient_name) errors.push('Patient name is required');

  let patient_type: string;
  if (ctx.defaultPatientType) {
    patient_type = ctx.defaultPatientType;
  } else {
    patient_type = normalizePatientType(row.patient_type || '');
    if (!patient_type) errors.push('Patient type is required');
    else if (!['OPD', 'IPD'].includes(patient_type)) errors.push(`Invalid patient type: ${row.patient_type}`);
  }

  const rawAdm = (row.admission_date || '').trim();
  const admission_date = parseDate(rawAdm);
  const admission_time = parseTime(rawAdm);
  if (rawAdm && !admission_date) errors.push('Invalid admission date');
  if (admission_date && admission_date > todayYmd()) errors.push('Admission date is in the future');
  if (patient_type === 'IPD' && !rawAdm) warnings.push('Admission date missing for IPD');

  const rawOpd = (row.opd_visit_date || '').trim();
  const opd_visit_date = parseDate(rawOpd);
  if (rawOpd && !opd_visit_date) errors.push('Invalid OPD visit date');
  if (patient_type === 'OPD' && !opd_visit_date && !admission_date) {
    warnings.push('OPD visit date missing');
  }

  const rawAge = (row.age || '').trim();
  let age = '';
  if (rawAge) {
    const ageMatch = rawAge.match(/^(\d{1,3})\s*(?:y|yrs?|years?)?$/i);
    if (ageMatch) age = ageMatch[1];
    else warnings.push(`Age "${rawAge}" is not a number; left empty`);
  }

  const wardRaw = normalizeSpaces(row.ward_type || '');
  const classRaw = normalizeSpaces(row.ward_class || '');
  let ward_type = '';
  let ward_class = '';
  if (patient_type === 'IPD') {
    if (!wardRaw) {
      errors.push('Ward name is required for IPD');
    } else {
      const matchedWard = matchKnownValue(WARD_NAMES, wardRaw);
      if (matchedWard) ward_type = matchedWard;
      else errors.push(`Unknown ward "${wardRaw}"`);
    }
    if (classRaw) {
      const matchedClass = matchKnownValue(ROOM_CLASSES, classRaw);
      if (matchedClass) ward_class = matchedClass;
      else errors.push(`Unknown room class "${classRaw}"`);
    }
  } else if (wardRaw || classRaw) {
    warnings.push('Ward and class ignored for OPD rows');
  }
  const mobile_number = (row.mobile_number || '').trim();

  const department_name = (row.department_name || '').trim();
  if (department_name && !ctx.departmentNames.has(normalizeDeptName(department_name))) {
    warnings.push(`Department "${department_name}" not found in system`);
  }
  const doctor_name = (row.doctor_name || '').trim();
  if (doctor_name && !ctx.doctorNames.has(normalizeDoctorName(doctor_name))) {
    warnings.push(ctx.createMissingDoctors ? 'Doctor will be created' : 'Doctor not found');
  }

  const extra: Record<string, string> = {};
  const putExtra = (key: string, value: string) => { if (value) extra[key] = value; };
  putExtra('ac', (row.ac || '').trim());
  putExtra('pc', (row.pc || '').trim());
  putExtra('type', (row.visit_type_raw || '').trim());
  putExtra('corp_info', (row.corp_info || '').trim());
  putExtra('admission_time', admission_time);

  const action: 'insert' | 'update' | 'skip' =
    ctx.existingVisitKeys.has(visitKeyOf(uhid, visit_number)) ? 'update' : 'insert';

  return {
    rowIndex, uhid, patient_name, visit_number, patient_type,
    department_name, doctor_name, admission_date, opd_visit_date,
    mobile_number, ward_type, ward_class, age, extra,
    action, errors, warnings,
  };
}

export function detectDuplicates(rows: MappedVisit[]): MappedVisit[] {
  const seen = new Map<string, number>();
  for (const row of rows) {
    const key = visitKeyOf(row.uhid, row.visit_number);
    if (seen.has(key)) {
      row.errors.push('Duplicate visit within file');
    } else {
      seen.set(key, row.rowIndex);
    }
  }
  return rows;
}

export function generateIpdSampleCSV(): string {
  const headers = ['Case #', 'Ipd No.', 'AC', 'D.O.A./Time', 'Name', 'Age', 'Ward', 'Class', 'PC', 'Consulting Dr.', 'Type', 'Corp.Info'];
  const row1 = ['C-10234', 'IPD-5521', 'Y', '02/11/2026 10:15', 'RAMESH PATEL', '54', 'ICU', 'ICU', 'CASH', 'Dr. Shah', 'Cash', ''];
  const row2 = ['C-10235', 'IPD-5522', 'N', '03/11/2026 09:40', 'SUNITA DEVI', '61', 'Suite 4th', 'SINGLE', 'CASH', 'Dr. Mehta', 'Corporate', 'ACME Corp'];
  return [headers.join(','), row1.join(','), row2.join(',')].join('\n');
}

export function generateOpdSampleCSV(): string {
  const headers = ['UHID', 'Visit Number', 'Patient Name', 'Department', 'Doctor', 'Visit Date', 'Mobile Number'];
  const row1 = ['UHID001', 'V001', 'John Doe', 'Cardiology', 'Dr. Smith', '2026-01-15', '9876543210'];
  return [headers.join(','), row1.join(',')].join('\n');
}
