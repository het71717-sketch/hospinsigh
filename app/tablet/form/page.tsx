'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { AvronLogo } from '@/components/avron-logo';
import { DeveloperCredit } from '@/components/developer-credit';
import { useTranslation, type Lang } from '@/lib/translations';
import { useVoiceDictation, useVoiceRecorder } from '@/lib/voice';
import { supabase } from '@/lib/supabase';
import { QuestionInput } from '@/components/question-input';
import type { FormQuestion } from '@/lib/feedback-forms';
import { QuestionAttachments } from '@/components/tablet/question-attachments';
import { releasePendingAttachment, uploadFeedbackAttachments, type PendingAttachment } from '@/lib/feedback-attachments';
import {
  Mic, MicOff, Play, Pause, Trash2,
  ChevronLeft, ChevronRight, CheckCircle, AlertCircle,
  Volume2, Pencil
} from 'lucide-react';
import { isQuestionVisible, type AnswerValue } from '@/lib/feedback-forms';

interface Question {
  id: string;
  order_index: number;
  type: string;
  required: boolean;
  text_en: string;
  text_hi: string | null;
  text_gu: string | null;
  section: string | null;
  section_hi: string | null;
  section_gu: string | null;
  conditional_on_question_id: string | null;
  conditional_on_value: string | null;
}

interface Answer {
  questionId: string;
  ratingValue?: number;
  textValue?: string;
  isNa?: boolean;
}

const FOUR_LEVEL_OPTIONS = [
  { value: 4, labelKey: 'excellent' as const },
  { value: 3, labelKey: 'good' as const },
  { value: 2, labelKey: 'fair' as const },
  { value: 1, labelKey: 'poor' as const },
];

const SMILEY_OPTIONS = [
  { value: 1, emoji: '😞', labelKey: 'veryPoor' as const },
  { value: 2, emoji: '😕', labelKey: 'poor' as const },
  { value: 3, emoji: '😐', labelKey: 'fair' as const },
  { value: 4, emoji: '😊', labelKey: 'good' as const },
  { value: 5, emoji: '😄', labelKey: 'excellent' as const },
];

const devLog = (event: string, data: Record<string, string | number | boolean>) => {
  if (process.env.NODE_ENV !== 'production') console.debug('[feedback-form]', event, data);
};

export default function TabletForm() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>('en');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showVoiceNote, setShowVoiceNote] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [editFromReview, setEditFromReview] = useState(false);
  const [voiceConsent, setVoiceConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [responseNumber, setResponseNumber] = useState('');
  const [attachments, setAttachments] = useState<Record<string, PendingAttachment[]>>({});
  const navLockRef = useRef(false);
  const submitLockRef = useRef(false);
  const [countdown, setCountdown] = useState(15);
  const [validationError, setValidationError] = useState('');
  const [uploadNotice, setUploadNotice] = useState('');
  const [patientSummary, setPatientSummary] = useState<{ name: string; uhid: string; dept: string; doctor: string; ward: string } | null>(null);
  const [takenBy, setTakenBy] = useState('');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    supabase.from('departments').select('id,name').eq('is_active', true).order('name').then(({ data }) => setDepartments(data || []));
  }, []);

  const tr = useTranslation(lang);
  const dictation = useVoiceDictation(lang);
  const recorder = useVoiceRecorder();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const session = sessionStorage.getItem('avron_session');
    if (!session) { router.replace('/tablet'); return; }
    const s = JSON.parse(session);
    if (!s.patient) { router.replace('/tablet/identify'); return; }
    setLang(s.patient.lang || 'en');
    setPatientSummary({
      name: s.patient.patientName || '',
      uhid: s.patient.patientId || '',
      dept: s.patient.departmentName || '',
      doctor: s.patient.doctorName || '',
      ward: s.patient.visitCategory === 'INPATIENT' ? [s.patient.wardType, s.patient.roomNumber].filter(Boolean).join(' / ') : '',
    });
    loadForm(s.patient.visitCategory, s.draft);
  }, []);

  // Countdown effect
  useEffect(() => {
    if (submitted && countdown <= 0) {
      sessionStorage.removeItem('avron_session');
      router.replace('/tablet');
    }
  }, [submitted, countdown, router]);

  useEffect(() => {
    if (submitted) {
      const timer = setInterval(() => {
        setCountdown((c) => Math.max(0, c - 1));
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [submitted]);

  const loadForm = async (category: 'OPD' | 'INPATIENT', draft?: { answers: Record<string, Answer>; currentIdx: number }) => {
    const { data: forms, error: fe } = await supabase
      .from('feedback_forms')
      .select('id')
      .eq('is_active', true)
      .eq('status', 'published')
      .eq('audience_type', 'PATIENT')
      .eq('form_type', category === 'INPATIENT' ? 'IPD' : 'OPD')
      .order('sort_order', { ascending: true })
      .limit(1);

    const form = forms?.[0];
    if (fe || !form) { setError('loadError'); setLoading(false); return; }

    const { data: qs, error: qe } = await supabase
      .from('feedback_questions')
      .select('*')
      .eq('form_id', form.id)
      .eq('is_active', true)
      .order('order_index');

    if (qe || !qs) { setError('loadError'); setLoading(false); return; }

    setQuestions(qs);
    if (draft) {
      const validIds = new Set(qs.map((q) => q.id));
      const restored: Record<string, Answer> = {};
      for (const [qid, ans] of Object.entries(draft.answers)) {
        if (validIds.has(qid)) restored[qid] = ans;
      }
      setAnswers(restored);
      if (draft.currentIdx < qs.length) setCurrentIdx(draft.currentIdx);
      const session = sessionStorage.getItem('avron_session');
      if (session) {
        const s = JSON.parse(session);
        delete s.draft;
        sessionStorage.setItem('avron_session', JSON.stringify(s));
      }
    }
    setLoading(false);
  };

  const getQuestionText = (q: Question) => {
    if (lang === 'hi' && q.text_hi) return q.text_hi;
    if (lang === 'gu' && q.text_gu) return q.text_gu;
    return q.text_en;
  };

  const getSectionText = (q: Question) => {
    if (lang === 'hi' && q.section_hi) return q.section_hi;
    if (lang === 'gu' && q.section_gu) return q.section_gu;
    return q.section;
  };

  const setAnswer = (qId: string, ans: Partial<Answer>) => {
    setAnswers((prev) => { const cur = prev[qId]; return { ...prev, [qId]: { ...cur, questionId: qId, ...ans } }; });
    setValidationError('');
  };

  const removeAttachment = (qId: string, id: string) => {
    const target = attachments[qId]?.find((a) => a.id === id);
    if (target) releasePendingAttachment(target);
    setAttachments((prev) => ({ ...prev, [qId]: (prev[qId] ?? []).filter((a) => a.id !== id) }));
  };

  // Ignores repeat taps for a short window so one tap moves exactly one step and the button never stays locked.
  const advance = (step: () => void) => {
    if (navLockRef.current) return;
    navLockRef.current = true;
    devLog('nav', { index: currentIdx, reviewMode, showVoiceNote });
    step();
    setTimeout(() => { navLockRef.current = false; }, 400);
  };

  const visibleQuestions = useMemo(() => {
    return questions.filter((q) => {
      const answerMap: Record<string, AnswerValue> = {};
      for (const [qid, a] of Object.entries(answers)) {
        if (a.ratingValue !== undefined) answerMap[qid] = a.ratingValue;
        else if (a.textValue) answerMap[qid] = a.textValue;
        else if (a.isNa) answerMap[qid] = 'N/A';
      }
      return isQuestionVisible(q as unknown as import('@/lib/feedback-forms').FormQuestion, answerMap, questions as unknown as import('@/lib/feedback-forms').FormQuestion[]);
    });
  }, [questions, answers]);

  const currentQ = visibleQuestions[currentIdx];
  const isLast = currentIdx === visibleQuestions.length - 1;
  const isFirst = currentIdx === 0;

  // Reset dictation on question change
  useEffect(() => {
    dictation.reset();
  }, [currentIdx]);

  // Copy dictation transcript into answer
  useEffect(() => {
    if (dictation.transcript && currentQ?.type === 'text') {
      setAnswer(currentQ.id, { textValue: dictation.transcript, isNa: false });
    }
  }, [dictation.transcript]);

  const goForward = () => {
    if (isLast || editFromReview) {
      setReviewMode(true);
      setEditFromReview(false);
    } else {
      setCurrentIdx((i) => i + 1);
      setValidationError('');
    }
  };

  const handleNext = () => {
    const ans = answers[currentQ.id];
    if (currentQ.required && !ans?.isNa && ans?.ratingValue === undefined && !ans?.textValue?.trim()) {
      setValidationError(tr.selectAnswer);
      return;
    }
    advance(goForward);
  };

  const handleSkip = () => {
    setAnswer(currentQ.id, { isNa: true, ratingValue: undefined, textValue: '' });
    advance(goForward);
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || submitted) return;
    submitLockRef.current = true;
    setSubmitting(true);
    setValidationError('');

    try {
      const { data: { session: staffSession } } = await supabase.auth.getSession();
      if (!staffSession) {
        setValidationError('Session expired, please sign in again.');
        router.replace('/login');
        return;
      }

      const session = JSON.parse(sessionStorage.getItem('avron_session') || '{}') as {
        patient?: {
          patientId: string;
          patientName: string;
          doctorId: string;
          doctorName: string;
          departmentId: string;
          departmentName: string;
          visitCategory: 'OPD' | 'INPATIENT';
          visitFromDate: string;
          visitToDate?: string;
          wardType: string;
          roomNumber: string;
          lang: Lang;
          visitId: string | null;
        };
        startedAt?: string;
      };
      const patient = session.patient;
      if (!patient || !session.startedAt) {
        setValidationError(tr.submissionError);
        return;
      }

      const overallRating = visibleQuestions.find((q) => q.order_index === 1)
        ? answers[visibleQuestions.find((q) => q.order_index === 1)!.id]?.ratingValue ?? null
        : null;
      const recQ = visibleQuestions.find((q) => q.type === 'scale');
      const recScore = recQ ? answers[recQ.id]?.ratingValue ?? null : null;

      const answersJson = visibleQuestions.map((q) => {
        const ans = answers[q.id] || {};
        return {
          questionId: q.id,
          textValue: (q.type === 'multi' ? ans.textValue?.replace(/\n/g, '; ') : ans.textValue) || null,
          ratingValue: ans.ratingValue ?? null,
          isNa: ans.isNa || false,
        };
      });

      const isIpd = patient.visitCategory === 'INPATIENT';
      const { data: responseId, error: rpcError } = await supabase.rpc('submit_feedback', {
        p_session_id: session.startedAt,
        p_patient_id: patient.patientId,
        p_patient_name: patient.patientName,
        p_department_id: patient.departmentId,
        p_doctor_id: patient.doctorId,
        p_visit_category: patient.visitCategory,
        p_visit_from_date: patient.visitFromDate,
        p_visit_to_date: patient.visitToDate || patient.visitFromDate,
        p_language: patient.lang,
        p_overall_rating: overallRating,
        p_recommendation_score: recScore,
        p_answers: answersJson,
        p_ward_type: isIpd ? (patient.wardType || null) : null,
        p_room_number: isIpd ? (patient.roomNumber || null) : null,
        p_patient_visit_id: patient.visitId || null,
      });

      if (rpcError || !responseId) {
        devLog('submit:rpc_failed', { code: rpcError?.code ?? 'none' });
        setValidationError(rpcError?.message || tr.submissionError);
        return;
      }

      try {
      if (recorder.audioBlob && voiceConsent) {
        const ext = recorder.audioBlob.type.includes('mp4') ? 'm4a' : recorder.audioBlob.type.includes('ogg') ? 'ogg' : 'webm';
        const path = `voice-notes/${responseId}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('voice-notes')
          .upload(path, recorder.audioBlob, { contentType: recorder.audioBlob.type || 'audio/webm' });

        if (uploadErr) {
          setUploadNotice('Your feedback was saved, but the voice note could not be uploaded.');
        } else {
          const { error: insertErr } = await supabase.from('voice_notes').insert({
            response_id: responseId,
            storage_path: path,
            duration_seconds: recorder.duration,
            consent_given: true,
          });
          if (insertErr) {
            setUploadNotice('Your feedback was saved, but the voice note could not be uploaded.');
          }
        }
      }

      const pending = Object.values(attachments).flat();
      if (pending.length > 0) {
        const savedIds = new Set(await uploadFeedbackAttachments(responseId, staffSession.user.id, pending));
        if (savedIds.size < pending.length) {
          setUploadNotice((prev) => [prev, tr.attachUploadFailed].filter(Boolean).join(' '));
        }
        pending.filter((a) => savedIds.has(a.id)).forEach(releasePendingAttachment);
        setAttachments((prev) => Object.fromEntries(
          Object.entries(prev).map(([qid, list]) => [qid, list.filter((a) => !savedIds.has(a.id))]),
        ));
      }

      const { data: saved } = await supabase
        .from('feedback_responses')
        .select('response_number')
        .eq('id', responseId)
        .maybeSingle();
      setResponseNumber(saved?.response_number ?? '');
      } catch {
        setUploadNotice((prev) => [prev, 'Your feedback was saved, but some follow-up steps did not complete.'].filter(Boolean).join(' '));
      }
      setSubmitted(true);
    } catch {
      setValidationError(tr.submissionError);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data: { session: authSession } } = await supabase.auth.getSession();
        const userId = authSession?.user.id;
        if (!userId) return;
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name,email')
          .eq('id', userId)
          .maybeSingle();
        const name = profile?.full_name || profile?.email || '';
        if (!cancelled && name) setTakenBy(name);
      } catch {
        if (!cancelled) setTakenBy('');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleEditDetails = () => {
    const session = sessionStorage.getItem('avron_session');
    if (session) {
      const s = JSON.parse(session);
      s.draft = { answers, currentIdx };
      sessionStorage.setItem('avron_session', JSON.stringify(s));
    }
    router.push('/tablet/identify');
  };

  const PatientSummaryCard = () => {
    if (!patientSummary) return null;
    return (
      <div className="mb-4">
        <div className="flex items-center justify-between bg-[#EBF5FB] dark:bg-[#00AEEF]/10 rounded-xl px-4 py-3">
          <div className="text-xs text-gray-600 dark:text-gray-300 min-w-0 truncate">
            <span className="font-semibold text-[#0B2345] dark:text-white">{patientSummary.name}</span>
            {' · '}
            <span className="font-mono">{patientSummary.uhid}</span>
            {' · '}
            <span>{patientSummary.dept}</span>
            {' · '}
            <span>{patientSummary.doctor}</span>
            {patientSummary.ward && <>{' · '}<span>{patientSummary.ward}</span></>}
          </div>
          <button onClick={handleEditDetails} className="flex items-center gap-1 text-[#00AEEF] text-xs font-semibold hover:text-[#0099D6] shrink-0 ml-2">
            <Pencil className="w-3.5 h-3.5" /> {tr.editDetails}
          </button>
        </div>
        {takenBy && (
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 px-1">
            {tr.feedbackTakenBy}: <span className="font-semibold text-[#0B2345] dark:text-white">{takenBy}</span>
          </p>
        )}
      </div>
    );
  };

  // ── Thank You Screen ──────────────────────────────────────
  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#EBF5FB] to-[#F5F7FA] flex flex-col items-center justify-center text-center px-8">
        <div className="bg-white rounded-3xl shadow-xl p-12 max-w-lg w-full">
          <CheckCircle className="w-20 h-20 text-[#16845B] mx-auto mb-6" />
          <h1 className="text-4xl font-bold text-[#0B2345] mb-4">{tr.thankYou}</h1>
          <p className="text-gray-600 mb-4">{tr.thankYouMessage}</p>
          {responseNumber && (
            <div className="mb-6">
              <p className="text-xs text-gray-400 mb-1">{tr.referenceNumber}</p>
              <div className="bg-[#F5F7FA] rounded-2xl px-6 py-3 font-mono text-sm text-[#0B2345] font-bold tracking-wider">
                {responseNumber}
              </div>
            </div>
          )}
          <p className="text-gray-500 mb-6">{tr.thankYouSubtitle}</p>
          {uploadNotice && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4 text-sm text-amber-700">
              {uploadNotice}
            </div>
          )}
          <p className="text-sm text-gray-400">
            {tr.autoReturn} {countdown} {tr.seconds}
          </p>
          <div className="mt-4 h-1.5 bg-[#DCE4EC] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#00AEEF] transition-all duration-1000"
              style={{ width: `${((15 - countdown) / 15) * 100}%` }}
            />
          </div>
          <div className="mt-6 pt-4 border-t border-[#DCE4EC]">
            <DeveloperCredit />
          </div>
        </div>
      </div>
    );
  }

  // ── Loading ───────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA]">
        <div className="text-[#00AEEF] text-xl font-semibold animate-pulse">Loading form...</div>
      </div>
    );
  }

  if (error || visibleQuestions.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F7FA] gap-4">
        <AlertCircle className="w-12 h-12 text-[#ED1C24]" />
        <p className="text-[#0B2345] text-lg font-semibold">{tr.loadError}</p>
        <button onClick={() => router.push('/tablet')} className="text-[#00AEEF] underline">Go back</button>
      </div>
    );
  }

  // ── Review Screen ─────────────────────────────────────────
  if (reviewMode) {
    const hasUnansweredRequired = visibleQuestions.some((q) => q.required && !answers[q.id]?.isNa && answers[q.id]?.ratingValue === undefined && !answers[q.id]?.textValue?.trim());
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
        <FormHeader lang={lang} step={visibleQuestions.length + 1} total={visibleQuestions.length + 1} onEditDetails={handleEditDetails} />
        <div className="flex-1 flex items-start justify-center p-4 sm:p-8 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-lg p-5 sm:p-8 max-w-2xl w-full">
            <h2 className="text-2xl font-bold text-[#0B2345] mb-2">{tr.reviewAnswers}</h2>
            <p className="text-gray-500 mb-4">{tr.reviewSubtitle}</p>
            <PatientSummaryCard />
            <div className="space-y-3">
              {visibleQuestions.map((q, idx) => {
                const ans = answers[q.id];
                let answerText = '';
                let isEmpty = false;
                if (ans?.isNa) {
                  answerText = tr.notApplicable;
                } else if (ans?.ratingValue !== undefined) {
                  if (q.type === 'smiley') {
                    const opt = SMILEY_OPTIONS.find((o) => o.value === ans.ratingValue);
                    answerText = opt ? `${opt.emoji} ${tr[opt.labelKey]}` : `${ans.ratingValue}/5`;
                  } else if (q.type === 'four_level') {
                    const opt = FOUR_LEVEL_OPTIONS.find((o) => o.value === ans.ratingValue);
                    answerText = opt ? tr[opt.labelKey] : '';
                  } else {
                    answerText = `${ans.ratingValue}/10`;
                  }
                } else if (ans?.textValue?.trim()) {
                  answerText = ans.textValue;
                } else {
                  answerText = tr.noAnswer;
                  isEmpty = true;
                }
                return (
                  <div key={q.id} className="flex items-start justify-between gap-3 border-b border-[#DCE4EC] pb-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-gray-400 mb-0.5">{tr.question} {idx + 1}</div>
                      <div className="text-sm font-semibold text-[#0B2345] mb-1">{getQuestionText(q)}</div>
                      <div className={`text-sm ${isEmpty && q.required ? 'text-[#ED1C24]' : isEmpty ? 'text-gray-400' : 'text-gray-700'}`}>
                        {answerText}
                      </div>
                    </div>
                    <button
                      onClick={() => { setEditFromReview(true); setReviewMode(false); setCurrentIdx(idx); }}
                      className="flex items-center gap-1 text-[#00AEEF] text-xs font-semibold hover:text-[#0099D6] shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" /> {tr.edit}
                    </button>
                  </div>
                );
              })}
            </div>
            {hasUnansweredRequired && (
              <p className="text-[#ED1C24] text-sm mt-4 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" /> {tr.unansweredRequired}
              </p>
            )}
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => { setReviewMode(false); setCurrentIdx(visibleQuestions.length - 1); }}
                className="flex-1 flex items-center justify-center gap-2 border-2 border-[#DCE4EC] text-[#4A4A4A] font-semibold py-4 rounded-2xl hover:border-[#00AEEF] transition-all text-lg touch-target"
              >
                <ChevronLeft className="w-5 h-5" /> {tr.back}
              </button>
              <button
                onClick={() => { setReviewMode(false); setShowVoiceNote(true); }}
                disabled={hasUnansweredRequired}
                className="flex-[2] flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-bold py-4 rounded-2xl hover:bg-[#0099D6] transition-all text-lg shadow-md touch-target disabled:opacity-60"
              >
                {tr.continue} <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Voice Note Screen ─────────────────────────────────────
  if (showVoiceNote) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
        <FormHeader lang={lang} step={visibleQuestions.length + 1} total={visibleQuestions.length + 1} onEditDetails={undefined} />
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="bg-white rounded-3xl shadow-lg p-5 sm:p-8 max-w-xl w-full">
            <Volume2 className="w-10 h-10 text-[#00AEEF] mb-4" />
            <h2 className="text-2xl font-bold text-[#0B2345] mb-2">{tr.voiceNote}</h2>
            <p className="text-gray-500 mb-6">{tr.voiceNoteDesc}</p>

            <div className="flex flex-col items-center gap-4 py-6">
              {(recorder.recordingState === 'idle' || recorder.recordingState === 'error') && (
                <button
                  onClick={recorder.start}
                  className="w-24 h-24 rounded-full bg-[#00AEEF] text-white flex items-center justify-center shadow-xl hover:bg-[#0099D6] transition-all active:scale-95"
                >
                  <Mic className="w-10 h-10" />
                </button>
              )}
              {recorder.recordingState === 'error' && (
                <p className="text-[#ED1C24] text-sm font-medium text-center">{recorder.errorMessage || tr.micError}</p>
              )}
              {recorder.recordingState === 'recording' && (
                <>
                  <div className="w-24 h-24 rounded-full bg-[#ED1C24] text-white flex items-center justify-center shadow-xl animate-pulse">
                    <Mic className="w-10 h-10" />
                  </div>
                  <p className="text-[#ED1C24] font-semibold">{tr.recordingInProgress} {recorder.duration}s</p>
                  <button onClick={recorder.stop} className="flex items-center gap-2 bg-[#0B2345] text-white px-6 py-3 rounded-2xl font-semibold">
                    <MicOff className="w-5 h-5" /> {tr.stopRecording}
                  </button>
                </>
              )}
              {recorder.recordingState === 'stopped' && recorder.audioUrl && (
                <>
                  <p className="text-[#16845B] font-semibold">{tr.recordingDone} ({recorder.duration}s)</p>
                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        if (!audioRef.current) audioRef.current = new Audio(recorder.audioUrl!);
                        if (isPlaying) { audioRef.current.pause(); setIsPlaying(false); }
                        else { audioRef.current.play(); setIsPlaying(true); audioRef.current.onended = () => setIsPlaying(false); }
                      }}
                      className="flex items-center gap-2 bg-[#00AEEF] text-white px-5 py-3 rounded-2xl font-semibold"
                    >
                      {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />} {tr.playback}
                    </button>
                    <button onClick={recorder.clear} className="flex items-center gap-2 border-2 border-[#DCE4EC] text-[#ED1C24] px-5 py-3 rounded-2xl font-semibold hover:border-[#ED1C24]">
                      <Trash2 className="w-5 h-5" /> {tr.deleteRecording}
                    </button>
                  </div>
                  <button onClick={() => { recorder.clear(); }} className="text-sm text-gray-400 underline">{tr.recordAgain}</button>

                  <label className="flex items-start gap-3 mt-4 cursor-pointer text-left">
                    <input
                      type="checkbox"
                      checked={voiceConsent}
                      onChange={(e) => setVoiceConsent(e.target.checked)}
                      className="mt-1 w-5 h-5 rounded accent-[#00AEEF]"
                    />
                    <span className="text-sm text-gray-600">{tr.voiceConsent}</span>
                  </label>
                </>
              )}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => { setShowVoiceNote(false); setReviewMode(true); }}
                className="flex-1 flex items-center justify-center gap-2 border-2 border-[#DCE4EC] text-[#4A4A4A] font-semibold py-4 rounded-2xl hover:border-[#00AEEF] transition-all text-lg touch-target"
              >
                <ChevronLeft className="w-5 h-5" /> {tr.back}
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting || recorder.recordingState === 'recording'}
                className="flex-2 flex-[2] flex items-center justify-center gap-2 bg-[#16845B] text-white font-bold py-4 rounded-2xl hover:bg-[#127050] transition-all text-lg shadow-md touch-target disabled:opacity-60"
              >
                <CheckCircle className="w-5 h-5" />
                {submitting ? tr.submitting : tr.submitFeedback}
              </button>
            </div>
            {validationError && (
              <p className="text-[#ED1C24] text-center mt-3 font-medium">{validationError}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Question Screen ───────────────────────────────────────
  const q = currentQ;
  const qText = getQuestionText(q);
  const section = getSectionText(q);
  const ans = answers[q.id] || {};
  const progress = ((currentIdx + 1) / visibleQuestions.length) * 100;

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
      <FormHeader lang={lang} step={currentIdx + 1} total={visibleQuestions.length} onEditDetails={handleEditDetails} />

      {/* Progress bar */}
      <div className="h-1.5 bg-[#DCE4EC]">
        <div className="h-full bg-[#00AEEF] transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className="flex-1 flex items-center justify-center p-8">
        <div className="bg-white rounded-3xl shadow-lg p-5 sm:p-8 max-w-2xl w-full">
          <PatientSummaryCard />

          {section && (
            <div className="inline-flex items-center bg-[#EBF5FB] text-[#00AEEF] text-xs font-bold px-3 py-1 rounded-full mb-4 uppercase tracking-widest">
              {section}
            </div>
          )}

          <p className="text-xs text-gray-400 mb-2 font-medium">
            {tr.question} {currentIdx + 1} {tr.of} {visibleQuestions.length}
            {!q.required && <span className="ml-2 text-gray-300">({tr.skip})</span>}
          </p>
          <h2 className="text-2xl font-bold text-[#0B2345] mb-8 leading-snug">{qText}</h2>

          {/* Smiley rating */}
          {q.type === 'smiley' && (
            <div className="flex justify-center gap-3 flex-wrap">
              {SMILEY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setAnswer(q.id, { ratingValue: opt.value, isNa: false })}
                  className={`smiley-btn ${ans.ratingValue === opt.value ? 'selected' : ''}`}
                >
                  <span className="text-5xl">{opt.emoji}</span>
                  <span className={`text-xs font-semibold mt-1 ${ans.ratingValue === opt.value ? 'text-[#00AEEF]' : 'text-gray-500'}`}>
                    {tr[opt.labelKey]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Scale 0-10 NPS */}
          {q.type === 'scale' && (
            <div>
              <div className="flex justify-between text-xs text-gray-400 mb-2 px-1">
                <span>{tr.notLikely}</span>
                <span>{tr.veryLikely}</span>
              </div>
              <div className="flex gap-2 flex-wrap justify-center">
                {Array.from({ length: 11 }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => setAnswer(q.id, { ratingValue: i, isNa: false })}
                    className={`w-12 h-12 rounded-xl border-2 text-base font-bold transition-all touch-target
                      ${ans.ratingValue === i
                        ? 'bg-[#00AEEF] border-[#00AEEF] text-white scale-110'
                        : i <= 6 ? 'border-[#DCE4EC] text-gray-600 hover:border-[#ED1C24] hover:text-[#ED1C24]'
                        : i <= 8 ? 'border-[#DCE4EC] text-gray-600 hover:border-[#D97706] hover:text-[#D97706]'
                        : 'border-[#DCE4EC] text-gray-600 hover:border-[#16845B] hover:text-[#16845B]'
                      }`}
                  >
                    {i}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Text field with dictation */}
          {!['smiley', 'scale', 'text', 'long_text', 'four_level'].includes(q.type) && (
            <QuestionInput
              lang={lang}
              question={q as unknown as FormQuestion}
              departments={departments}
              value={q.type === 'multi' ? (ans.textValue ? ans.textValue.split('\n') : []) : ans.ratingValue ?? ans.textValue ?? null}
              onChange={(v) => setAnswer(q.id, {
                ratingValue: typeof v === 'number' ? v : undefined,
                textValue: Array.isArray(v) ? v.join('\n') : typeof v === 'string' ? v : '',
                isNa: false,
              })}
            />
          )}

          {(q.type === 'text' || q.type === 'long_text') && (
            <div>
              <div className="relative">
                <textarea
                  value={ans.textValue ?? ''}
                  onChange={(e) => setAnswer(q.id, { textValue: e.target.value, isNa: false })}
                  placeholder={tr.typeHere}
                  rows={4}
                  className="w-full border border-[#DCE4EC] rounded-2xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[#00AEEF] resize-none pr-14"
                />
                {dictation.isSupported && (
                  <button
                    onClick={() => {
                      if (dictation.state === 'listening') dictation.stop();
                      else dictation.start(ans.textValue || '');
                    }}
                    className={`absolute right-3 bottom-3 w-10 h-10 rounded-full flex items-center justify-center transition-all
                      ${dictation.state === 'listening' ? 'bg-[#ED1C24] text-white animate-pulse' : 'bg-[#00AEEF] text-white hover:bg-[#0099D6]'}`}
                  >
                    {dictation.state === 'listening' ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </button>
                )}
              </div>
              {dictation.state === 'listening' && (
                <p className="text-[#00AEEF] text-sm mt-1 animate-pulse">{tr.listening}</p>
              )}
              {!dictation.isSupported && (
                <p className="text-gray-400 text-xs mt-1">{tr.micUnsupported}</p>
              )}
              {(dictation.state === 'done' || dictation.state === 'processing') && (
                <button onClick={() => { dictation.reset(); setAnswer(q.id, { textValue: '' }); }}
                  className="text-xs text-gray-400 underline mt-1">
                  {tr.clearDictation}
                </button>
              )}
            </div>
          )}

          {/* Four-level rating */}
          {q.type === 'four_level' && (
            <div className="grid grid-cols-2 gap-3">
              {FOUR_LEVEL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setAnswer(q.id, { ratingValue: opt.value, isNa: false })}
                  className={`py-5 rounded-2xl border-2 text-lg font-bold transition-all touch-target ${ans.ratingValue === opt.value ? 'bg-[#00AEEF] border-[#00AEEF] text-white shadow-md' : 'border-[#DCE4EC] text-[#0B2345] hover:border-[#00AEEF]'}`}
                >
                  {tr[opt.labelKey]}
                </button>
              ))}
            </div>
          )}

          <QuestionAttachments
            questionId={q.id}
            items={attachments[q.id] ?? []}
            tr={tr}
            onAdd={(items) => setAttachments((prev) => ({ ...prev, [q.id]: [...(prev[q.id] ?? []), ...items] }))}
            onRemove={(id) => removeAttachment(q.id, id)}
          />

          {/* Validation error */}
          {validationError && (
            <p className="text-[#ED1C24] font-medium mt-4 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" /> {validationError}
            </p>
          )}

          {/* Navigation */}
          <div className="flex gap-3 mt-8">
            {!isFirst && (
              <button
                onClick={() => advance(() => { setCurrentIdx((i) => i - 1); setValidationError(''); })}
                className="flex items-center gap-2 border-2 border-[#DCE4EC] text-[#4A4A4A] font-semibold py-4 px-6 rounded-2xl hover:border-[#00AEEF] transition-all touch-target"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {!q.required && (
              <button
                onClick={handleSkip}
                className="flex items-center gap-2 border-2 border-[#DCE4EC] text-gray-400 font-medium py-4 px-5 rounded-2xl hover:border-gray-400 transition-all text-sm touch-target"
              >
                {tr.notApplicable}
              </button>
            )}
            <button
              onClick={handleNext}
              className="flex-1 flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-bold py-4 rounded-2xl hover:bg-[#0099D6] transition-all text-lg shadow-md touch-target"
            >
              {(isLast || editFromReview) ? tr.reviewAnswers : tr.next}
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FormHeader({ lang, step, total, onEditDetails }: { lang: Lang; step: number; total: number; onEditDetails?: () => void }) {
  const router = useRouter();
  const tr = useTranslation(lang);
  return (
    <div className="flex items-center justify-between px-4 sm:px-8 py-4 bg-white border-b border-[#DCE4EC]">
      <AvronLogo variant="full" size="sm" />
      <div className="text-center">
        <span className="text-sm font-semibold text-[#0B2345]">{tr.feedbackForm}</span>
        <div className="text-xs text-gray-400">{tr.question} {step} {tr.of} {total}</div>
      </div>
      {onEditDetails ? (
        <button onClick={onEditDetails} className="flex items-center gap-1 text-[#00AEEF] text-sm font-medium hover:text-[#0099D6]">
          <Pencil className="w-3.5 h-3.5" /> {tr.editDetails}
        </button>
      ) : (
        <button onClick={() => { if (confirm('Cancel feedback and return home?')) { sessionStorage.removeItem('avron_session'); router.replace('/tablet'); } }}
          className="text-gray-400 hover:text-[#ED1C24] text-sm font-medium">{tr.cancel}</button>
      )}
    </div>
  );
}