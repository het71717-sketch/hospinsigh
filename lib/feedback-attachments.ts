import { supabase } from '@/lib/supabase';

export type AttachmentKind = 'image' | 'video';

export interface PendingAttachment {
  id: string;
  questionId: string;
  file: File;
  kind: AttachmentKind;
  previewUrl: string;
}

const MB = 1024 * 1024;
const MAX_BYTES: Record<AttachmentKind, number> = { image: 10 * MB, video: 50 * MB };

const FILE_TYPES: Record<string, { kind: AttachmentKind; ext: string }> = {
  'image/jpeg': { kind: 'image', ext: 'jpg' },
  'image/png': { kind: 'image', ext: 'png' },
  'image/webp': { kind: 'image', ext: 'webp' },
  'image/gif': { kind: 'image', ext: 'gif' },
  'video/mp4': { kind: 'video', ext: 'mp4' },
  'video/webm': { kind: 'video', ext: 'webm' },
  'video/quicktime': { kind: 'video', ext: 'mov' },
};

export const ATTACHMENT_ACCEPT = Object.keys(FILE_TYPES).join(',');

export type AttachmentCheck = { kind: AttachmentKind } | { error: 'unsupported' | 'too_large' };

export function classifyAttachment(file: File): AttachmentCheck {
  const info = FILE_TYPES[file.type];
  if (!info) return { error: 'unsupported' };
  if (file.size > MAX_BYTES[info.kind]) return { error: 'too_large' };
  return { kind: info.kind };
}

export function createPendingAttachment(questionId: string, file: File, kind: AttachmentKind): PendingAttachment {
  return {
    id: crypto.randomUUID(),
    questionId,
    file,
    kind,
    previewUrl: URL.createObjectURL(file),
  };
}

export function releasePendingAttachment(item: PendingAttachment) {
  URL.revokeObjectURL(item.previewUrl);
}

/**
 * Uploads each attachment to private storage and records it against its response and question.
 * Returns the ids of the attachments that were saved; anything missing from the result failed.
 */
export async function uploadFeedbackAttachments(
  responseId: string,
  uploadedBy: string,
  items: PendingAttachment[],
): Promise<string[]> {
  const savedIds: string[] = [];

  for (const item of items) {
    const ext = FILE_TYPES[item.file.type]?.ext;
    if (!ext) continue;
    const storagePath = `${responseId}/${item.questionId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('feedback-attachments')
      .upload(storagePath, item.file, { contentType: item.file.type });
    if (uploadError) continue;

    const { error: insertError } = await supabase.from('feedback_attachments').insert({
      response_id: responseId,
      question_id: item.questionId,
      file_name: item.file.name.slice(0, 255),
      file_type: item.kind,
      file_format: ext,
      file_size_bytes: item.file.size,
      storage_path: storagePath,
      uploaded_by: uploadedBy,
    });
    if (insertError) {
      await supabase.storage.from('feedback-attachments').remove([storagePath]);
      continue;
    }

    savedIds.push(item.id);
  }

  return savedIds;
}
