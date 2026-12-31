'use client';

import { CheckCircle, Star } from 'lucide-react';
import { QUESTION_TYPE_LABELS, type FormQuestion, type AnswerValue, type QuestionType } from '@/lib/feedback-forms';

const STAR_COUNT = 5;

export function QuestionInput({ question, value, onChange, departments, lang = 'en' }: {
  lang?: 'en' | 'hi' | 'gu';
  question: FormQuestion;
  value: AnswerValue;
  onChange: (v: AnswerValue) => void;
  departments: { id: string; name: string }[];
}) {
  // show the translated label, but save the English value
  const translated = lang === 'en' ? null : (question as unknown as Record<string, string[] | null>)[`options_${lang}`];
  const label = (o: string) => translated?.[(question.options_en || []).indexOf(o)] || o;
  const type = question.type as QuestionType;
  const strValue = typeof value === 'string' ? value : '';
  const numValue = typeof value === 'number' ? value : undefined;
  const arrValue = Array.isArray(value) ? value : [];

  if (type === 'star' || type === 'smiley' || type === 'rating') {
    const emojis = ['😞', '😕', '😐', '😊', '😄'];
    return (
      <div className="flex justify-center gap-3 flex-wrap">
        {Array.from({ length: STAR_COUNT }, (_, i) => i + 1).map((v) => (
          <button key={v} onClick={() => onChange(v)}
            className={`w-16 h-16 rounded-2xl border-2 flex items-center justify-center transition-all touch-target
              ${numValue === v ? 'bg-[#00AEEF] border-[#00AEEF] text-white scale-110' : 'border-[#DCE4EC] hover:border-[#00AEEF]'}`}>
            {type === 'smiley' ? <span className="text-3xl">{emojis[v - 1]}</span> : <Star className={`w-7 h-7 ${numValue === v ? 'fill-white' : 'fill-gray-200 text-gray-300'}`} />}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'scale') {
    return (
      <div>
        <div className="flex justify-between text-xs text-gray-400 mb-2 px-1">
          <span>Not likely</span><span>Very likely</span>
        </div>
        <div className="flex gap-2 flex-wrap justify-center">
          {Array.from({ length: 11 }, (_, i) => (
            <button key={i} onClick={() => onChange(i)}
              className={`w-12 h-12 rounded-xl border-2 text-base font-bold transition-all touch-target
                ${numValue === i ? 'bg-[#00AEEF] border-[#00AEEF] text-white scale-110' : 'border-[#DCE4EC] text-gray-600 hover:border-[#00AEEF]'}`}>
              {i}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (type === 'four_level') {
    const labels = ['Excellent', 'Good', 'Average', 'Poor'];
    return (
      <div className="grid grid-cols-2 gap-3">
        {labels.map((l) => (
          <button key={l} onClick={() => onChange(l)}
            className={`py-5 rounded-2xl border-2 text-lg font-bold transition-all touch-target ${strValue === l ? 'bg-[#00AEEF] border-[#00AEEF] text-white shadow-md' : 'border-[#DCE4EC] text-[#0B2345] hover:border-[#00AEEF]'}`}>
            {l}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'yn') {
    return (
      <div className="flex gap-3 justify-center">
        {['Yes', 'No'].map((l) => (
          <button key={l} onClick={() => onChange(l)}
            className={`px-10 py-5 rounded-2xl border-2 text-lg font-bold transition-all touch-target ${strValue === l ? 'bg-[#00AEEF] border-[#00AEEF] text-white shadow-md' : 'border-[#DCE4EC] text-[#0B2345] hover:border-[#00AEEF]'}`}>
            {l}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'text' || type === 'long_text') {
    return (
      <textarea value={strValue} onChange={(e) => onChange(e.target.value)} placeholder="Type your answer..."
        rows={type === 'long_text' ? 6 : 4}
        className="w-full border border-[#DCE4EC] rounded-2xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[#00AEEF] resize-none" />
    );
  }

  if (type === 'single' || type === 'dropdown') {
    const options = question.options_en || [];
    if (type === 'dropdown') {
      return (
        <select value={strValue} onChange={(e) => onChange(e.target.value)}
          className="w-full border border-[#DCE4EC] rounded-xl px-4 py-3 text-base bg-white text-[#0B2345] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
          <option value="">Select an option...</option>
          {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
        </select>
      );
    }
    return (
      <div className="space-y-2">
        {options.map((o) => (
          <button key={o} onClick={() => onChange(o)}
            className={`w-full text-left px-5 py-4 rounded-2xl border-2 text-base font-medium transition-all touch-target ${strValue === o ? 'bg-[#00AEEF] border-[#00AEEF] text-white' : 'border-[#DCE4EC] text-[#0B2345] hover:border-[#00AEEF]'}`}>
            {label(o)}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'multi') {
    const options = question.options_en || [];
    const toggle = (o: string) => {
      if (arrValue.includes(o)) onChange(arrValue.filter((v) => v !== o));
      else onChange([...arrValue, o]);
    };
    return (
      <div className="space-y-2">
        {options.map((o) => (
          <button key={o} onClick={() => toggle(o)}
            className={`w-full text-left px-5 py-4 rounded-2xl border-2 text-base font-medium transition-all touch-target flex items-center justify-between ${arrValue.includes(o) ? 'bg-[#00AEEF] border-[#00AEEF] text-white' : 'border-[#DCE4EC] text-[#0B2345] hover:border-[#00AEEF]'}`}>
            {label(o)}
            {arrValue.includes(o) && <CheckCircle className="w-5 h-5" />}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'date') {
    return (
      <input type="date" value={strValue} onChange={(e) => onChange(e.target.value)}
        className="w-full sm:w-auto border border-[#DCE4EC] rounded-xl px-4 py-3 text-base bg-white text-[#0B2345] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]" />
    );
  }

  if (type === 'department') {
    return (
      <select value={strValue} onChange={(e) => onChange(e.target.value)}
        className="w-full border border-[#DCE4EC] rounded-xl px-4 py-3 text-base bg-white text-[#0B2345] focus:outline-none focus:ring-2 focus:ring-[#00AEEF]">
        <option value="">Select your department...</option>
        {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
      </select>
    );
  }

  if (type === 'designation') {
    const designations = ['Doctor', 'Nurse', 'Technician', 'Pharmacist', 'Administrator', 'Housekeeping', 'Security', 'Other'];
    return (
      <div className="flex flex-wrap gap-2">
        {designations.map((d) => (
          <button key={d} onClick={() => onChange(d)}
            className={`px-5 py-3 rounded-xl border-2 text-sm font-semibold transition-all touch-target ${strValue === d ? 'bg-[#00AEEF] border-[#00AEEF] text-white' : 'border-[#DCE4EC] text-[#0B2345] hover:border-[#00AEEF]'}`}>
            {d}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'section') return null;

  return <p className="text-gray-400 text-sm">Unsupported question type: {QUESTION_TYPE_LABELS[type]}</p>;
}
