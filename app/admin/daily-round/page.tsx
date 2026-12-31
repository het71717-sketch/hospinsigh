'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useVoiceDictation, useVoiceRecorder } from '@/lib/voice';

const TAKEN_BY = ['Prakash Nayi (Manager)', 'Ketanbhai (Operation Executive)', 'Supervisor'];
const CATEGORIES = ['Wait Time', 'Staff Behavior', 'Cleanliness', 'Billing', 'Medical Care', 'Facilities', 'Food Services', 'Discharge Process', 'Communication', 'Other'];
const FLOORS = ['Basement', 'Ground', '1st', '2nd', '3rd', '4th', '5th'];
const today = () => new Date().toLocaleDateString('en-CA');
const empty = () => ({ id: '', round_date: today(), room_no: '', floor: '', relative_name: '', category: '', department: '', description: '', priority: 'Medium', resolution: 'In Progress', resolution_note: '', taken_by: '' });
type Form = ReturnType<typeof empty>;
type Round = Form & { resolved_at: string | null; submitted_at: string | null; discharged_at: string | null };
const box = 'w-full rounded-lg border border-gray-300 bg-white text-gray-900 px-3 py-2 text-sm';
const btn = 'rounded-lg px-4 py-2 text-sm font-semibold text-white';

export default function DailyRoundPage() {
  const [form, setForm] = useState<Form>(empty());
  const [rows, setRows] = useState<Round[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [messenger, setMessenger] = useState('');
  const [lang, setLang] = useState<'en' | 'hi' | 'gu'>('gu');
  const [find, setFind] = useState('');
  const [msg, setMsg] = useState('');
  const [takers, setTakers] = useState(TAKEN_BY);
  const voice = useVoiceDictation(lang);
  const recorder = useVoiceRecorder();
  const recording = recorder.recordingState === 'recording';
  const play = async (path: string) => {
    const { data } = await supabase.storage.from('round-voice').createSignedUrl(path, 300);
    if (data) window.open(data.signedUrl, '_blank'); else setMsg('Could not open the voice note.');
  };
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('daily_rounds').select('*').order('round_date', { ascending: false }).limit(500);
    if (error) setMsg(error.message);
    setRows((data as Round[]) || []);
  }, []);

  useEffect(() => {
    load();
    supabase.from('departments').select('name').eq('is_active', true).order('name').then(({ data }) => setDepartments((data || []).map((d) => d.name)));
    supabase.from('app_settings').select('value').eq('key', 'messenger_url').maybeSingle().then(({ data }) => setMessenger(data?.value || ''));
    supabase.from('app_settings').select('value').eq('key', 'round_taken_by').maybeSingle().then(({ data }) => { if (data?.value) setTakers(data.value.split('\n')); });
  }, [load]);

  useEffect(() => { if (voice.transcript) set('description', voice.transcript); }, [voice.transcript]);

  const save = async (submit: boolean) => {
    if (!form.room_no || !form.floor || !form.description.trim() || !form.taken_by || !(form.category || form.department)) {
      setMsg('Fill Room No., Floor, Category or Department, Description and Taken By.'); return;
    }
    if (form.resolution === 'Resolved' && !form.resolution_note?.trim()) { setMsg('Add a resolution note.'); return; }
    const { id, resolved_at, submitted_at, discharged_at, created_at, created_by, ...values } = form as Round & { created_at?: string; created_by?: string };
    const payload = {
      ...values,
      resolved_at: form.resolution === 'Resolved' ? resolved_at || new Date().toISOString() : null,
      submitted_at: submit ? new Date().toISOString() : submitted_at || null,
    };
    if (recorder.audioBlob) {
      const path = `${crypto.randomUUID()}.${recorder.audioBlob.type.includes('mp4') ? 'mp4' : 'webm'}`;
      const up = await supabase.storage.from('round-voice').upload(path, recorder.audioBlob);
      if (up.error) { setMsg(up.error.message); return; }
      Object.assign(payload, { voice_path: path });
    }
    const { error } = id ? await supabase.from('daily_rounds').update(payload).eq('id', id) : await supabase.from('daily_rounds').insert(payload);
    if (error) { setMsg(error.message); return; }
    voice.reset(); recorder.clear(); setForm(empty()); setMsg(submit ? 'Submitted to Management.' : 'Saved.'); load();
  };

  const discharge = async (r: Round) => {
    if (!window.confirm(`Final submit for room ${r.room_no}? All its entries will be locked.`)) return;
    let q = supabase.from('daily_rounds').update({ discharged_at: new Date().toISOString() }).eq('room_no', r.room_no).eq('floor', r.floor).is('discharged_at', null);
    q = r.relative_name ? q.eq('relative_name', r.relative_name) : q.eq('id', r.id);
    const { error } = await q;
    setMsg(error ? error.message : 'Final submit done.'); load();
  };

  const addMessenger = async () => {
    const url = window.prompt('Avron Messenger link (https://...)', messenger)?.trim();
    if (!url?.startsWith('https://')) return;
    const { error } = await supabase.from('app_settings').upsert({ key: 'messenger_url', value: url }, { onConflict: 'key' });
    if (error) setMsg('Only an admin can set the link.'); else setMessenger(url);
  };

  const shown = rows.filter((r) => `${r.round_date} ${r.floor} room ${r.room_no} ${r.relative_name} ${r.priority} ${r.resolution} ${r.taken_by}`.toLowerCase().includes(find.toLowerCase()));

  const exportCsv = () => {
    const keys = ['round_date', 'room_no', 'floor', 'relative_name', 'category', 'department', 'description', 'priority', 'resolution', 'resolution_note', 'taken_by', 'submitted_at', 'discharged_at'] as const;
    const cell = (v: unknown) => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [keys.join(','), ...shown.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }));
    a.download = `daily-rounds-${today()}.csv`; a.click();
  };

  const editTakers = async () => {
    const names = window.prompt('Names, separated by commas', takers.join(', '))?.split(',').map((n) => n.trim()).filter(Boolean);
    if (!names?.length) return;
    const { error } = await supabase.from('app_settings').upsert({ key: 'round_taken_by', value: names.join('\n') }, { onConflict: 'key' });
    if (error) setMsg('Only an admin can edit names.'); else setTakers(names);
  };

  // browser print keeps Gujarati and Hindi correct; choose "Save as PDF"
  const exportPdf = () => {
    const w = window.open('', '_blank');
    if (!w) { setMsg('Allow pop-ups to export the PDF.'); return; }
    const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const head = ['Date', 'Room', 'Floor', 'Relative', 'Category / Department', 'Description', 'Priority', 'Resolution', 'Taken By'];
    const body = shown.map((r) => `<tr>${[r.round_date, r.room_no, r.floor, r.relative_name, [r.category, r.department].filter(Boolean).join(' / '), r.description, r.priority, r.resolution, r.taken_by].map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('');
    w.document.write(`<meta charset="utf-8"><title>Daily Observation Round</title><style>@page{size:A4 landscape;margin:10mm}body{font:11px sans-serif}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:4px;text-align:left}tr{break-inside:avoid}</style><h2>Daily Observation Round</h2><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`);
    w.document.close(); w.print();
  };

  const select = (k: keyof Form, label: string, options: string[]) => (
    <label className="text-sm">{label}
      <select className={box} value={form[k] || ''} onChange={(e) => set(k, e.target.value)}>
        <option value="">Select...</option>{options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  );
  const input = (k: keyof Form, label: string, type = 'text') => (
    <label className="text-sm">{label}<input type={type} className={box} value={form[k] || ''} onChange={(e) => set(k, e.target.value)} /></label>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between">
        <h1 className="text-2xl font-bold">Daily Observation Round</h1>
        <Link href="/admin/complaints" className="text-sm underline">Old complaints (History)</Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {input('round_date', 'Date', 'date')}{input('room_no', 'Room No.')}{select('floor', 'Floor', FLOORS)}
        {input('relative_name', 'Patient Relative Name')}{select('category', 'Complaint Category', CATEGORIES)}{select('department', 'Department', departments)}
        <label className="text-sm sm:col-span-3">Description
          <textarea rows={3} className={box} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </label>
        <div className="flex gap-2 sm:col-span-3">
          <select className="rounded-lg border px-2 text-sm text-gray-900" value={lang} onChange={(e) => setLang(e.target.value as 'en' | 'hi' | 'gu')}>
            <option value="gu">ગુજરાતી</option><option value="hi">हिन्दी</option><option value="en">English</option>
          </select>
          <button className={`${btn} bg-slate-600`} onClick={() => voice.start(form.description)}>Speak</button>
          <button className={`${btn} bg-slate-600`} onClick={() => voice.stop()}>Stop</button>
          <button className={`${btn} bg-green-600`} onClick={() => (messenger ? window.open(messenger, '_blank', 'noopener') : setMsg('Messenger link not configured.'))}>Open Avron Messenger</button>
          <button className="text-sm underline" onClick={addMessenger}>Set link</button>
        </div>
        <div className="flex gap-3 items-center sm:col-span-3 text-sm">
          <button className={`${btn} bg-red-600`} onClick={() => (recording ? recorder.stop() : recorder.start())}>{recording ? 'Stop recording' : 'Record voice note'}</button>
          {recorder.audioUrl && <><audio controls src={recorder.audioUrl} /><button className="underline" onClick={recorder.clear}>Delete</button></>}
          {recorder.errorMessage}
        </div>
        {select('priority', 'Priority', ['Low', 'Medium', 'High', 'Critical'])}{select('resolution', 'Resolution', ['In Progress', 'Resolved'])}{select('taken_by', 'Daily Round Taken By', takers)}
        <button className="text-sm underline text-left" onClick={editTakers}>Edit names</button>
        {form.resolution === 'Resolved' && input('resolution_note', 'Resolution note')}
      </div>
      <div className="flex gap-2">
        <button className={`${btn} bg-sky-500`} onClick={() => save(false)}>Save</button>
        <button className={`${btn} bg-blue-800`} onClick={() => save(true)}>Submit to Management</button>
      </div>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
      <div className="flex gap-2">
        <input className={box} placeholder="Filter by date, floor, room, status, priority, taken by" value={find} onChange={(e) => setFind(e.target.value)} />
        <button className={`${btn} bg-slate-600`} onClick={exportCsv}>Excel</button>
        <button className={`${btn} bg-slate-600`} onClick={exportPdf}>PDF</button>
      </div>
      {shown.map((r) => (
        <div key={r.id} className="rounded-xl border p-4 text-sm">
          <b>{r.round_date} · Room {r.room_no}, {r.floor} floor · {r.priority} · {r.resolution}</b>
          <p>{r.description}</p>
          <p className="text-gray-500">{[r.relative_name, r.category, r.department, r.taken_by].filter(Boolean).join(' · ')}{r.submitted_at ? ' · Submitted' : ' · Draft'}{r.discharged_at ? ' · Discharged' : ''}</p>
          {!r.discharged_at && (
            <div className="mt-2 flex gap-4 underline">
              <button onClick={() => { setForm({ ...r }); window.scrollTo(0, 0); }}>Edit</button>
              {(r as { voice_path?: string }).voice_path && <button onClick={() => play((r as { voice_path?: string }).voice_path!)}>Play voice note</button>}
              <button onClick={() => discharge(r)}>Final Submit (Discharge)</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
