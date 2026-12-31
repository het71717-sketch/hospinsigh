export type QuestionType =
  | 'smiley' | 'scale' | 'text' | 'four_level' | 'yn' | 'single' | 'multi' | 'rating' | 'star'
  | 'long_text' | 'dropdown' | 'date' | 'department' | 'designation' | 'section';

export type FormAudience = 'PATIENT' | 'STAFF';
export type FormStatus = 'draft' | 'published' | 'archived';
export type AnswerValue = string | string[] | number | null;

export interface FormQuestion {
  id: string;
  form_id: string;
  order_index: number;
  type: QuestionType;
  required: boolean;
  text_en: string;
  text_hi: string | null;
  text_gu: string | null;
  description_en: string | null;
  section: string | null;
  section_hi: string | null;
  section_gu: string | null;
  options_en: string[] | null;
  is_active: boolean;
  is_complaint: boolean;
  conditional_on_question_id: string | null;
  conditional_on_value: string | null;
}

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  text: 'Short text',
  long_text: 'Long text',
  single: 'Single choice',
  multi: 'Multiple choice',
  dropdown: 'Dropdown',
  yn: 'Yes / No',
  star: 'Star rating (1-5)',
  rating: 'Number rating (1-5)',
  scale: 'Numeric scale (0-10)',
  smiley: 'Smiley rating (1-5)',
  four_level: 'Four-level (Excellent to Poor)',
  date: 'Date',
  department: 'Department selection',
  designation: 'Designation selection',
  section: 'Section heading',
};

export const CHOICE_QUESTION_TYPES: QuestionType[] = ['single', 'multi', 'dropdown'];
export const CONDITION_SOURCE_TYPES: QuestionType[] = ['single', 'dropdown', 'yn', 'multi'];

export const FOUR_LEVEL_OPTIONS = ['Excellent', 'Good', 'Average', 'Poor'];
export const DEPARTMENT_OPTIONS_NOTE = 'Options come from the departments list.';

export const STAFF_DESIGNATIONS = [
  'Doctor', 'Nurse', 'Technician', 'Pharmacist', 'Administrator', 'Housekeeping', 'Security', 'Other',
];

export interface StaffTemplateQuestion {
  text: string;
  type: QuestionType;
  required?: boolean;
  options?: string[];
}

export interface StaffTemplate {
  id: string;
  name: string;
  description: string;
  questions: StaffTemplateQuestion[];
}

const SATISFACTION_RATING: StaffTemplateQuestion['type'] = 'star';

export const STAFF_TEMPLATES: StaffTemplate[] = [
  {
    id: 'employee_satisfaction',
    name: 'Employee Satisfaction Survey',
    description: 'Measure overall job satisfaction and the day-to-day working experience.',
    questions: [
      { text: 'Overall job satisfaction', type: SATISFACTION_RATING, required: true },
      { text: 'Workplace environment', type: SATISFACTION_RATING, required: true },
      { text: 'Work-life balance', type: SATISFACTION_RATING, required: true },
      { text: 'Management support', type: SATISFACTION_RATING, required: true },
      { text: 'Career development opportunities', type: SATISFACTION_RATING, required: false },
      { text: 'Recognition and appreciation', type: SATISFACTION_RATING, required: false },
      { text: 'Suggestions', type: 'long_text', required: false },
    ],
  },
  {
    id: 'department_feedback',
    name: 'Department Feedback',
    description: 'Understand how departments coordinate and where daily operations get stuck.',
    questions: [
      { text: 'Department coordination', type: SATISFACTION_RATING, required: true },
      { text: 'Communication between teams', type: SATISFACTION_RATING, required: true },
      { text: 'Availability of resources', type: SATISFACTION_RATING, required: true },
      { text: 'Operational efficiency', type: SATISFACTION_RATING, required: true },
      { text: 'Interdepartmental support', type: SATISFACTION_RATING, required: false },
      { text: 'Issues affecting daily operations', type: 'long_text', required: false },
    ],
  },
  {
    id: 'management_leadership',
    name: 'Management & Leadership Feedback',
    description: 'Capture staff views on leadership, communication and decision-making.',
    questions: [
      { text: 'Leadership support', type: SATISFACTION_RATING, required: true },
      { text: 'Management communication', type: SATISFACTION_RATING, required: true },
      { text: 'Decision-making transparency', type: SATISFACTION_RATING, required: true },
      { text: 'Problem resolution', type: SATISFACTION_RATING, required: false },
      { text: 'Staff engagement', type: SATISFACTION_RATING, required: false },
      { text: 'Suggestions for improvement', type: 'long_text', required: false },
    ],
  },
  {
    id: 'workplace_facilities',
    name: 'Workplace & Facilities Feedback',
    description: 'Review cleanliness, equipment, safety and break facilities for staff.',
    questions: [
      { text: 'Cleanliness', type: SATISFACTION_RATING, required: true },
      { text: 'Staff facilities', type: SATISFACTION_RATING, required: true },
      { text: 'Equipment availability', type: SATISFACTION_RATING, required: true },
      { text: 'Safety and working conditions', type: SATISFACTION_RATING, required: true },
      { text: 'Break facilities', type: SATISFACTION_RATING, required: false },
      { text: 'Infrastructure concerns', type: 'long_text', required: false },
    ],
  },
  {
    id: 'training_development',
    name: 'Training & Development Feedback',
    description: 'Assess training quality, availability and skill-building needs.',
    questions: [
      { text: 'Training quality', type: SATISFACTION_RATING, required: true },
      { text: 'Availability of training', type: SATISFACTION_RATING, required: true },
      { text: 'Skill development opportunities', type: SATISFACTION_RATING, required: false },
      { text: 'Confidence in performing responsibilities', type: SATISFACTION_RATING, required: false },
      { text: 'Additional training requirements', type: 'long_text', required: false },
    ],
  },
];

export const STAFF_BASE_QUESTIONS: StaffTemplateQuestion[] = [
  { text: 'Department', type: 'department', required: true },
  { text: 'Designation', type: 'designation', required: true },
];

export function isQuestionVisible(
  question: FormQuestion,
  answers: Record<string, AnswerValue>,
  all: FormQuestion[],
  depth = 0,
): boolean {
  if (!question.conditional_on_question_id) return true;
  if (depth > 20) return false;
  const parent = all.find((p) => p.id === question.conditional_on_question_id);
  if (!parent || !isQuestionVisible(parent, answers, all, depth + 1)) return false;
  const value = answers[parent.id];
  const expected = question.conditional_on_value ?? '';
  if (Array.isArray(value)) return value.includes(expected);
  return String(value ?? '') === expected;
}

export function isAnswerEmpty(value: AnswerValue | undefined): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}
