'use client';

import { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { DeveloperCredit } from '@/components/developer-credit';
import * as XLSX from 'xlsx';
import {
  detectColumnMapping, detectIpdCensusFormat, validateRow, detectDuplicates, sanitizeCell,
  generateIpdSampleCSV, generateOpdSampleCSV, normalizeDoctorName, normalizeDeptName,
  visitKeyOf, type MappedVisit, type FieldKey, FIELD_KEYS, FIELD_LABELS,
} from '@/lib/patient-import';
import {
  UploadCloud, FileSpreadsheet, ArrowRight, ArrowLeft, CheckCircle2,
  AlertTriangle, XCircle, Download, Loader2, FileDown, Filter,
} from 'lucide-react';

type Step = 'upload' | 'mapping' | 'preview' | 'importing' | 'summary';
type PatientTypeChoice = 'column' | 'IPD' | 'OPD';

interface ImportSummary {
  total: number;
  inserted: number;
  updated: number;
  skipped: number;
  rejected: number;
  errors: string[];
}

const BATCH_SIZE = 200;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Converts Excel date cells (JS Date, read with cellDates) to local-time strings. */
function toCellValue(v: unknown): unknown {
  if (v instanceof Date) {
    const date = `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
    const isMidnight = v.getHours() === 0 && v.getMinutes() === 0;
    return isMidnight ? date : `${date} ${pad2(v.getHours())}:${pad2(v.getMinutes())}`;
  }
  return v;
}

/** Distinct doctors named in valid rows that do not exist yet. Key -> display name. */
function collectMissingDoctors(rows: MappedVisit[], docMap: Map<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const v of rows) {
    if (v.errors.length > 0 || !v.doctor_name) continue;
    const key = normalizeDoctorName(v.doctor_name);
    if (!key || docMap.has(key) || out.has(key)) continue;
    out.set(key, v.doctor_name.replace(/\s+/g, ' ').trim());
  }
  return out;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export default function PatientImportPage() {
  const [step, setStep] = useState<Step>('upload');
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, FieldKey | ''>>({});
  const [mappedVisits, setMappedVisits] = useState<MappedVisit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; name: string; department_id: string | null }[]>([]);
  const [censusDetected, setCensusDetected] = useState(false);
  const [patientTypeChoice, setPatientTypeChoice] = useState<PatientTypeChoice>('column');
  const [createDoctors, setCreateDoctors] = useState(true);
  const [permCheck, setPermCheck] = useState<'loading' | 'allowed' | 'denied'>('loading');
  const [isAdmin, setIsAdmin] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setPermCheck('denied'); return; }
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
      if (profile?.role === 'admin') { setIsAdmin(true); setPermCheck('allowed'); return; }
      const { data: perms } = await supabase.from('user_import_permissions')
        .select('permission').eq('user_id', session.user.id);
      const hasPermission = (perms || []).some((p: { permission: string }) => p.permission === 'import_patient_excel');
      setCreateDoctors(false);
      setPermCheck(hasPermission ? 'allowed' : 'denied');
    })();
  }, []);

  const loadReferenceData = useCallback(async () => {
    const [deptRes, docRes] = await Promise.all([
      supabase.from('departments').select('id,name').eq('is_active', true).order('name'),
      supabase.from('doctors').select('id,name,department_id').eq('is_active', true).order('name'),
    ]);
    setDepartments(deptRes.data || []);
    setDoctors(docRes.data || []);
  }, []);

  const handleFile = useCallback(async (file: File) => {
    setError('');
    setLoading(true);
    try {
      if (file.size > 10 * 1024 * 1024) {
        setError('File too large. Maximum 10 MB.');
        setLoading(false);
        return;
      }
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
      if (json.length === 0) {
        setError('The file contains no data rows.');
        setLoading(false);
        return;
      }
      if (json.length > 5000) {
        setError('Too many rows. Maximum 5000 rows per import.');
        setLoading(false);
        return;
      }
      const cols = Object.keys(json[0]);
      const cleanedRows: Record<string, string>[] = json.map((row, idx) => {
        const obj: Record<string, string> = { rowIndex: String(idx + 2) };
        for (const col of cols) {
          obj[col] = sanitizeCell(toCellValue(row[col]));
        }
        return obj;
      });
      const census = detectIpdCensusFormat(cols);
      setCensusDetected(census);
      setPatientTypeChoice(census ? 'IPD' : 'column');
      setHeaders(cols);
      setRawRows(cleanedRows);
      setMapping(detectColumnMapping(cols));
      setFileName(file.name);
      setStep('mapping');
      await loadReferenceData();
    } catch {
      setError('Could not read the file. Please ensure it is a valid Excel or CSV file.');
    } finally {
      setLoading(false);
    }
  }, [loadReferenceData]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  /** Loads every existing visit key in pages of 1000 (no row cap). */
  const loadExistingKeys = async (): Promise<Set<string>> => {
    const keys = new Set<string>();
    for (let from = 0; ; from += 1000) {
      const { data, error: err } = await supabase.from('patient_visits')
        .select('uhid,visit_number')
        .order('id')
        .range(from, from + 999);
      if (err) throw err;
      const page = data || [];
      for (const v of page) keys.add(visitKeyOf(v.uhid, v.visit_number));
      if (page.length < 1000) break;
    }
    return keys;
  };

  const applyMapping = useCallback(async () => {
    setError('');
    if (patientTypeChoice === 'column' && !Object.values(mapping).includes('patient_type')) {
      setError('No column is mapped to "Patient Type". Map a column, or choose "All rows are IPD" or "All rows are OPD".');
      return;
    }
    setLoading(true);
    try {
      const deptMap = new Map(departments.map((d) => [normalizeDeptName(d.name), d.id]));
      const docMap = new Map(doctors.map((d) => [normalizeDoctorName(d.name), d.id]));
      const docDeptMap = new Map(doctors.map((d) => [normalizeDoctorName(d.name), d.department_id]));
      const deptNames = new Set(deptMap.keys());
      const docNames = new Set(docMap.keys());

      const existingKeys = await loadExistingKeys();

      const mapped: Record<string, string>[] = rawRows.map((row) => {
        const obj: Record<string, string> = {};
        for (const [col, field] of Object.entries(mapping)) {
          if (field) obj[field] = row[col] || '';
        }
        return obj;
      });

      const validated = mapped.map((row, idx) => validateRow(row, idx + 2, {
        departmentNames: deptNames,
        doctorNames: docNames,
        existingVisitKeys: existingKeys,
        defaultPatientType: patientTypeChoice === 'column' ? undefined : patientTypeChoice,
        createMissingDoctors: createDoctors,
      }));
      detectDuplicates(validated);

      for (const v of validated) {
        const docKey = v.doctor_name ? normalizeDoctorName(v.doctor_name) : '';
        const docId = docKey ? docMap.get(docKey) || null : null;
        const fileDeptId = v.department_name ? deptMap.get(normalizeDeptName(v.department_name)) || null : null;
        v.doctor_id = docId;
        // File department wins; otherwise use the matched doctor's department
        v.department_id = fileDeptId || (docId ? docDeptMap.get(docKey) || null : null);
        if (v.errors.length > 0) v.action = 'skip';
      }

      setMappedVisits(validated);
      setStep('preview');
    } catch (e) {
      const detail = (e as { message?: string })?.message;
      setError(`Failed to process the data${detail ? `: ${detail}` : ''}. Please check your file and mappings.`);
    } finally {
      setLoading(false);
    }
  }, [mapping, rawRows, departments, doctors, patientTypeChoice, createDoctors]);

  const runImport = useCallback(async () => {
    setStep('importing');
    setProgress(0);
    setError('');

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setError('Session expired. Please sign in again.'); setStep('preview'); return; }

    const validRows = mappedVisits.filter((v) => v.errors.length === 0 && v.action !== 'skip');
    const invalidRows = mappedVisits.filter((v) => v.errors.length > 0 || v.action === 'skip');
    const newRows = validRows.filter((v) => v.action === 'insert');
    const updateRows = validRows.filter((v) => v.action === 'update');

    let inserted = 0, updated = 0, rejected = 0;
    const skipped = invalidRows.length;
    const importErrors: string[] = [];
    let done = 0;
    const tick = () => { done++; setProgress(Math.round((done / Math.max(validRows.length, 1)) * 100)); };

    // Create import batch
    const { data: batch, error: batchInsertErr } = await supabase.from('import_batches').insert({
      filename: fileName,
      total_rows: mappedVisits.length,
      status: 'processing',
      created_by: session.user.id,
    }).select('id').single();
    if (batchInsertErr) {
      setError(`Could not start the import: ${batchInsertErr.message}`);
      setStep('preview');
      return;
    }
    const batchId = batch?.id || null;

    // Doctors: create missing ones once, before visits
    const docMap = new Map(doctors.map((d) => [normalizeDoctorName(d.name), d.id]));
    if (createDoctors) {
      const missing = collectMissingDoctors(validRows, docMap);
      if (missing.size > 0) {
        const { data: created, error: docErr } = await supabase.from('doctors')
          .insert(Array.from(missing.values()).map((name) => ({ name, department_id: null, is_active: true })))
          .select('id,name');
        if (docErr) importErrors.push(`Doctors could not be created: ${docErr.message}`);
        for (const d of created || []) docMap.set(normalizeDoctorName(d.name), d.id);
      }
    }

    const resolveDoctorId = (v: MappedVisit) => {
      if (v.doctor_id) return v.doctor_id;
      const key = v.doctor_name ? normalizeDoctorName(v.doctor_name) : '';
      return key ? docMap.get(key) || null : null;
    };

    const toPayload = (v: MappedVisit) => ({
      uhid: v.uhid,
      patient_name: v.patient_name,
      visit_number: v.visit_number,
      patient_type: v.patient_type,
      department_id: v.department_id || null,
      doctor_id: resolveDoctorId(v),
      admission_date: v.admission_date || null,
      opd_visit_date: v.opd_visit_date || null,
      mobile_number: v.mobile_number || null,
      age: v.age || null,
      ward_type: v.ward_type || null,
      ward_class: v.ward_class || null,
      extra: v.extra,
      import_batch_id: batchId,
      source: 'import',
    });

    // New visits: batches of 200, one-by-one fallback on error
    for (let i = 0; i < newRows.length; i += BATCH_SIZE) {
      const chunk = newRows.slice(i, i + BATCH_SIZE);
      const payloads = chunk.map(toPayload);
      const { error: batchErr } = await supabase.from('patient_visits').insert(payloads);
      if (!batchErr) {
        inserted += chunk.length;
        done += chunk.length;
        setProgress(Math.round((done / Math.max(validRows.length, 1)) * 100));
      } else {
        for (let j = 0; j < chunk.length; j++) {
          const { error: insErr } = await supabase.from('patient_visits').insert(payloads[j]);
          if (insErr) { importErrors.push(`Row ${chunk[j].rowIndex}: ${insErr.message}`); rejected++; }
          else inserted++;
          tick();
        }
      }
    }

    // Existing visits: updated one by one (feedback link is never touched)
    for (const v of updateRows) {
      const { data: upd, error: updErr } = await supabase.from('patient_visits')
        .update(Object.fromEntries(Object.entries(toPayload(v)).filter(([, val]) => val !== null && val !== '')))
        .ilike('uhid', escapeLike(v.uhid))
        .eq('visit_number', v.visit_number)
        .select('id');
      if (updErr) { importErrors.push(`Row ${v.rowIndex}: ${updErr.message}`); rejected++; }
      else if (!upd || upd.length === 0) { importErrors.push(`Row ${v.rowIndex}: existing visit not found`); rejected++; }
      else updated++;
      tick();
    }

    if (batchId) {
      await supabase.from('import_batches').update({
        inserted, updated, skipped, rejected, status: 'completed',
      }).eq('id', batchId);
    }

    await supabase.from('audit_logs').insert({
      table_name: 'patient_visits',
      action: 'patient_import_completed',
      changed_by: session.user.id,
      changed_by_name: session.user.email || '',
      new_value: { inserted, updated, skipped, rejected, total: mappedVisits.length },
      metadata: { batch_id: batchId, filename: fileName },
    });

    setSummary({
      total: mappedVisits.length,
      inserted, updated, skipped, rejected,
      errors: importErrors,
    });
    setStep('summary');
  }, [mappedVisits, fileName, doctors, createDoctors]);

  const downloadTemplate = (kind: 'ipd' | 'opd') => {
    const csv = kind === 'ipd' ? generateIpdSampleCSV() : generateOpdSampleCSV();
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = kind === 'ipd' ? 'ipd_census_template.csv' : 'opd_visit_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadErrorReport = () => {
    const errorRows = mappedVisits.filter((v) => v.errors.length > 0 || v.warnings.length > 0);
    const lines = ['Row,Case #,IPD No.,Errors,Warnings'];
    for (const r of errorRows) {
      lines.push([
        r.rowIndex, r.uhid, r.visit_number,
        `"${r.errors.join('; ').replace(/"/g, '""')}"`,
        `"${r.warnings.join('; ').replace(/"/g, '""')}"`,
      ].join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'import_errors.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    setStep('upload');
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setMappedVisits([]);
    setSummary(null);
    setError('');
    setCensusDetected(false);
    setPatientTypeChoice('column');
    setCreateDoctors(isAdmin);
    if (fileRef.current) fileRef.current.value = '';
  };

  // Doctors that will be created on import (preview only)
  const docMapForPreview = useMemo(
    () => new Map(doctors.map((d) => [normalizeDoctorName(d.name), d.id])),
    [doctors]
  );
  const newDoctorMap = useMemo(
    () => (createDoctors && step === 'preview' ? collectMissingDoctors(mappedVisits, docMapForPreview) : new Map<string, string>()),
    [createDoctors, step, mappedVisits, docMapForPreview]
  );

  const visibleFields = FIELD_KEYS.filter((f) => f !== 'visit_type_raw' || censusDetected);
  const stepNum = { upload: 1, mapping: 2, preview: 3, importing: 4, summary: 4 }[step];

  if (permCheck === 'loading') {
    return <div className="flex items-center justify-center h-64 text-[#00AEEF] animate-pulse text-sm">Checking permissions...</div>;
  }
  if (permCheck === 'denied') {
    return (
      <div className="max-w-2xl mx-auto text-center py-16">
        <AlertTriangle className="w-12 h-12 text-[#ED1C24] mx-auto mb-4" />
        <h1 className="text-xl font-bold text-[#0B2345] dark:text-white">Access Denied</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">You do not have permission to import patient visits. Please contact an administrator to request access.</p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Patient Visit Import</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Import IPD census or OPD visits from Excel or CSV files for verified feedback workflows.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
          <button onClick={() => downloadTemplate('ipd')} className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EBF5FB] text-[#087CC1] text-sm font-semibold hover:bg-[#D6EDF8] transition-colors">
            <Download className="w-4 h-4" /> Download IPD template
          </button>
          <button onClick={() => downloadTemplate('opd')} className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#EBF5FB] text-[#087CC1] text-sm font-semibold hover:bg-[#D6EDF8] transition-colors">
            <Download className="w-4 h-4" /> Download OPD template
          </button>
        </div>
      </div>

      {/* Step indicator */}
      <div className="flex items-center gap-2 sm:gap-4 text-sm">
        {['Upload', 'Map Columns', 'Preview & Validate', 'Import'].map((label, i) => (
          <div key={label} className="flex items-center gap-2 sm:gap-4">
            <div className={`flex items-center gap-2 ${i + 1 <= stepNum ? 'text-[#00AEEF]' : 'text-gray-400'}`}>
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${i + 1 <= stepNum ? 'bg-[#00AEEF] text-white' : 'bg-gray-200 dark:bg-white/10 text-gray-400'}`}>
                {i + 1 < stepNum ? <CheckCircle2 className="w-4 h-4" /> : i + 1}
              </div>
              <span className="hidden sm:inline font-medium">{label}</span>
            </div>
            {i < 3 && <div className={`h-0.5 w-4 sm:w-12 ${i + 1 < stepNum ? 'bg-[#00AEEF]' : 'bg-gray-200 dark:bg-white/10'}`} />}
          </div>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 border border-[#DCE4EC] dark:border-white/10 text-sm text-gray-600 dark:text-gray-300">
            <p className="font-semibold text-[#0B2345] dark:text-white mb-1">IPD census format (13 columns)</p>
            <p className="text-xs">Case #, Ipd No., AC, D.O.A./Time, Name, Age, Ward, Class, PC, Consulting Dr., Type, Corp.Info</p>
            <p className="text-xs mt-2">OPD files use: UHID, Visit Number, Patient Name, Department, Doctor, Visit Date, Mobile Number (or any header names that match these).</p>
          </div>
          <div
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
            className="border-2 border-dashed border-[#DCE4EC] dark:border-white/10 rounded-2xl p-8 sm:p-12 text-center hover:border-[#00AEEF] transition-colors cursor-pointer"
            onClick={() => fileRef.current?.click()}
          >
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
            {loading ? (
              <Loader2 className="w-12 h-12 text-[#00AEEF] animate-spin mx-auto" />
            ) : (
              <UploadCloud className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            )}
            <p className="text-sm font-semibold text-[#0B2345] dark:text-white mb-1">
              {loading ? 'Reading file...' : 'Click or drag a file to upload'}
            </p>
            <p className="text-xs text-gray-400">Supports .xlsx, .xls, .csv — max 5000 rows, 10 MB</p>
          </div>
        </div>
      )}

      {/* Step 2: Mapping */}
      {step === 'mapping' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 border border-[#DCE4EC] dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <FileSpreadsheet className="w-5 h-5 text-[#00AEEF]" />
              <h2 className="font-bold text-[#0B2345] dark:text-white">Map Columns</h2>
              {censusDetected && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-900/20 text-[#16845B]">IPD census format detected</span>
              )}
            </div>
            <p className="text-xs text-gray-500 mb-4">File: {fileName} · {rawRows.length} rows detected. We auto-detected the mapping — adjust if needed.</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
              <div className="flex items-center gap-2 sm:col-span-2">
                <label className="text-sm font-semibold text-[#0B2345] dark:text-white w-44 shrink-0">Patient type for this file</label>
                <select
                  value={patientTypeChoice}
                  onChange={(e) => setPatientTypeChoice(e.target.value as PatientTypeChoice)}
                  className="flex-1 min-w-0 border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white"
                >
                  <option value="column">Use the column in my file</option>
                  <option value="IPD">All rows are IPD</option>
                  <option value="OPD">All rows are OPD</option>
                </select>
              </div>
              {isAdmin ? (
                <label className="flex items-center gap-2 text-sm text-[#0B2345] dark:text-white sm:col-span-2">
                  <input type="checkbox" checked={createDoctors} onChange={(e) => setCreateDoctors(e.target.checked)} className="rounded" />
                  Create doctors that are not in the system
                </label>
              ) : (
                <p className="text-xs text-gray-500 dark:text-gray-400 sm:col-span-2">Doctors not yet in the system will be imported without a doctor link. An administrator can add them later in Doctors.</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleFields.map((field) => {
                const col = Object.entries(mapping).find(([, f]) => f === field)?.[0] || '';
                return (
                  <div key={field} className="flex items-center gap-2">
                    <label className="text-sm font-semibold text-[#0B2345] dark:text-white w-44 shrink-0">{FIELD_LABELS[field]}</label>
                    <select
                      value={col}
                      onChange={(e) => {
                        setMapping((prev) => {
                          const next = { ...prev };
                          for (const [k, v] of Object.entries(next)) {
                            if (v === field) next[k] = '';
                          }
                          next[e.target.value] = field;
                          return next;
                        });
                      }}
                      className="flex-1 min-w-0 border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-transparent text-[#0B2345] dark:text-white"
                    >
                      <option value="">— Skip —</option>
                      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <button onClick={() => setStep('upload')} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#DCE4EC] dark:border-white/10 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5">
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <button onClick={applyMapping} disabled={loading} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00AEEF] text-white text-sm font-bold hover:bg-[#0099D6] disabled:opacity-60">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
              {loading ? 'Processing...' : 'Validate & Preview'}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Preview */}
      {step === 'preview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total', value: mappedVisits.length, icon: FileSpreadsheet, color: 'text-[#0B2345]' },
              { label: 'New', value: mappedVisits.filter((v) => v.action === 'insert' && v.errors.length === 0).length, icon: CheckCircle2, color: 'text-[#16845B]' },
              { label: 'Update', value: mappedVisits.filter((v) => v.action === 'update' && v.errors.length === 0).length, icon: ArrowRight, color: 'text-[#00AEEF]' },
              { label: 'Warnings', value: mappedVisits.filter((v) => v.warnings.length > 0 && v.errors.length === 0).length, icon: AlertTriangle, color: 'text-[#D97706]' },
              { label: 'Duplicates', value: mappedVisits.filter((v) => v.errors.includes('Duplicate visit within file')).length, icon: AlertTriangle, color: 'text-[#D97706]' },
              { label: 'Errors', value: mappedVisits.filter((v) => v.errors.length > 0).length, icon: XCircle, color: 'text-[#ED1C24]' },
            ].map((s) => (
              <div key={s.label} className="bg-white dark:bg-[#0F2035] rounded-xl p-3 border border-[#DCE4EC] dark:border-white/10">
                <s.icon className={`w-4 h-4 ${s.color} mb-1`} />
                <div className={`text-xl font-bold ${s.color}`}>{s.value}</div>
                <div className="text-xs text-gray-400">{s.label}</div>
              </div>
            ))}
          </div>

          {newDoctorMap.size > 0 && (
            <div className="flex items-center gap-2 text-[#D97706] bg-amber-50 dark:bg-amber-900/20 rounded-xl px-4 py-3 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {newDoctorMap.size} new doctors will be created (no department yet - assign them in Admin &gt; Doctors)
            </div>
          )}

          <div className="flex items-center gap-2">
            <button onClick={downloadErrorReport} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-[#ED1C24] text-xs font-semibold hover:bg-red-100">
              <FileDown className="w-3.5 h-3.5" /> Error Report
            </button>
          </div>

          <div className="bg-white dark:bg-[#0F2035] rounded-2xl border border-[#DCE4EC] dark:border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead>
                  <tr className="bg-[#F5F7FA] dark:bg-white/5 text-left text-xs text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-2 font-semibold">Row</th>
                    <th className="px-3 py-2 font-semibold">Case #</th>
                    <th className="px-3 py-2 font-semibold">IPD No.</th>
                    <th className="px-3 py-2 font-semibold">Name</th>
                    <th className="px-3 py-2 font-semibold">Admission</th>
                    <th className="px-3 py-2 font-semibold">Ward / Class</th>
                    <th className="px-3 py-2 font-semibold">Doctor</th>
                    <th className="px-3 py-2 font-semibold">Action</th>
                    <th className="px-3 py-2 font-semibold">Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {mappedVisits.slice(0, 100).map((v) => {
                    const docKey = v.doctor_name ? normalizeDoctorName(v.doctor_name) : '';
                    const docStatus = !v.doctor_name ? '—'
                      : v.doctor_id ? 'Matched'
                      : newDoctorMap.has(docKey) && v.errors.length === 0 ? 'Will be created'
                      : 'Not found';
                    const docColor = docStatus === 'Matched' ? 'text-[#16845B]' : docStatus === 'Will be created' ? 'text-[#D97706]' : docStatus === 'Not found' ? 'text-[#ED1C24]' : 'text-gray-400';
                    const admissionTime = v.extra.admission_time;
                    const admissionLabel = v.admission_date || v.opd_visit_date || '—';
                    const wardClassLabel = [v.ward_type, v.ward_class].filter(Boolean).join(' / ') || '-';
                    return (
                      <tr key={v.rowIndex} className="border-t border-[#DCE4EC] dark:border-white/5">
                        <td className="px-3 py-2 text-gray-400">{v.rowIndex}</td>
                        <td className="px-3 py-2 font-mono text-xs">{v.uhid}</td>
                        <td className="px-3 py-2 font-mono text-xs">{v.visit_number}</td>
                        <td className="px-3 py-2 truncate max-w-[160px]">{v.patient_name}</td>
                        <td className="px-3 py-2 text-xs">
                          {admissionLabel}{admissionTime && <span className="text-gray-400"> {admissionTime}</span>}
                        </td>
                        <td className="px-3 py-2 text-xs">{wardClassLabel}</td>
                        <td className={`px-3 py-2 text-xs font-semibold ${docColor}`}>
                          {v.doctor_name || '—'}
                          {v.doctor_name && <span className="block font-normal">{docStatus}</span>}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`text-xs font-semibold ${v.action === 'insert' ? 'text-[#16845B]' : v.action === 'update' ? 'text-[#00AEEF]' : 'text-[#ED1C24]'}`}>
                            {v.action === 'skip' ? 'Skip' : v.action}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          {v.errors.length > 0 && <span className="text-[#ED1C24]" title={v.errors.join('; ')}>{v.errors.length} error(s)</span>}
                          {v.errors.length > 0 && v.warnings.length > 0 && <br />}
                          {v.warnings.length > 0 && <span className="text-[#D97706]" title={v.warnings.join('; ')}>{v.warnings.length} warning(s)</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {mappedVisits.length > 100 && (
              <p className="text-xs text-gray-400 p-3 text-center">Showing first 100 rows of {mappedVisits.length}</p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button onClick={() => setStep('mapping')} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#DCE4EC] dark:border-white/10 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5">
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
            <button
              onClick={runImport}
              disabled={mappedVisits.filter((v) => v.errors.length === 0 && v.action !== 'skip').length === 0}
              className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#16845B] text-white text-sm font-bold hover:bg-[#0F6B48] disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" /> Confirm & Import {mappedVisits.filter((v) => v.errors.length === 0 && v.action !== 'skip').length} Records
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Importing */}
      {step === 'importing' && (
        <div className="flex flex-col items-center justify-center py-16">
          <Loader2 className="w-12 h-12 text-[#00AEEF] animate-spin mb-4" />
          <p className="text-sm font-semibold text-[#0B2345] dark:text-white">Importing patient visits...</p>
          <div className="w-full max-w-xs mt-4">
            <div className="h-2 bg-gray-200 dark:bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-[#00AEEF] transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
            <p className="text-xs text-gray-400 text-center mt-2">{progress}%</p>
          </div>
        </div>
      )}

      {/* Step 5: Summary */}
      {step === 'summary' && summary && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 border border-[#DCE4EC] dark:border-white/10 text-center">
            <CheckCircle2 className="w-14 h-14 text-[#16845B] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-[#0B2345] dark:text-white">Import Complete</h2>
            <p className="text-sm text-gray-500 mt-1">{fileName} · {summary.total} rows processed</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Inserted', value: summary.inserted, color: 'text-[#16845B]' },
              { label: 'Updated', value: summary.updated, color: 'text-[#00AEEF]' },
              { label: 'Skipped', value: summary.skipped, color: 'text-gray-400' },
              { label: 'Rejected', value: summary.rejected, color: 'text-[#ED1C24]' },
              { label: 'Total', value: summary.total, color: 'text-[#0B2345] dark:text-white' },
            ].map((s) => (
              <div key={s.label} className="bg-white dark:bg-[#0F2035] rounded-xl p-4 border border-[#DCE4EC] dark:border-white/10 text-center">
                <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
                <div className="text-xs text-gray-400">{s.label}</div>
              </div>
            ))}
          </div>
          {summary.errors.length > 0 && (
            <div className="bg-red-50 dark:bg-red-900/20 rounded-xl p-4">
              <p className="text-sm font-semibold text-[#ED1C24] mb-2">Import Errors ({summary.errors.length})</p>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {summary.errors.slice(0, 20).map((e, i) => (
                  <p key={i} className="text-xs text-[#ED1C24]">{e}</p>
                ))}
                {summary.errors.length > 20 && <p className="text-xs text-gray-400">...and {summary.errors.length - 20} more</p>}
              </div>
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-3">
            <button onClick={reset} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00AEEF] text-white text-sm font-bold hover:bg-[#0099D6]">
              <UploadCloud className="w-4 h-4" /> Import Another File
            </button>
            <a href="/admin/patient-visits" className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#DCE4EC] dark:border-white/10 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50">
              <Filter className="w-4 h-4" /> Manage Visits
            </a>
          </div>
        </div>
      )}
      <DeveloperCredit />
    </div>
  );
}
