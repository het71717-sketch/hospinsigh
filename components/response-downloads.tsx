'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

type Answer = { question_snapshot?: { text_en?: string }; answer_value?: string | null; answer_values?: unknown; rating_value?: number | null; is_na?: boolean };
type Row = { id: string; response_number: string | null; patient_name: string | null; department_name_raw: string | null; doctor_name_raw: string | null; submitted_at: string; status: string; feedback_answers: Answer[] };
const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');

// browser print shapes Gujarati and Hindi correctly
function printForm(r: Row) {
  const w = window.open('', '_blank');
  if (!w) { window.alert('Allow pop-ups to download the form.'); return; }
  const info = [['Patient', r.patient_name], ['Department', r.department_name_raw], ['Doctor', r.doctor_name_raw], ['Date', new Date(r.submitted_at).toLocaleString('en-IN')], ['Status', r.status]];
  const answers = r.feedback_answers.map((a) => [a.question_snapshot?.text_en, a.is_na ? 'N/A' : a.rating_value ?? a.answer_value ?? (Array.isArray(a.answer_values) ? a.answer_values.join(', ') : '')]);
  const table = (rows: unknown[][]) => `<table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  w.document.write(`<meta charset="utf-8"><title>${esc(r.response_number || r.patient_name)}</title><style>@page{size:A4;margin:12mm}body{font:12px sans-serif}table{width:100%;border-collapse:collapse;margin-bottom:12px}td,th{border:1px solid #999;padding:5px;text-align:left;vertical-align:top;white-space:pre-wrap}th{width:45%}tr{break-inside:avoid}</style><h2>Avron Hospitals - Feedback Form ${esc(r.response_number)}</h2>${table(info)}${table(answers)}`);
  w.document.close(); w.print();
}

export function ResponseDownloads({ from, to }: { from: string; to: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const load = async () => {
    const { data, error: e } = await supabase.from('feedback_responses')
      .select('id, response_number, patient_name, department_name_raw, doctor_name_raw, submitted_at, status, feedback_answers(question_snapshot, answer_value, answer_values, rating_value, is_na)')
      .gte('submitted_at', `${from}T00:00:00+05:30`).lte('submitted_at', `${to}T23:59:59+05:30`).order('submitted_at', { ascending: false }).limit(500);
    setError(e?.message || ''); setRows((data as unknown as Row[]) || []);
  };
  return (
    <div className="rounded-2xl border p-4 space-y-2">
      <button className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white" onClick={load}>Show individual forms</button>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {rows?.length === 0 && <p className="text-sm">No responses in these dates.</p>}
      {rows?.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-3 border-b py-1 text-sm">
          <span className="truncate">{r.response_number} · {r.patient_name} · {r.department_name_raw} · {r.submitted_at.slice(0, 10)}</span>
          <button className="shrink-0 underline" onClick={() => printForm(r)}>Download Form</button>
        </div>
      ))}
    </div>
  );
}
