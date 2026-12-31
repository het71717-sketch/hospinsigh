'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { format } from 'date-fns';
import { Briefcase, Loader2, CheckCircle2, AlertCircle, Send, Star } from 'lucide-react';

interface FeedbackForm {
  id: string;
  title: string;
  form_type: string;
  form_category: string;
  category_label: string | null;
  is_active: boolean;
  is_anonymous: boolean;
}

interface Question {
  id: string;
  order_index: number;
  type: string;
  required: boolean;
  text_en: string;
  section: string | null;
}

interface StaffResponse {
  id: string;
  form_id: string;
  submitted_at: string;
  overall_rating: number | null;
  status: string;
  is_anonymous_response: boolean;
  employee_name: string | null;
  language: string;
}

const SMILEY_VALUES = [
  { value: 1, label: 'Very Poor', emoji: '😞' },
  { value: 2, label: 'Poor', emoji: '😕' },
  { value: 3, label: 'Average', emoji: '😐' },
  { value: 4, label: 'Good', emoji: '😊' },
  { value: 5, label: 'Excellent', emoji: '😄' },
];

const FOUR_LEVELS = ['Excellent', 'Good', 'Average', 'Poor'];

export default function StaffFeedbackPage() {
  const [forms, setForms] = useState<FeedbackForm[]>([]);
  const [selectedForm, setSelectedForm] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string | number | null>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [recentResponses, setRecentResponses] = useState<StaffResponse[]>([]);
  const [employeeName, setEmployeeName] = useState('');

  const loadForms = useCallback(async () => {
    const { data } = await supabase
      .from('feedback_forms')
      .select('id,title,form_type,form_category,category_label,is_active,is_anonymous')
      .eq('form_category', 'staff')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    setForms(data || []);
    if (data && data.length > 0) setSelectedForm(data[0].id);
    setLoading(false);
  }, []);

  const loadQuestions = useCallback(async (formId: string) => {
    const { data } = await supabase
      .from('feedback_questions')
      .select('id,order_index,type,required,text_en,section')
      .eq('form_id', formId)
      .eq('is_active', true)
      .order('order_index');
    setQuestions(data || []);
    setAnswers({});
  }, []);

  const loadRecentResponses = useCallback(async () => {
    const { data } = await supabase
      .from('feedback_responses')
      .select('id,form_id,submitted_at,overall_rating,status,is_anonymous_response,employee_name,language')
      .in('form_id', forms.map((f) => f.id))
      .order('submitted_at', { ascending: false })
      .limit(10);
    setRecentResponses(data || []);
  }, [forms]);

  useEffect(() => { loadForms(); }, [loadForms]);
  useEffect(() => { if (selectedForm) loadQuestions(selectedForm); }, [selectedForm, loadQuestions]);
  useEffect(() => { if (forms.length > 0) loadRecentResponses(); }, [forms, loadRecentResponses]);

  const handleSubmit = async () => {
    if (!selectedForm) return;
    const form = forms.find((f) => f.id === selectedForm);
    if (!form) return;

    for (const q of questions) {
      if (q.required && answers[q.id] == null) {
        setError('Please answer all required questions.');
        return;
      }
    }

    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError('Please sign in to submit feedback.'); setSubmitting(false); return; }

      const { data: profile } = await supabase
        .from('profiles')
        .select('department_id')
        .eq('id', session.user.id)
        .maybeSingle();

      const ratingValues = Object.entries(answers)
        .map(([qid, val]) => {
          const q = questions.find((qq) => qq.id === qid);
          if (!q || typeof val !== 'number') return null;
          if (q.type === 'smiley' || q.type === 'rating' || q.type === 'star') return val;
          if (q.type === 'scale') return val;
          return null;
        })
        .filter((v): v is number => v != null);

      const overallRating = ratingValues.length > 0
        ? Math.round(ratingValues.reduce((s, v) => s + v, 0) / ratingValues.length)
        : null;

      const sessionId = `staff-${session.user.id}-${Date.now()}`;

      const { data: responseRecord, error: respError } = await supabase
        .from('feedback_responses')
        .insert({
          form_id: selectedForm,
          patient_id: `staff-${session.user.id}`,
          patient_name: form.is_anonymous ? 'Anonymous Staff' : 'Staff Member',
          visit_type: 'staff',
          visit_category: 'STAFF',
          visit_date: new Date().toISOString().split('T')[0],
          language: 'en',
          overall_rating: overallRating,
          status: 'new',
          has_voice_note: false,
          session_id: sessionId,
          submitted_by: session.user.id,
          is_anonymous_response: form.is_anonymous,
          employee_name: employeeName.trim() || null,
          submitter_department_id: profile?.department_id || null,
        })
        .select('id')
        .single();

      if (respError) throw respError;

      const answerRows = questions
        .filter((q) => answers[q.id] != null)
        .map((q) => {
          const val = answers[q.id];
          const qSnapshot = { text_en: q.text_en, type: q.type, order_index: q.order_index };
          const isRating = q.type === 'smiley' || q.type === 'scale' || q.type === 'rating' || q.type === 'star' || q.type === 'four_level';
          return {
            response_id: responseRecord.id,
            question_id: q.id,
            question_snapshot: qSnapshot,
            answer_value: isRating ? null : String(val),
            rating_value: isRating ? Number(val) : null,
            is_na: false,
          };
        });

      if (answerRows.length > 0) {
        const { error: ansError } = await supabase.from('feedback_answers').insert(answerRows);
        if (ansError) throw ansError;
      }

      setSuccess('Feedback submitted successfully.');
      setAnswers({});
      setEmployeeName('');
      await loadRecentResponses();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit feedback. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const setAnswer = (qid: string, value: string | number) => {
    setAnswers((prev) => ({ ...prev, [qid]: value }));
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-[#00AEEF] animate-pulse text-sm">Loading staff feedback...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white flex items-center gap-2">
          <Briefcase className="w-6 h-6 text-[#00AEEF]" /> Staff Feedback
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">Submit and review staff feedback forms</p>
      </div>

      {forms.length === 0 ? (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-12 text-center text-gray-400 shadow-sm">
          <Briefcase className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No staff feedback forms are active.</p>
          <p className="text-sm mt-1">An administrator can create forms in the Form Builder.</p>
        </div>
      ) : (
        <>
          <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap gap-2">
              {forms.map((f) => (
                <button key={f.id} onClick={() => { setSelectedForm(f.id); setError(''); setSuccess(''); }}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${selectedForm === f.id ? 'bg-[#00AEEF] text-white shadow-sm' : 'bg-[#F5F7FA] dark:bg-white/10 text-gray-500 dark:text-gray-300 hover:text-[#00AEEF]'}`}>
                  {f.title}
                </button>
              ))}
            </div>

            {selectedForm && (
              <>
                {(() => {
                  const form = forms.find((f) => f.id === selectedForm);
                  return form && (
                    <div className="text-xs text-gray-400 flex items-center gap-3">
                      <span className={`px-2 py-0.5 rounded-full ${form.is_anonymous ? 'bg-amber-50 text-amber-600' : 'bg-[#EBF5FB] text-[#00AEEF]'}`}>
                        {form.is_anonymous ? 'Anonymous' : 'Identified'}
                      </span>
                      <span>{questions.length} questions</span>
                    </div>
                  );
                })()}

                {!forms.find((f) => f.id === selectedForm)?.is_anonymous && (
                  <div>
                    <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Employee being evaluated (optional)</label>
                    <input value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} placeholder="Employee name"
                      className="w-full max-w-md border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
                  </div>
                )}
              </>
            )}

            {error && (
              <div className="flex items-center gap-2 text-[#ED1C24] bg-red-50 dark:bg-red-900/20 rounded-xl px-4 py-3 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" /> {error}
              </div>
            )}
            {success && (
              <div className="flex items-center gap-2 text-[#16845B] bg-emerald-50 dark:bg-emerald-900/20 rounded-xl px-4 py-3 text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" /> {success}
              </div>
            )}

            <div className="space-y-4">
              {questions.map((q) => (
                <div key={q.id} className="border border-[#DCE4EC] dark:border-white/10 rounded-xl p-4">
                  {q.section && <div className="text-xs text-[#00AEEF] font-semibold mb-1">{q.section}</div>}
                  <p className="text-sm font-semibold text-[#0B2345] dark:text-white mb-3">
                    {q.text_en} {q.required && <span className="text-[#ED1C24]">*</span>}
                  </p>

                  {(q.type === 'smiley' || q.type === 'rating' || q.type === 'star') && (
                    <div className="flex gap-2 flex-wrap">
                      {SMILEY_VALUES.map((s) => (
                        <button key={s.value} type="button" onClick={() => setAnswer(q.id, s.value)}
                          className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl border-2 transition-all ${answers[q.id] === s.value ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/50'}`}>
                          <span className="text-2xl">{s.emoji}</span>
                          <span className="text-xs text-gray-500 dark:text-gray-400">{s.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {q.type === 'scale' && (
                    <div className="flex gap-1 flex-wrap">
                      {Array.from({ length: 11 }, (_, i) => (
                        <button key={i} type="button" onClick={() => setAnswer(q.id, i)}
                          className={`w-10 h-10 rounded-xl font-bold text-sm transition-all ${answers[q.id] === i ? 'bg-[#00AEEF] text-white' : 'bg-[#F5F7FA] dark:bg-white/10 text-gray-500 dark:text-gray-300 hover:bg-[#00AEEF]/20'}`}>
                          {i}
                        </button>
                      ))}
                    </div>
                  )}

                  {q.type === 'four_level' && (
                    <div className="flex gap-2 flex-wrap">
                      {FOUR_LEVELS.map((label, idx) => (
                        <button key={label} type="button" onClick={() => setAnswer(q.id, 4 - idx)}
                          className={`px-4 py-2 rounded-xl text-sm font-semibold border-2 transition-all ${answers[q.id] === 4 - idx ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10 text-[#00AEEF]' : 'border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-300 hover:border-[#00AEEF]/50'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {q.type === 'yn' && (
                    <div className="flex gap-2">
                      {['Yes', 'No'].map((label) => (
                        <button key={label} type="button" onClick={() => setAnswer(q.id, label)}
                          className={`px-6 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${answers[q.id] === label ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10 text-[#00AEEF]' : 'border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-300 hover:border-[#00AEEF]/50'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  {q.type === 'text' && (
                    <textarea value={(answers[q.id] as string) || ''} onChange={(e) => setAnswer(q.id, e.target.value)}
                      placeholder="Type your response..." rows={3}
                      className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
                  )}
                </div>
              ))}

              {questions.length === 0 && (
                <div className="text-center text-gray-400 py-8">
                  <p>This form has no questions yet.</p>
                </div>
              )}

              {questions.length > 0 && (
                <button onClick={handleSubmit} disabled={submitting}
                  className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-bold px-8 py-3.5 rounded-xl transition-all shadow-md disabled:opacity-60 text-sm">
                  {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                  {submitting ? 'Submitting...' : 'Submit Feedback'}
                </button>
              )}
            </div>
          </div>

          {recentResponses.length > 0 && (
            <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm">
              <h2 className="text-sm font-bold text-[#0B2345] dark:text-white mb-4">Recent Staff Feedback</h2>
              <div className="space-y-2">
                {recentResponses.map((r) => (
                  <div key={r.id} className="flex items-center justify-between border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0B2345] dark:text-white">
                        {r.employee_name || (r.is_anonymous_response ? 'Anonymous' : 'Staff Member')}
                      </div>
                      <div className="text-xs text-gray-400">{format(new Date(r.submitted_at), 'MMM d, yyyy HH:mm')}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {r.overall_rating != null && (
                        <span className="flex items-center gap-0.5 text-sm font-bold text-[#00AEEF]">
                          <Star className="w-3.5 h-3.5 fill-current" /> {r.overall_rating}
                        </span>
                      )}
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[#F5F7FA] dark:bg-white/10 text-gray-500 dark:text-gray-400">{r.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
