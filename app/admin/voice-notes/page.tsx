'use client';

import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import { Mic2, Play, Pause, Eye, Trash2, User, Clock, CheckCircle2 } from 'lucide-react';

interface VoiceNote {
  id: string;
  response_id: string;
  storage_path: string;
  duration_seconds: number | null;
  transcription: string | null;
  consent_given: boolean;
  reviewed_at: string | null;
  reviewed_by: string | null;
  is_deleted: boolean;
  created_at: string;
  patient_name?: string;
  department_name?: string;
  language?: string;
}

export default function VoiceNotesPage() {
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'reviewed'>('pending');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => { load(); }, [filter]);

  const load = async () => {
    setLoading(true);
    let q = supabase.from('voice_notes')
      .select('*, feedback_responses(patient_name, department_name_raw, language)')
      .eq('is_deleted', false)
      .order('created_at', { ascending: false });
    if (filter === 'pending') q = q.is('reviewed_at', null);
    if (filter === 'reviewed') q = q.not('reviewed_at', 'is', null);

    const { data, error } = await q;
    if (error) {
      setNotes([]);
      setLoading(false);
      return;
    }
    const enriched = (data || []).map((n: Record<string, unknown>) => {
      const resp = n.feedback_responses as { patient_name?: string; department_name_raw?: string; language?: string } | null;
      return {
        ...n,
        patient_name: resp?.patient_name || '—',
        department_name: resp?.department_name_raw || '—',
        language: resp?.language || '—',
        feedback_responses: undefined,
      } as unknown as VoiceNote;
    });
    setNotes(enriched);
    setLoading(false);
  };

  const getSignedUrl = async (id: string, path: string) => {
    if (audioUrls[id]) return audioUrls[id];
    const { data, error } = await supabase.storage.from('voice-notes').createSignedUrl(path, 300);
    if (error || !data?.signedUrl) return null;
    setAudioUrls((prev) => ({ ...prev, [id]: data.signedUrl }));
    return data.signedUrl;
  };

  const togglePlay = async (note: VoiceNote) => {
    if (playingId === note.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (audioRef.current) { audioRef.current.pause(); }
    const url = await getSignedUrl(note.id, note.storage_path);
    if (!url) return;
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.play();
    setPlayingId(note.id);
    audio.onended = () => setPlayingId(null);
  };

  const markReviewed = async (id: string) => {
    const { data: { session } } = await supabase.auth.getSession();
    const { error } = await supabase.from('voice_notes').update({
      reviewed_at: new Date().toISOString(),
      reviewed_by: session?.user?.id || null,
    }).eq('id', id);
    if (error) return;
    await load();
  };

  const softDelete = async (id: string) => {
    if (!confirm('Mark this voice note as deleted? This cannot be undone.')) return;
    const { error } = await supabase.from('voice_notes').update({ is_deleted: true }).eq('id', id);
    if (error) return;
    await load();
  };

  const fmtDuration = (s: number | null) => {
    if (!s) return '—';
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  const langLabel: Record<string, string> = { en: 'English', hi: 'Hindi', gu: 'Gujarati' };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Voice Notes</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">Review patient voice recordings</p>
        </div>
        <div className="flex items-center gap-1 bg-white dark:bg-[#0F2035] border border-[#DCE4EC] dark:border-white/10 rounded-xl p-1 overflow-x-auto max-w-full">
          {(['all', 'pending', 'reviewed'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all capitalize whitespace-nowrap ${filter === f ? 'bg-[#00AEEF] text-white' : 'text-gray-500 hover:text-[#0B2345]'}`}>
              {f}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array(4).fill(0).map((_, i) => (
            <div key={i} className="bg-white dark:bg-[#0F2035] rounded-2xl p-5 animate-pulse">
              <div className="h-4 bg-gray-200 dark:bg-white/10 rounded w-48 mb-2" />
              <div className="h-3 bg-gray-100 dark:bg-white/5 rounded w-32" />
            </div>
          ))}
        </div>
      ) : notes.length === 0 ? (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-12 text-center text-gray-400 shadow-sm">
          <Mic2 className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No voice notes {filter !== 'all' ? `with status "${filter}"` : ''}</p>
          <p className="text-sm mt-1">Voice notes appear here when patients record them during feedback.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <div key={note.id} className="bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm p-5">
              <div className="flex items-start gap-4">
                {/* Play button */}
                <button onClick={() => togglePlay(note)}
                  className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 transition-all ${playingId === note.id ? 'bg-[#ED1C24] text-white' : 'bg-[#EBF5FB] text-[#00AEEF] hover:bg-[#00AEEF] hover:text-white'}`}>
                  {playingId === note.id ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2 flex-wrap">
                    <span className="font-semibold text-[#0B2345] dark:text-white text-sm flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-[#00AEEF]" /> {note.patient_name}
                    </span>
                    <span className="text-xs text-gray-400">{note.department_name}</span>
                    <span className="text-xs font-medium bg-[#EBF5FB] text-[#00AEEF] px-2 py-0.5 rounded-full">
                      {langLabel[note.language || ''] || note.language}
                    </span>
                    <span className="text-xs text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {fmtDuration(note.duration_seconds)}
                    </span>
                    <span className="text-xs text-gray-400">{format(new Date(note.created_at), 'MMM d, yyyy h:mm a')}</span>
                  </div>

                  {/* Waveform visual placeholder */}
                  <div className="h-8 flex items-center gap-0.5 mb-3">
                    {Array.from({ length: 40 }, (_, i) => (
                      <div key={i} className="flex-1 rounded-full bg-[#DCE4EC] dark:bg-white/10"
                        style={{ height: `${20 + Math.sin(i * 0.8) * 12 + Math.random() * 8}%` }} />
                    ))}
                  </div>

                  {note.transcription && (
                    <div className="bg-[#F5F7FA] dark:bg-white/5 rounded-xl p-3 mb-3">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Transcription</p>
                      <p className="text-sm text-[#0B2345] dark:text-white">{note.transcription}</p>
                    </div>
                  )}

                  {note.reviewed_at && (
                    <div className="flex items-center gap-1 text-xs text-[#16845B]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Reviewed {format(new Date(note.reviewed_at), 'MMM d, yyyy')}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 shrink-0">
                  {!note.reviewed_at && (
                    <button onClick={() => markReviewed(note.id)}
                      className="flex items-center gap-1.5 text-xs font-semibold bg-emerald-50 text-[#16845B] hover:bg-emerald-100 px-3 py-2 rounded-xl transition-all">
                      <Eye className="w-3.5 h-3.5" /> Mark Reviewed
                    </button>
                  )}
                  <button onClick={() => softDelete(note.id)}
                    className="flex items-center gap-1.5 text-xs font-semibold bg-red-50 text-[#ED1C24] hover:bg-red-100 px-3 py-2 rounded-xl transition-all">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
