'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { QuestionInput } from '@/components/question-input';
import { AvronLogo } from '@/components/avron-logo';
import { useTranslation } from '@/lib/translations';
import {
  ChevronRight, ChevronLeft, CheckCircle, AlertCircle, Briefcase,
  Loader2, Star,
} from 'lucide-react';
import {
  isQuestionVisible, isAnswerEmpty, QUESTION_TYPE_LABELS,
  type FormQuestion, type AnswerValue, type QuestionType,
} from '@/lib/feedback-forms';

interface StaffForm {
  id: string;
  title: string;
  description: string | null;
  template_type: string | null;
  questions: FormQuestion[];
}

interface StaffApiResponse {
  forms?: StaffForm[];
  error?: string;
}

const STAFF_FUNCTION_URL = '/api/staff-feedback';
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const STAR_COUNT = 5;

export default function StaffFormPage() {
  const router = useRouter();
  const [lang] = useState<'en' | 'hi' | 'gu'>('en');
  const tr = useTranslation(lang);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [forms, setForms] = useState<StaffForm[]>([]);
  const [selectedForm, setSelectedForm] = useState<StaffForm | null>(null);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [countdown, setCountdown] = useState(10);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [employeeName, setEmployeeName] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    const session = sessionStorage.getItem('avron_session');
    if (!session) { router.replace('/tablet'); return; }
    const s = JSON.parse(session);
    if (s.audience !== 'staff' || !s.staffPassword) { router.replace('/tablet'); return; }
    setStaffPassword(s.staffPassword);
    loadForms(s.staffPassword);
  }, []);

  useEffect(() => {
    if (submitted && countdown <= 0) {
      sessionStorage.removeItem('avron_session');
      router.replace('/tablet');
    }
  }, [submitted, countdown, router]);

  useEffect(() => {
    if (submitted) {
      const timer = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
      return () => clearInterval(timer);
    }
  }, [submitted]);

  const loadForms = async (password: string) => {
    try {
      const res = await fetch(STAFF_FUNCTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ANON_KEY}` },
        body: JSON.stringify({ action: 'list', password }),
      });
      if (!res.ok) { setError('Could not load staff forms.'); setLoading(false); return; }
      const data = await res.json() as StaffApiResponse;
      setForms(data.forms || []);
      setLoading(false);
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  };

  const loadDepartments = async (formQuestions: FormQuestion[]) => {
    if (!formQuestions.some((q) => q.type === 'department')) return;
    try {
      const { supabase } = await import('@/lib/supabase');
      const { data } = await supabase.from('departments').select('id,name').eq('is_active', true).order('name');
      setDepartments(data || []);
    } catch { /* ignore */ }
  };

  const selectForm = (form: StaffForm) => {
    setSelectedForm(form);
    const sorted = [...form.questions].sort((a, b) => a.order_index - b.order_index);
    setQuestions(sorted);
    setAnswers({});
    setCurrentIdx(-1);
    setValidationError('');
    loadDepartments(sorted);
  };

  const visibleQuestions = useMemo(() => {
    return questions.filter((q) => q.type !== 'section' && isQuestionVisible(q, answers, questions));
  }, [questions, answers]);

  const currentQ = visibleQuestions[currentIdx];
  const isLast = currentIdx === visibleQuestions.length - 1;

  const setAnswer = (qId: string, value: AnswerValue) => {
    setAnswers((prev) => ({ ...prev, [qId]: value }));
    setValidationError('');
  };

  const handleNext = () => {
    if (!currentQ) return;
    if (currentQ.required && isAnswerEmpty(answers[currentQ.id])) {
      setValidationError('Please answer this question to continue.');
      return;
    }
    if (isLast) {
      handleSubmit();
    } else {
      setCurrentIdx((i) => i + 1);
      setValidationError('');
    }
  };

  const handleSubmit = async () => {
    if (submitting || submitted) return;
    if (!selectedForm) return;
    setSubmitting(true);
    setValidationError('');

    if (!isAnonymous && !employeeName.trim()) {
      setValidationError('Please enter your name, or choose to submit anonymously.');
      setSubmitting(false);
      return;
    }

    const answerPayload = visibleQuestions.map((q) => ({
      questionId: q.id,
      value: answers[q.id] ?? null,
    }));

    try {
      const res = await fetch(STAFF_FUNCTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ANON_KEY}` },
        body: JSON.stringify({
          action: 'submit',
          password: staffPassword,
          formId: selectedForm.id,
          answers: answerPayload,
          isAnonymous,
          employeeName: employeeName.trim(),
        }),
      });

      if (res.status === 401) {
        setValidationError('Session expired. Please go back and re-enter the staff password.');
        setSubmitting(false);
        return;
      }

      if (!res.ok) {
        const data = await res.json() as { error?: string };
        setValidationError(data.error || 'Could not submit feedback. Please try again.');
        setSubmitting(false);
        return;
      }

      setSubmitted(true);
    } catch {
      setValidationError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA]">
        <div className="text-[#00AEEF] text-xl font-semibold animate-pulse">Loading staff forms...</div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#EBF5FB] to-[#F5F7FA] flex flex-col items-center justify-center text-center px-8">
        <div className="bg-white rounded-3xl shadow-xl p-12 max-w-lg w-full">
          <CheckCircle className="w-20 h-20 text-[#16845B] mx-auto mb-6" />
          <h1 className="text-4xl font-bold text-[#0B2345] mb-4">Thank You</h1>
          <p className="text-gray-600 mb-4">Your staff feedback has been recorded.</p>
          <p className="text-gray-500 mb-6">Your input helps improve the workplace for everyone.</p>
          <p className="text-sm text-gray-400">Returning to home in {countdown} seconds...</p>
          <div className="mt-4 h-1.5 bg-[#DCE4EC] rounded-full overflow-hidden">
            <div className="h-full bg-[#00AEEF] transition-all duration-1000" style={{ width: `${((10 - countdown) / 10) * 100}%` }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || (forms.length === 0 && !selectedForm)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F5F7FA] gap-4">
        <AlertCircle className="w-12 h-12 text-[#ED1C24]" />
        <p className="text-[#0B2345] text-lg font-semibold">{error || 'No staff forms are currently available.'}</p>
        <button onClick={() => router.push('/tablet')} className="text-[#00AEEF] underline">Go back</button>
      </div>
    );
  }

  if (!selectedForm) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-8 py-4 bg-white border-b border-[#DCE4EC]">
          <AvronLogo variant="full" size="sm" />
          <span className="text-sm font-semibold text-[#0B2345] flex items-center gap-2"><Briefcase className="w-4 h-4" /> Staff Feedback</span>
        </div>
        <div className="flex-1 flex items-start justify-center p-4 sm:p-8 overflow-y-auto">
          <div className="max-w-2xl w-full my-4">
            <h2 className="text-2xl font-bold text-[#0B2345] mb-2">Select a feedback form</h2>
            <p className="text-gray-500 mb-6">Choose the form that best matches your feedback.</p>
            <div className="space-y-3">
              {forms.map((f) => (
                <button key={f.id} onClick={() => selectForm(f)}
                  className="w-full text-left bg-white rounded-2xl shadow-sm p-5 hover:shadow-md hover:border-[#00AEEF] border-2 border-transparent transition-all active:scale-[0.99]">
                  <h3 className="text-lg font-bold text-[#0B2345]">{f.title}</h3>
                  {f.description && <p className="text-sm text-gray-400 mt-1">{f.description}</p>}
                  <p className="text-xs text-[#00AEEF] mt-2 font-medium">{f.questions.filter((q) => q.type !== 'section').length} questions</p>
                </button>
              ))}
            </div>
            <button onClick={() => router.push('/tablet')}
              className="mt-6 flex items-center gap-2 text-gray-400 hover:text-[#00AEEF] text-sm font-medium">
              <ChevronLeft className="w-4 h-4" /> Cancel and go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (currentIdx === -1 || !currentQ) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
        <StaffFormHeader title={selectedForm.title} onBack={() => { setSelectedForm(null); setQuestions([]); setAnswers({}); setCurrentIdx(0); }} />
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="bg-white rounded-3xl shadow-lg p-8 max-w-xl w-full">
            <h2 className="text-2xl font-bold text-[#0B2345] mb-6">Your Details</h2>
            <div className="space-y-4 mb-6">
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={isAnonymous} onChange={(e) => setIsAnonymous(e.target.checked)} className="w-5 h-5 accent-[#00AEEF]" />
                <span className="text-sm text-[#0B2345] font-medium">Submit anonymously</span>
              </label>
              {!isAnonymous && (
                <div>
                  <label className="text-sm font-semibold text-[#0B2345] block mb-1">Your Name</label>
                  <input value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} placeholder="Enter your name"
                    className="w-full border border-[#DCE4EC] rounded-xl px-4 py-3 text-base bg-white text-[#0B2345] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
                </div>
              )}
            </div>
            <div className="flex gap-3">
              <button onClick={() => { setSelectedForm(null); setQuestions([]); setAnswers({}); setCurrentIdx(0); }}
                className="flex items-center gap-2 border-2 border-[#DCE4EC] text-[#4A4A4A] font-semibold py-4 px-6 rounded-2xl hover:border-[#00AEEF] transition-all">
                <ChevronLeft className="w-5 h-5" /> Back
              </button>
              <button onClick={() => setCurrentIdx(0)}
                className="flex-1 flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-bold py-4 rounded-2xl hover:bg-[#0099D6] transition-all text-lg shadow-md">
                Start Feedback <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const progress = ((currentIdx + 1) / visibleQuestions.length) * 100;
  const section = currentQ.section;

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col">
      <StaffFormHeader title={selectedForm.title} onBack={() => { setSelectedForm(null); setQuestions([]); setAnswers({}); setCurrentIdx(0); }} />

      <div className="h-1.5 bg-[#DCE4EC]">
        <div className="h-full bg-[#00AEEF] transition-all duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className="flex-1 flex items-center justify-center p-8">
        <div className="bg-white rounded-3xl shadow-lg p-5 sm:p-8 max-w-2xl w-full">
          {section && (
            <div className="inline-flex items-center bg-[#EBF5FB] text-[#00AEEF] text-xs font-bold px-3 py-1 rounded-full mb-4 uppercase tracking-widest">
              {section}
            </div>
          )}

          <p className="text-xs text-gray-400 mb-2 font-medium">
            Question {currentIdx + 1} of {visibleQuestions.length}
            {!currentQ.required && <span className="ml-2 text-gray-300">(optional)</span>}
          </p>
          <h2 className="text-2xl font-bold text-[#0B2345] mb-8 leading-snug">{currentQ.text_en}</h2>
          {currentQ.description_en && <p className="text-sm text-gray-400 -mt-6 mb-6">{currentQ.description_en}</p>}

          <QuestionInput question={currentQ} value={answers[currentQ.id]} onChange={(v) => setAnswer(currentQ.id, v)} departments={departments} />

          {validationError && (
            <p className="text-[#ED1C24] font-medium mt-4 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" /> {validationError}
            </p>
          )}

          <div className="flex gap-3 mt-8">
            {currentIdx > 0 && (
              <button onClick={() => { setCurrentIdx((i) => i - 1); setValidationError(''); }}
                className="flex items-center gap-2 border-2 border-[#DCE4EC] text-[#4A4A4A] font-semibold py-4 px-6 rounded-2xl hover:border-[#00AEEF] transition-all touch-target">
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {!currentQ.required && (
              <button onClick={() => { setAnswer(currentQ.id, null); if (isLast) handleSubmit(); else setCurrentIdx((i) => i + 1); }}
                className="flex items-center gap-2 border-2 border-[#DCE4EC] text-gray-400 font-medium py-4 px-5 rounded-2xl hover:border-gray-400 transition-all text-sm touch-target">
                Skip
              </button>
            )}
            <button onClick={handleNext} disabled={submitting}
              className="flex-1 flex items-center justify-center gap-2 bg-[#00AEEF] text-white font-bold py-4 rounded-2xl hover:bg-[#0099D6] transition-all text-lg shadow-md touch-target disabled:opacity-60">
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : isLast ? <>Submit Feedback <CheckCircle className="w-5 h-5" /></> : <>Next <ChevronRight className="w-5 h-5" /></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function StaffFormHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center justify-between px-4 sm:px-8 py-4 bg-white border-b border-[#DCE4EC]">
      <AvronLogo variant="full" size="sm" />
      <div className="text-center">
        <span className="text-sm font-semibold text-[#0B2345]">{title}</span>
        <div className="text-xs text-gray-400 flex items-center gap-1 justify-center"><Briefcase className="w-3 h-3" /> Staff Feedback</div>
      </div>
      <button onClick={onBack} className="text-gray-400 hover:text-[#ED1C24] text-sm font-medium">Cancel</button>
    </div>
  );
}

