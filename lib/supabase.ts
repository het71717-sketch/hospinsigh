import { createClient, SupabaseClient } from '@supabase/supabase-js';

function createBrowserClient(): SupabaseClient {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost';
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';
  return createClient(supabaseUrl, supabaseAnonKey);
}

export const supabase = createBrowserClient();

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          role: 'staff' | 'admin';
          department_id: string | null;
          is_active: boolean;
          employee_id: string | null;
          phone: string | null;
          designation: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['profiles']['Row'], 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
      };
      departments: {
        Row: {
          id: string;
          name: string;
          name_hi: string | null;
          name_gu: string | null;
          code: string | null;
          description: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
      };
      doctors: {
        Row: {
          id: string;
          name: string;
          department_id: string | null;
          specialization: string | null;
          email: string | null;
          phone: string | null;
          employee_id: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
      };
      feedback_forms: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          is_active: boolean;
          is_draft: boolean;
          version: number;
          form_type: 'OPD' | 'IPD';
          active_version_id: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      feedback_questions: {
        Row: {
          id: string;
          form_id: string;
          order_index: number;
          type: 'rating' | 'star' | 'smiley' | 'yn' | 'single' | 'multi' | 'text' | 'scale';
          required: boolean;
          conditional_on_question_id: string | null;
          conditional_on_value: string | null;
          text_en: string;
          text_hi: string | null;
          text_gu: string | null;
          options_en: string[] | null;
          options_hi: string[] | null;
          options_gu: string[] | null;
          section: string | null;
          section_hi: string | null;
          section_gu: string | null;
          is_active: boolean;
          is_complaint: boolean;
          created_at: string;
        };
      };
      feedback_responses: {
        Row: {
          id: string;
          response_number: string;
          form_id: string | null;
          form_version_id: string | null;
          patient_id: string;
          patient_name: string;
          doctor_id: string | null;
          doctor_name_raw: string | null;
          department_id: string | null;
          department_name_raw: string | null;
          visit_type: string;
          visit_date: string | null;
          visit_category: 'OPD' | 'INPATIENT';
          visit_from_date: string | null;
          visit_to_date: string | null;
          currently_admitted: boolean;
          patient_age: string | null;
          visit_number: string | null;
          ward_type: string | null;
          room_number: string | null;
          submitted_at: string;
          language: 'en' | 'hi' | 'gu';
          overall_rating: number | null;
          recommendation_score: number | null;
          status: 'pending' | 'reviewed' | 'resolved' | 'flagged';
          has_voice_note: boolean;
          session_id: string | null;
          submitted_by: string | null;
          taken_by_name: string | null;
          created_at: string;
        };
      };
      patient_visits: {
        Row: {
          id: string;
          uhid: string;
          visit_number: string | null;
          patient_name: string;
          patient_type: 'OPD' | 'IPD';
          department_id: string | null;
          doctor_id: string | null;
          admission_date: string | null;
          opd_visit_date: string | null;
          mobile_number: string | null;
          age: string | null;
          ward_type: string | null;
          ward_class: string | null;
          room_number: string | null;
          extra: Record<string, string>;
          is_archived: boolean;
          created_at: string;
        };
      };
      feedback_answers: {
        Row: {
          id: string;
          response_id: string;
          question_id: string | null;
          question_snapshot: Record<string, unknown>;
          answer_value: string | null;
          answer_values: string[] | null;
          rating_value: number | null;
          is_na: boolean;
          created_at: string;
        };
      };
      feedback_comments: {
        Row: {
          id: string;
          response_id: string;
          author_id: string | null;
          author_name: string;
          comment_type: 'text' | 'audio' | 'image';
          text_content: string | null;
          attachment_id: string | null;
          created_at: string;
        };
      };
      feedback_attachments: {
        Row: {
          id: string;
          response_id: string;
          comment_id: string | null;
          question_id: string | null;
          file_name: string;
          file_type: 'image' | 'video' | 'audio';
          file_format: string;
          file_size_bytes: number;
          storage_path: string;
          uploaded_by: string | null;
          created_at: string;
        };
      };
      feedback_status_history: {
        Row: {
          id: string;
          response_id: string;
          old_status: string | null;
          new_status: string;
          changed_by: string | null;
          changed_by_name: string | null;
          changed_at: string;
          notes: string | null;
        };
      };
      voice_notes: {
        Row: {
          id: string;
          response_id: string;
          storage_path: string;
          duration_seconds: number | null;
          transcription: string | null;
          transcription_language: string | null;
          consent_given: boolean;
          reviewed_at: string | null;
          reviewed_by: string | null;
          is_deleted: boolean;
          created_at: string;
        };
      };
      complaints: {
        Row: {
          id: string;
          response_id: string;
          description: string;
          category: string | null;
          status: 'open' | 'assigned' | 'in_progress' | 'resolved' | 'closed';
          priority: 'low' | 'normal' | 'high' | 'urgent';
          assigned_to: string | null;
          resolved_at: string | null;
          resolution_notes: string | null;
          created_at: string;
          updated_at: string;
        };
      };
      audit_logs: {
        Row: {
          id: string;
          table_name: string;
          record_id: string | null;
          action: string;
          old_value: Record<string, unknown> | null;
          new_value: Record<string, unknown> | null;
          changed_by: string | null;
          changed_by_name: string | null;
          changed_at: string;
          reason: string | null;
          metadata: Record<string, unknown> | null;
        };
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          message: string;
          type: 'info' | 'success' | 'warning' | 'error';
          related_id: string | null;
          related_type: string | null;
          is_read: boolean;
          created_at: string;
        };
      };
      deletion_tokens: {
        Row: {
          id: string;
          response_id: string;
          admin_id: string;
          token: string;
          is_used: boolean;
          is_bulk: boolean;
          response_ids_bulk: string[];
          expires_at: string;
          created_at: string;
        };
      };
    };
  };
};
