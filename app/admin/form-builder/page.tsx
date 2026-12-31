'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Plus, Trash2, Eye, Save, X, ChevronDown, ChevronUp,
  CheckCircle2, AlertCircle, FormInput, Loader2,
  FilePlus, ToggleLeft, ToggleRight, Copy, Archive,
  Users, Briefcase, LayoutTemplate, GitBranch,
} from 'lucide-react';
import {
  QUESTION_TYPE_LABELS, CHOICE_QUESTION_TYPES, CONDITION_SOURCE_TYPES,
  STAFF_TEMPLATES, STAFF_BASE_QUESTIONS,
  type QuestionType, type FormAudience, type FormStatus, type FormQuestion,
} from '@/lib/feedback-forms';

interface Form {
  id: string;
  title: string;
  description: string | null;
  is_active: boolean;
  is_draft: boolean;
  version: number;
  form_type: string;
  form_category: string;
  audience_type: FormAudience;
  template_type: string | null;
  status: FormStatus;
  sort_order: number;
}

interface Question extends FormQuestion {}

const emptyQ = (formId: string, orderIndex: number): Omit<Question, 'id'> => ({
  form_id: formId,
  order_index: orderIndex,
  type: 'star',
  required: true,
  text_en: '',
  text_hi: '',
  text_gu: '',
  description_en: '',
  section: '',
  section_hi: '',
  section_gu: '',
  is_active: true,
  is_complaint: false,
  options_en: [],
  conditional_on_question_id: null,
  conditional_on_value: null,
});

export default function FormBuilderPage() {
  const [forms, setForms] = useState<Form[]>([]);
  const [formCounts, setFormCounts] = useState<Record<string, { questions: number; submissions: number }>>({});
  const [selectedForm, setSelectedForm] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingQ, setEditingQ] = useState<string | 'new' | null>(null);
  const [qForm, setQForm] = useState<Partial<Question>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [preview, setPreview] = useState(false);
  const [translating, setTranslating] = useState<'' | 'hi' | 'gu'>('');
  const [translateNote, setTranslateNote] = useState('');
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [manuallyEdited, setManuallyEdited] = useState<{ hi: boolean; gu: boolean }>({ hi: false, gu: false });
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTranslatedEn = useRef('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newFormTitle, setNewFormTitle] = useState('');
  const [newFormDescription, setNewFormDescription] = useState('');
  const [newFormAudience, setNewFormAudience] = useState<FormAudience>('PATIENT');
  const [newFormType, setNewFormType] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [creatingForm, setCreatingForm] = useState(false);
  const [audienceFilter, setAudienceFilter] = useState<'all' | FormAudience>('all');
  const [optionsText, setOptionsText] = useState('');
  const [optionsGu, setOptionsGu] = useState('');
  const [optionsHi, setOptionsHi] = useState('');
  const translateOptions = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    for (const [lang, current, apply] of [['gu', optionsGu, setOptionsGu], ['hi', optionsHi, setOptionsHi]] as const) {
      if (current.trim()) continue; // never overwrite hand-edited text
      const out: string[] = [];
      for (const text of optionsText.split('\n').map((o) => o.trim()).filter(Boolean)) {
        const res = await fetch('/api/admin/translate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }, body: JSON.stringify({ text, targetLang: lang }) });
        const data = await res.json();
        if (!data.translated) { setError(data.error || 'Translation failed.'); return; }
        out.push(data.translated);
      }
      apply(out.join('\n'));
    }
  };
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => { loadForms(); loadDepartments(); }, []);
  useEffect(() => { if (selectedForm) loadQuestions(selectedForm); }, [selectedForm]);

  const loadDepartments = async () => {
    const { data } = await supabase.from('departments').select('id,name').eq('is_active', true).order('name');
    setDepartments(data || []);
  };

  const loadForms = async () => {
    const { data } = await supabase.from('feedback_forms')
      .select('id,title,description,is_active,is_draft,version,form_type,form_category,audience_type,template_type,status,sort_order')
      .order('sort_order', { ascending: true });
    const formsData = (data || []) as Form[];
    setForms(formsData);
    if (formsData.length > 0 && !selectedForm) setSelectedForm(formsData[0].id);

    if (formsData.length > 0) {
      const counts: Record<string, { questions: number; submissions: number }> = {};
      await Promise.all(formsData.map(async (f) => {
        const [qRes, rRes] = await Promise.all([
          supabase.from('feedback_questions').select('id', { count: 'exact', head: true }).eq('form_id', f.id),
          supabase.from('feedback_responses').select('id', { count: 'exact', head: true }).eq('form_id', f.id),
        ]);
        counts[f.id] = { questions: qRes.count ?? 0, submissions: rRes.count ?? 0 };
      }));
      setFormCounts(counts);
    }
    setLoading(false);
  };

  const loadQuestions = async (formId: string) => {
    const { data } = await supabase.from('feedback_questions').select('*')
      .eq('form_id', formId).order('order_index');
    setQuestions((data || []) as Question[]);
  };

  const cancelEdit = () => { setEditingQ(null); setQForm({}); setError(''); setOptionsText(''); setOptionsGu(''); setOptionsHi(''); };

  const saveQuestion = async () => {
    if (!qForm.text_en?.trim()) { setError('English question text is required.'); return; }
    setSaving(true);
    setError('');

    const needsOptions = CHOICE_QUESTION_TYPES.includes((qForm.type as QuestionType) || 'star');
    const parsedOptions = needsOptions ? optionsText.split('\n').map((s) => s.trim()).filter(Boolean) : null;

    if (needsOptions && (!parsedOptions || parsedOptions.length < 2)) {
      setError('Choice questions need at least 2 options, one per line.');
      setSaving(false);
      return;
    }

    const payload = {
      form_id: selectedForm!,
      order_index: qForm.order_index || 1,
      type: qForm.type || 'star',
      required: qForm.required ?? true,
      text_en: qForm.text_en!.trim(),
      text_hi: qForm.text_hi || null,
      text_gu: qForm.text_gu || null,
      description_en: qForm.description_en || null,
      section: qForm.section || null,
      section_hi: qForm.section_hi || null,
      section_gu: qForm.section_gu || null,
      is_active: qForm.is_active ?? true,
      is_complaint: qForm.type === 'text' ? (qForm.is_complaint ?? false) : false,
      options_en: parsedOptions,
      options_gu: parsedOptions && optionsGu.trim() ? optionsGu.split('\n').map((o) => o.trim()) : null,
      options_hi: parsedOptions && optionsHi.trim() ? optionsHi.split('\n').map((o) => o.trim()) : null,
      conditional_on_question_id: qForm.conditional_on_question_id || null,
      conditional_on_value: qForm.conditional_on_value || null,
    };

    if (editingQ === 'new') {
      const { error: e } = await supabase.from('feedback_questions').insert(payload);
      if (e) { setError(e.message); setSaving(false); return; }
    } else {
      const { error: e } = await supabase.from('feedback_questions').update(payload).eq('id', editingQ!);
      if (e) { setError(e.message); setSaving(false); return; }
    }
    await loadQuestions(selectedForm!);
    setSuccess('Question saved successfully.');
    setTimeout(() => setSuccess(''), 3000);
    cancelEdit();
    setSaving(false);
  };

  const deleteQuestion = async (id: string) => {
    const { count } = await supabase
      .from('feedback_answers')
      .select('id', { count: 'exact', head: true })
      .eq('question_id', id);

    if ((count ?? 0) > 0) {
      if (!confirm('This question has existing answers, so it will be deactivated instead of deleted. Past answers stay in reports.')) return;
      await supabase.from('feedback_questions').update({ is_active: false }).eq('id', id);
    } else {
      if (!confirm('Delete this question? This cannot be undone.')) return;
      await supabase.from('feedback_questions').delete().eq('id', id);
    }
    await loadQuestions(selectedForm!);
  };

  const moveQuestion = async (id: string, dir: 'up' | 'down') => {
    const idx = questions.findIndex((q) => q.id === id);
    if (dir === 'up' && idx === 0) return;
    if (dir === 'down' && idx === questions.length - 1) return;
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    const a = questions[idx];
    const b = questions[swapIdx];
    await Promise.all([
      supabase.from('feedback_questions').update({ order_index: b.order_index }).eq('id', a.id),
      supabase.from('feedback_questions').update({ order_index: a.order_index }).eq('id', b.id),
    ]);
    await loadQuestions(selectedForm!);
  };

  const doTranslate = useCallback(async (text: string, lang: 'hi' | 'gu', field: 'text' | 'section') => {
    if (!text.trim()) return;
    setTranslating(lang);
    setTranslateNote('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch('/api/admin/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ text, targetLang: lang }),
      });
      const result = await response.json() as { translated?: string; isApproximate?: boolean; error?: string };
      if (!response.ok || !result.translated) { setError(result.error || 'Translation failed.'); setTranslating(''); return; }
      const fieldKey = field === 'text' ? `text_${lang}` : `section_${lang}`;
      setQForm((f) => ({ ...f, [fieldKey]: result.translated }));
      if (result.isApproximate && field === 'text') setTranslateNote('Auto-translated. Please review.');
    } catch { setError('Translation request failed.'); }
    setTranslating('');
  }, []);

  const handleEnChange = (value: string) => {
    setQForm((f) => ({ ...f, text_en: value }));
    if (!autoTranslate) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (!value.trim() || value === lastTranslatedEn.current) return;
      lastTranslatedEn.current = value;
      if (!manuallyEdited.hi) doTranslate(value, 'hi', 'text');
      if (!manuallyEdited.gu) setTimeout(() => doTranslate(value, 'gu', 'text'), 200);
    }, 1500);
  };

  const startEdit = (q: Question) => {
    setEditingQ(q.id);
    setQForm({ ...q });
    setOptionsText(q.options_en?.join('\n') || '');
    const tr = q as { options_gu?: string[] | null; options_hi?: string[] | null };
    setOptionsGu(tr.options_gu?.join('\n') || '');
    setOptionsHi(tr.options_hi?.join('\n') || '');
    setError('');
    setManuallyEdited({ hi: false, gu: false });
    lastTranslatedEn.current = q.text_en;
  };

  const startNew = () => {
    if (!selectedForm) return;
    const nextIdx = questions.length > 0 ? Math.max(...questions.map((q) => q.order_index)) + 1 : 1;
    setQForm({ ...emptyQ(selectedForm, nextIdx) });
    setOptionsText(''); setOptionsGu(''); setOptionsHi('');
    setEditingQ('new');
    setError('');
    setManuallyEdited({ hi: false, gu: false });
    lastTranslatedEn.current = '';
  };

  const createForm = async () => {
    if (!newFormTitle.trim()) { setError('Form title is required.'); return; }
    setCreatingForm(true);
    setError('');

    const formTypeVal = newFormType.trim() || (newFormAudience === 'STAFF' ? 'staff_survey' : 'custom_patient');
    const maxSort = forms.length > 0 ? Math.max(...forms.map((f) => f.sort_order || 0)) : 0;
    const { data, error: e } = await supabase.from('feedback_forms').insert({
      title: newFormTitle.trim(),
      description: newFormDescription.trim() || null,
      form_type: formTypeVal,
      form_category: newFormAudience.toLowerCase(),
      audience_type: newFormAudience,
      template_type: selectedTemplate || null,
      category_label: newFormTitle.trim(),
      is_active: false,
      is_draft: true,
      status: 'draft',
      version: 1,
      sort_order: maxSort + 1,
    }).select('id').single();
    if (e) { setError(e.message); setCreatingForm(false); return; }

    if (selectedTemplate) {
      const tpl = STAFF_TEMPLATES.find((t) => t.id === selectedTemplate);
      if (tpl) {
        const baseQs = STAFF_BASE_QUESTIONS;
        const allQs = [...baseQs, ...tpl.questions];
        const rows = allQs.map((q, i) => ({
          form_id: data.id,
          order_index: i + 1,
          type: q.type,
          required: q.required ?? true,
          text_en: q.text,
          text_hi: null,
          text_gu: null,
          description_en: null,
          section: null,
          section_hi: null,
          section_gu: null,
          is_active: true,
          is_complaint: false,
          options_en: q.options ?? null,
          conditional_on_question_id: null,
          conditional_on_value: null,
        }));
        await supabase.from('feedback_questions').insert(rows);
      }
    }

    setShowNewForm(false);
    setNewFormTitle('');
    setNewFormDescription('');
    setNewFormType('');
    setSelectedTemplate('');
    await loadForms();
    setSelectedForm(data.id);
    setCreatingForm(false);
  };

  const toggleFormActive = async (form: Form) => {
    const updates: Record<string, unknown> = { is_active: !form.is_active };
    if (!form.is_active && form.status === 'draft') updates.status = 'published';
    if (!form.is_active && form.is_draft) updates.is_draft = false;
    const { error: e } = await supabase.from('feedback_forms').update(updates).eq('id', form.id);
    if (e) { setError(e.message); return; }
    await loadForms();
  };

  const deleteForm = async (form: Form) => {
    const { count } = await supabase.from('feedback_responses').select('id', { count: 'exact', head: true }).eq('form_id', form.id);
    if ((count ?? 0) > 0) {
      if (!confirm('This form has existing submissions. It will be archived instead of deleted. Past submissions stay in reports.')) return;
      await supabase.from('feedback_forms').update({ is_active: false, status: 'archived' }).eq('id', form.id);
    } else {
      if (!confirm(`Delete "${form.title}" and all its questions? This cannot be undone.`)) return;
      await supabase.from('feedback_questions').delete().eq('form_id', form.id);
      await supabase.from('feedback_forms').delete().eq('id', form.id);
    }
    await loadForms();
    if (selectedForm === form.id) setSelectedForm(null);
  };

  const publishForm = async (form: Form) => {
    if (form.status === 'published' && form.is_active) return;
    await supabase.from('feedback_forms').update({ is_draft: false, is_active: true, status: 'published' }).eq('id', form.id);
    await loadForms();
  };

  const archiveForm = async (form: Form) => {
    if (!confirm(`Archive "${form.title}"? It will be deactivated but kept for historical reports.`)) return;
    await supabase.from('feedback_forms').update({ is_active: false, status: 'archived' }).eq('id', form.id);
    await loadForms();
  };

  const duplicateForm = async (form: Form) => {
    const maxSort = forms.length > 0 ? Math.max(...forms.map((f) => f.sort_order || 0)) : 0;
    const { data: newForm, error: fe } = await supabase.from('feedback_forms').insert({
      title: `${form.title} (Copy)`,
      description: form.description,
      form_type: form.form_type,
      form_category: form.form_category,
      audience_type: form.audience_type,
      template_type: form.template_type,
      category_label: `${form.title} (Copy)`,
      is_active: false,
      is_draft: true,
      status: 'draft',
      version: 1,
      sort_order: maxSort + 1,
    }).select('id').single();
    if (fe) { setError(fe.message); return; }

    const { data: qs } = await supabase.from('feedback_questions').select('*').eq('form_id', form.id);
    if (qs && qs.length > 0) {
      const rows = qs.map((q, i) => ({
        form_id: newForm.id,
        order_index: q.order_index || i + 1,
        type: q.type,
        required: q.required,
        text_en: q.text_en,
        text_hi: q.text_hi,
        text_gu: q.text_gu,
        description_en: q.description_en,
        section: q.section,
        section_hi: q.section_hi,
        section_gu: q.section_gu,
        is_active: true,
        is_complaint: q.is_complaint,
        options_en: q.options_en,
        conditional_on_question_id: null,
        conditional_on_value: null,
      }));
      await supabase.from('feedback_questions').insert(rows);
    }
    await loadForms();
    setSelectedForm(newForm.id);
    setSuccess('Form duplicated as a draft.');
    setTimeout(() => setSuccess(''), 3000);
  };

  const QEditForm = () => {
    const conditionableQuestions = questions.filter(
      (q) => CONDITION_SOURCE_TYPES.includes(q.type) && q.id !== editingQ,
    );

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white">Question (English) *</label>
            <label className="flex items-center gap-1 text-xs text-gray-400 cursor-pointer">
              <input type="checkbox" checked={autoTranslate} onChange={(e) => setAutoTranslate(e.target.checked)} className="w-3 h-3 accent-[#00AEEF]" />
              Auto-translate
            </label>
          </div>
          <input value={qForm.text_en || ''} onChange={(e) => handleEnChange(e.target.value)}
            placeholder="How would you rate your experience?" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
          {translating !== '' && (
            <p className="text-xs text-[#00AEEF] mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Translating to {translating === 'hi' ? 'Hindi' : 'Gujarati'}...</p>
          )}
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white">Question (Hindi)</label>
            <button type="button" onClick={() => doTranslate(qForm.text_en || '', 'hi', 'text')} disabled={translating !== '' || !qForm.text_en?.trim()}
              className="flex items-center gap-1 text-xs font-medium text-[#00AEEF] hover:text-[#0099D6] disabled:opacity-40">
              {translating === 'hi' ? <Loader2 className="w-3 h-3 animate-spin" /> : <span>Generate</span>}
            </button>
          </div>
          <input value={qForm.text_hi || ''} onChange={(e) => { setQForm((f) => ({ ...f, text_hi: e.target.value })); setManuallyEdited((m) => ({ ...m, hi: true })); }}
            placeholder="हिंदी में प्रश्न" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white">Question (Gujarati)</label>
            <button type="button" onClick={() => doTranslate(qForm.text_en || '', 'gu', 'text')} disabled={translating !== '' || !qForm.text_en?.trim()}
              className="flex items-center gap-1 text-xs font-medium text-[#00AEEF] hover:text-[#0099D6] disabled:opacity-40">
              {translating === 'gu' ? <Loader2 className="w-3 h-3 animate-spin" /> : <span>Generate</span>}
            </button>
          </div>
          <input value={qForm.text_gu || ''} onChange={(e) => { setQForm((f) => ({ ...f, text_gu: e.target.value })); setManuallyEdited((m) => ({ ...m, gu: true })); }}
            placeholder="ગુજરાતીમાં પ્રશ્ન" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        </div>
        <div className="sm:col-span-2">
          <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Description / Help text (optional)</label>
          <input value={qForm.description_en || ''} onChange={(e) => setQForm((f) => ({ ...f, description_en: e.target.value }))}
            placeholder="Additional context shown under the question" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        </div>
        <div>
          <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Section Label (English)</label>
          <input value={qForm.section || ''} onChange={(e) => setQForm((f) => ({ ...f, section: e.target.value }))}
            placeholder="e.g. Doctor Experience" className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
        </div>
        <div>
          <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Question Type</label>
          <select value={qForm.type || 'star'} onChange={(e) => setQForm((f) => ({ ...f, type: e.target.value as QuestionType }))}
            className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
            {Object.entries(QUESTION_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        {CHOICE_QUESTION_TYPES.includes((qForm.type as QuestionType) || 'star') && (
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Options (one per line) *</label>
            <textarea value={optionsText} onChange={(e) => setOptionsText(e.target.value)} rows={4} placeholder="Option 1&#10;Option 2&#10;Option 3"
              className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            <button type="button" className="text-sm underline my-2" onClick={translateOptions}>Translate options</button>
            {([['Gujarati options (same order)', optionsGu, setOptionsGu], ['Hindi options (same order)', optionsHi, setOptionsHi]] as const).map(([label, value, apply]) => (
              <textarea key={label} value={value} onChange={(e) => apply(e.target.value)} rows={3} placeholder={label} className="w-full mb-2 border rounded-xl px-4 py-2 text-sm text-[#0B2345]" />
            ))}
          </div>
        )}
        <div className="sm:col-span-2 border border-[#DCE4EC] dark:border-white/10 rounded-xl p-4 bg-[#F5F7FA]/50 dark:bg-white/5">
          <div className="flex items-center gap-2 mb-2">
            <GitBranch className="w-4 h-4 text-[#00AEEF]" />
            <label className="text-xs font-semibold text-[#0B2345] dark:text-white">Conditional Logic (optional)</label>
          </div>
          <p className="text-xs text-gray-400 mb-3">Show this question only when a specific answer is chosen for another question.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 block mb-1">Show when this question is answered:</label>
              <select value={qForm.conditional_on_question_id || ''} onChange={(e) => { setQForm((f) => ({ ...f, conditional_on_question_id: e.target.value || null, conditional_on_value: '' })); }}
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
                <option value="">Always show</option>
                {conditionableQuestions.map((q) => <option key={q.id} value={q.id}>{q.text_en}</option>)}
              </select>
            </div>
            {qForm.conditional_on_question_id && (
              <div>
                <label className="text-xs text-gray-500 block mb-1">With value:</label>
                <ConditionalValueSelect questionId={qForm.conditional_on_question_id} questions={questions} value={qForm.conditional_on_value || ''} onChange={(v) => setQForm((f) => ({ ...f, conditional_on_value: v }))} departments={departments} />
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={qForm.required ?? true} onChange={(e) => setQForm((f) => ({ ...f, required: e.target.checked }))} className="w-4 h-4 accent-[#00AEEF]" />
            <span className="text-sm text-[#0B2345] dark:text-white font-medium">Required</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={qForm.is_active ?? true} onChange={(e) => setQForm((f) => ({ ...f, is_active: e.target.checked }))} className="w-4 h-4 accent-[#00AEEF]" />
            <span className="text-sm text-[#0B2345] dark:text-white font-medium">Active</span>
          </label>
          {((qForm.type as QuestionType) || 'star') === 'text' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={qForm.is_complaint ?? false} onChange={(e) => setQForm((f) => ({ ...f, is_complaint: e.target.checked }))} className="w-4 h-4 accent-[#00AEEF]" />
              <span className="text-sm text-[#0B2345] dark:text-white font-medium">Flag as complaint</span>
            </label>
          )}
        </div>
        {translateNote && <p className="sm:col-span-2 text-xs text-[#D97706] flex items-center gap-1 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-3 py-2"><AlertCircle className="w-3.5 h-3.5" /> {translateNote}</p>}
        {error && <p className="sm:col-span-2 text-[#ED1C24] text-sm flex items-center gap-1"><AlertCircle className="w-4 h-4" />{error}</p>}
        <div className="sm:col-span-2 flex gap-3">
          <button onClick={saveQuestion} disabled={saving}
            className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all disabled:opacity-60">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : editingQ === 'new' ? 'Add Question' : 'Save Changes'}
          </button>
          <button onClick={cancelEdit} className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 px-5 py-2.5 rounded-xl text-sm hover:border-[#ED1C24] hover:text-[#ED1C24] transition-all">
            <X className="w-4 h-4" /> Cancel
          </button>
        </div>
      </div>
    );
  };

  if (loading) return <div className="flex items-center justify-center h-64 text-[#00AEEF] animate-pulse text-sm">Loading form builder...</div>;

  const currentForm = forms.find((f) => f.id === selectedForm);
  const filteredForms = audienceFilter === 'all' ? forms : forms.filter((f) => f.audience_type === audienceFilter);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2345] dark:text-white">Form Builder</h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">Create and manage patient and staff feedback forms in one place</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="inline-flex rounded-xl border border-[#DCE4EC] dark:border-white/10 p-1 bg-white dark:bg-[#0F2035]">
            {(['all', 'PATIENT', 'STAFF'] as const).map((cat) => (
              <button key={cat} type="button" onClick={() => setAudienceFilter(cat)}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${audienceFilter === cat ? 'bg-[#00AEEF] text-white shadow-sm' : 'text-gray-500 dark:text-gray-300 hover:text-[#00AEEF]'}`}>
                {cat === 'all' ? 'All Forms' : cat === 'PATIENT' ? 'Patient' : 'Staff'}
              </button>
            ))}
          </div>
          <button onClick={() => setPreview((v) => !v)}
            className="flex items-center gap-2 border border-[#DCE4EC] dark:border-white/10 text-gray-500 dark:text-gray-300 px-4 py-2.5 rounded-xl text-sm hover:border-[#00AEEF] hover:text-[#00AEEF] transition-all">
            <Eye className="w-4 h-4" /> {preview ? 'Hide' : 'Preview'}
          </button>
          <button onClick={() => setShowNewForm(true)}
            className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm">
            <FilePlus className="w-4 h-4" /> New Form
          </button>
        </div>
      </div>

      {showNewForm && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm border-2 border-[#00AEEF]/30">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#0B2345] dark:text-white">Create New Form</h2>
            <button onClick={() => setShowNewForm(false)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
          </div>
          <div className="mb-6">
            <label className="text-sm font-bold text-[#0B2345] dark:text-white block mb-3">Who is this feedback form for? *</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button type="button" onClick={() => setNewFormAudience('PATIENT')}
                className={`text-left p-5 rounded-2xl border-2 transition-all ${newFormAudience === 'PATIENT' ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/50'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Users className="w-5 h-5 text-[#00AEEF]" />
                  <span className="font-bold text-[#0B2345] dark:text-white">Patient Feedback</span>
                </div>
                <ul className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
                  <li>Patient experience</li><li>OPD/IPD services</li><li>Doctor consultation</li>
                  <li>Nursing care</li><li>Hospital facilities</li><li>Treatment satisfaction</li>
                </ul>
              </button>
              <button type="button" onClick={() => setNewFormAudience('STAFF')}
                className={`text-left p-5 rounded-2xl border-2 transition-all ${newFormAudience === 'STAFF' ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/50'}`}>
                <div className="flex items-center gap-2 mb-2">
                  <Briefcase className="w-5 h-5 text-[#00AEEF]" />
                  <span className="font-bold text-[#0B2345] dark:text-white">Staff Feedback</span>
                </div>
                <ul className="text-xs text-gray-500 dark:text-gray-400 space-y-0.5">
                  <li>Employee experience</li><li>Workplace environment</li><li>Department coordination</li>
                  <li>Management feedback</li><li>Internal operations</li><li>Staff satisfaction</li>
                </ul>
              </button>
            </div>
          </div>

          {newFormAudience === 'STAFF' && (
            <div className="mb-6">
              <label className="text-sm font-bold text-[#0B2345] dark:text-white block mb-3">Start from a template (optional)</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <button type="button" onClick={() => setSelectedTemplate('')}
                  className={`text-left p-4 rounded-xl border-2 transition-all ${selectedTemplate === '' ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/50'}`}>
                  <span className="font-semibold text-sm text-[#0B2345] dark:text-white">Blank form</span>
                  <p className="text-xs text-gray-400 mt-1">Start from scratch</p>
                </button>
                {STAFF_TEMPLATES.map((tpl) => (
                  <button key={tpl.id} type="button" onClick={() => setSelectedTemplate(tpl.id)}
                    className={`text-left p-4 rounded-xl border-2 transition-all ${selectedTemplate === tpl.id ? 'border-[#00AEEF] bg-[#EBF5FB] dark:bg-[#00AEEF]/10' : 'border-[#DCE4EC] dark:border-white/10 hover:border-[#00AEEF]/50'}`}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <LayoutTemplate className="w-3.5 h-3.5 text-[#00AEEF]" />
                      <span className="font-semibold text-sm text-[#0B2345] dark:text-white">{tpl.name}</span>
                    </div>
                    <p className="text-xs text-gray-400">{tpl.questions.length} questions</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Form Title *</label>
              <input value={newFormTitle} onChange={(e) => setNewFormTitle(e.target.value)} placeholder="e.g. Patient Satisfaction Survey"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Description (optional)</label>
              <input value={newFormDescription} onChange={(e) => setNewFormDescription(e.target.value)} placeholder="Shown to staff before they start the form"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#0B2345] dark:text-white block mb-1">Form Type Key (optional)</label>
              <input value={newFormType} onChange={(e) => setNewFormType(e.target.value)} placeholder="Auto-filled if left blank"
                className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-xl px-4 py-2.5 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
            </div>
            {error && <p className="sm:col-span-2 text-[#ED1C24] text-sm flex items-center gap-1"><AlertCircle className="w-4 h-4" />{error}</p>}
            <div className="sm:col-span-2">
              <button onClick={createForm} disabled={creatingForm}
                className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all disabled:opacity-60">
                {creatingForm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Create Form
              </button>
            </div>
          </div>
        </div>
      )}

      {success && <div className="flex items-center gap-2 bg-emerald-50 text-[#16845B] rounded-xl px-4 py-3 text-sm font-medium"><CheckCircle2 className="w-4 h-4" /> {success}</div>}

      <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-4 shadow-sm overflow-x-auto">
        <div className="flex flex-wrap gap-2">
          {filteredForms.map((f) => {
            const counts = formCounts[f.id] || { questions: 0, submissions: 0 };
            return (
              <div key={f.id} className={`relative group ${!f.is_active ? 'opacity-60' : ''}`}>
                <button onClick={() => { cancelEdit(); setSelectedForm(f.id); }}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-all pr-24 ${selectedForm === f.id ? 'bg-[#00AEEF] text-white shadow-sm' : 'bg-[#F5F7FA] dark:bg-white/10 text-gray-500 dark:text-gray-300 hover:text-[#00AEEF]'}`}>
                  <span className="flex items-center gap-2">
                    {f.audience_type === 'STAFF' ? <Briefcase className="w-3.5 h-3.5 shrink-0" /> : <Users className="w-3.5 h-3.5 shrink-0" />}
                    {f.title}
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${f.status === 'draft' ? 'bg-amber-100 text-amber-600' : f.status === 'archived' ? 'bg-gray-200 text-gray-500' : f.audience_type === 'STAFF' ? 'bg-[#EBF5FB] text-[#00AEEF]' : 'bg-emerald-100 text-emerald-600'}`}>
                      {f.status === 'draft' ? 'Draft' : f.status === 'archived' ? 'Archived' : f.audience_type}
                    </span>
                  </span>
                  <span className={`text-[10px] block mt-0.5 ${selectedForm === f.id ? 'text-white/70' : 'text-gray-400'}`}>
                    {counts.questions} Qs · {counts.submissions} responses
                  </span>
                </button>
                <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  <button onClick={(e) => { e.stopPropagation(); toggleFormActive(f); }} title={f.is_active ? 'Deactivate' : 'Activate'}
                    className="p-1 rounded text-gray-400 hover:text-[#00AEEF]">
                    {f.is_active ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); duplicateForm(f); }} title="Duplicate"
                    className="p-1 rounded text-gray-400 hover:text-[#00AEEF]">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); archiveForm(f); }} title="Archive"
                    className="p-1 rounded text-gray-400 hover:text-[#D97706]">
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); deleteForm(f); }} title="Delete"
                    className="p-1 rounded text-gray-400 hover:text-[#ED1C24]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {filteredForms.length === 0 && <p className="text-sm text-gray-400 py-2">No forms in this category. Create one above.</p>}
        </div>
      </div>

      {currentForm && (
        <>
          {currentForm.status === 'draft' && (
            <div className="flex items-center justify-between bg-amber-50 dark:bg-amber-900/20 rounded-xl px-4 py-3">
              <p className="text-sm text-amber-700 dark:text-amber-400 font-medium">This form is a draft. Publish it to make it available.</p>
              <button onClick={() => publishForm(currentForm)} className="flex items-center gap-2 bg-[#16845B] hover:bg-[#127050] text-white font-semibold px-5 py-2 rounded-lg text-sm transition-all">
                <CheckCircle2 className="w-4 h-4" /> Publish
              </button>
            </div>
          )}

          {editingQ === 'new' && (
            <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-6 shadow-sm border-2 border-[#00AEEF]/30">
              <h2 className="text-base font-bold text-[#0B2345] dark:text-white">New Question for &quot;{currentForm.title}&quot;</h2>
              {QEditForm()}
            </div>
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0B2345] dark:text-white">Questions ({questions.length})</h2>
            {!editingQ && (
              <button onClick={startNew}
                className="flex items-center gap-2 bg-[#00AEEF] hover:bg-[#0099D6] text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all shadow-sm">
                <Plus className="w-4 h-4" /> Add Question
              </button>
            )}
          </div>

          <div className="space-y-2">
            {questions.map((q, idx) => (
              <div key={q.id} className={`bg-white dark:bg-[#0F2035] rounded-2xl shadow-sm overflow-hidden ${!q.is_active ? 'opacity-50' : ''}`}>
                <div className="px-5 py-4 flex items-start gap-3">
                  <div className="flex flex-col gap-1 mt-0.5">
                    <button onClick={() => moveQuestion(q.id, 'up')} disabled={idx === 0} className="text-gray-300 hover:text-[#00AEEF] disabled:opacity-30"><ChevronUp className="w-3.5 h-3.5" /></button>
                    <button onClick={() => moveQuestion(q.id, 'down')} disabled={idx === questions.length - 1} className="text-gray-300 hover:text-[#00AEEF] disabled:opacity-30"><ChevronDown className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="w-7 h-7 rounded-lg bg-[#EBF5FB] dark:bg-[#00AEEF]/10 flex items-center justify-center text-xs font-bold text-[#00AEEF] shrink-0">{q.order_index}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-xs font-semibold bg-[#F5F7FA] dark:bg-white/10 text-gray-500 dark:text-gray-400 px-2 py-0.5 rounded-lg">{QUESTION_TYPE_LABELS[q.type] || q.type}</span>
                      {q.section && <span className="text-xs text-[#00AEEF]">{q.section}</span>}
                      {q.required && <span className="text-xs text-[#ED1C24]">Required</span>}
                      {!q.is_active && <span className="text-xs bg-gray-100 text-gray-400 px-2 py-0.5 rounded-lg">Inactive</span>}
                      {q.conditional_on_question_id && (
                        <span className="text-xs bg-[#00AEEF]/10 text-[#00AEEF] px-2 py-0.5 rounded-lg flex items-center gap-1">
                          <GitBranch className="w-3 h-3" /> Conditional
                        </span>
                      )}
                      {q.options_en && q.options_en.length > 0 && <span className="text-xs text-gray-400">{q.options_en.length} options</span>}
                    </div>
                    <p className="text-sm font-semibold text-[#0B2345] dark:text-white">{q.text_en}</p>
                    {q.description_en && <p className="text-xs text-gray-400 mt-0.5">{q.description_en}</p>}
                    {(q.text_hi || q.text_gu) && (
                      <p className="text-xs text-gray-400 mt-0.5">{q.text_hi && <span className="mr-3">HI: {q.text_hi}</span>}{q.text_gu && <span>GU: {q.text_gu}</span>}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => editingQ === q.id ? cancelEdit() : startEdit(q)}
                      className="text-xs font-medium text-[#00AEEF] hover:text-[#0099D6] px-3 py-1.5 rounded-lg hover:bg-[#EBF5FB] transition-all">
                      {editingQ === q.id ? 'Cancel' : 'Edit'}
                    </button>
                    <button onClick={() => deleteQuestion(q.id)}
                      className="text-xs font-medium text-[#ED1C24] hover:text-red-700 px-2 py-1.5 rounded-lg hover:bg-red-50 transition-all">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {editingQ === q.id && (
                  <div className="border-t border-[#DCE4EC] dark:border-white/10 px-5 pb-5 bg-[#F5F7FA]/30 dark:bg-white/5">{QEditForm()}</div>
                )}
              </div>
            ))}
            {questions.length === 0 && (
              <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-12 text-center text-gray-400 shadow-sm">
                <FormInput className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No questions yet.</p>
                <p className="text-sm mt-1">Add your first question using the button above.</p>
              </div>
            )}
          </div>

          {preview && questions.length > 0 && (
            <div className="bg-[#0B2345] rounded-2xl p-6 shadow-xl">
              <h3 className="text-white font-bold mb-4">Form Preview — {currentForm.title}</h3>
              <div className="space-y-4">
                {questions.filter((q) => q.is_active).map((q) => (
                  <div key={q.id} className="bg-white/10 rounded-xl p-4">
                    <div className="text-xs text-[#00AEEF] mb-1">{q.section || 'General'} · {QUESTION_TYPE_LABELS[q.type]}</div>
                    <p className="text-white font-medium">{q.text_en}</p>
                    {q.description_en && <p className="text-xs text-white/50 mt-1">{q.description_en}</p>}
                    {(q.type === 'smiley' || q.type === 'rating' || q.type === 'star') && (
                      <div className="flex gap-3 mt-3">{['😞','😕','😐','😊','😄'].map((e) => <div key={e} className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center text-xl">{e}</div>)}</div>
                    )}
                    {q.type === 'scale' && (
                      <div className="flex gap-1 mt-3 flex-wrap">{Array.from({length:11},(_,i)=><div key={i} className="w-9 h-9 rounded-xl bg-white/20 text-white text-sm font-bold flex items-center justify-center">{i}</div>)}</div>
                    )}
                    {(q.type === 'text' || q.type === 'long_text') && <div className="mt-3 h-12 bg-white/10 rounded-xl border border-white/20" />}
                    {q.type === 'four_level' && (
                      <div className="flex gap-2 mt-3 flex-wrap">{['Excellent','Good','Average','Poor'].map(l=><div key={l} className="px-4 py-2 rounded-xl bg-white/20 text-white text-sm font-semibold">{l}</div>)}</div>
                    )}
                    {q.type === 'yn' && (
                      <div className="flex gap-2 mt-3">{['Yes','No'].map(l=><div key={l} className="px-6 py-2 rounded-xl bg-white/20 text-white text-sm font-semibold">{l}</div>)}</div>
                    )}
                    {CHOICE_QUESTION_TYPES.includes(q.type) && q.options_en && (
                      <div className="flex gap-2 mt-3 flex-wrap">{q.options_en.map(o=><div key={o} className="px-4 py-2 rounded-xl bg-white/20 text-white text-sm">{o}</div>)}</div>
                    )}
                    {q.type === 'date' && <div className="mt-3 h-10 bg-white/10 rounded-xl border border-white/20 w-48" />}
                    {q.type === 'section' && <div className="mt-2 border-t border-white/20" />}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {!currentForm && (
        <div className="bg-white dark:bg-[#0F2035] rounded-2xl p-12 text-center text-gray-400 shadow-sm">
          <FormInput className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-medium">Select a form or create a new one.</p>
        </div>
      )}
    </div>
  );
}

function ConditionalValueSelect({ questionId, questions, value, onChange, departments }: {
  questionId: string;
  questions: Question[];
  value: string;
  onChange: (v: string) => void;
  departments: { id: string; name: string }[];
}) {
  const parent = questions.find((q) => q.id === questionId);
  if (!parent) return null;

  let options: string[] = [];
  if (parent.type === 'yn') options = ['Yes', 'No'];
  else if (parent.type === 'department') options = departments.map((d) => d.name);
  else options = parent.options_en || [];

  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className="w-full border border-[#DCE4EC] dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-[#0B1929] text-[#0B2345] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
      <option value="">Select a value...</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
