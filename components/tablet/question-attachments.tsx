import { useRef, useState, type ChangeEvent } from 'react';
import { Paperclip, X } from 'lucide-react';
import type { useTranslation } from '@/lib/translations';
import {
  ATTACHMENT_ACCEPT,
  classifyAttachment,
  createPendingAttachment,
  type PendingAttachment,
} from '@/lib/feedback-attachments';

interface QuestionAttachmentsProps {
  questionId: string;
  items: PendingAttachment[];
  tr: ReturnType<typeof useTranslation>;
  onAdd: (items: PendingAttachment[]) => void;
  onRemove: (id: string) => void;
}

export function QuestionAttachments({ questionId, items, tr, onAdd, onRemove }: QuestionAttachmentsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const handleFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const accepted: PendingAttachment[] = [];
    let problem = '';
    for (const file of files) {
      const check = classifyAttachment(file);
      if ('error' in check) {
        problem = check.error === 'too_large' ? tr.attachTooLarge : tr.attachUnsupported;
      } else {
        accepted.push(createPendingAttachment(questionId, file, check.kind));
      }
    }
    setError(problem);
    if (accepted.length > 0) onAdd(accepted);
  };

  return (
    <div className="mt-6 border-t border-[#DCE4EC] pt-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#0B2345]">{tr.attachMedia}</p>
          <p className="text-xs text-gray-400">{tr.attachHint}</p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-2 border-2 border-[#DCE4EC] text-[#00AEEF] font-semibold px-4 py-2 rounded-xl hover:border-[#00AEEF] transition-all"
        >
          <Paperclip className="w-4 h-4" /> {tr.attachAdd}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        multiple
        className="hidden"
        onChange={handleFiles}
      />
      {error && <p className="text-[#ED1C24] text-xs mt-2">{error}</p>}
      {items.length > 0 && (
        <ul className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {items.map((item) => (
            <li key={item.id} className="relative rounded-xl border border-[#DCE4EC] bg-[#F5F7FA] overflow-hidden">
              {item.kind === 'image' ? (
                <img src={item.previewUrl} alt={item.file.name} className="w-full h-24 object-cover" />
              ) : (
                <video src={item.previewUrl} className="w-full h-24 object-cover" muted />
              )}
              <div className="px-2 py-1 text-xs text-gray-600 truncate">{item.file.name}</div>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                aria-label={tr.attachRemove}
                className="absolute top-1 right-1 bg-white/90 text-[#ED1C24] rounded-full p-1 shadow hover:bg-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
