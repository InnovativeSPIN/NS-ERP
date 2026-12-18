// Types and calls for the course plan in the college format.

export interface Column {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'date';
  suggestions?: string[];
}

export interface Field {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'list' | 'table' | 'matrix' | 'choices' | 'checklist';
  type?: string;
  required: boolean;
  help?: string;
  placeholder?: string;
  minItems?: number;
  columns?: any[]; // Column[] for tables, string[] for the CO-PO matrix
  rowsFrom?: string;
  unnumbered?: boolean;
  twoColumns?: boolean;
  items?: string[];
  options?: string[];
}

export interface LessonConfig {
  title: string;
  groupLabel: string;
  topicLabel: string;
  deliveryOptions: string[];
  deliveryHelp: string;
  showBtl: boolean;
  showReference: boolean;
  experiment?: boolean;
}

export interface Template {
  key: 'theory' | 'theorylab' | 'lab' | 'project';
  codeLabel?: string;
  nameLabel?: string;
  leafSignatures?: string[];
  syllabus?: Field[];
  formats?: Record<'leaf' | 'plan', import('./Letterhead').FormatNumbers>;
  title: string;
  leafTitle: string;
  format: string;
  revision: string;
  details: Field[];
  lessons: LessonConfig;
  progress: Field[];
  signatures: string[];
}

export interface CourseInfo {
  assignmentId: number;
  subjectCode: string;
  subjectName: string;
  subjectType: string;
  planType: string | null;
  syllabusType?: 'syllabus' | 'non-syllabus';
  credits: number | null;
  className: string;
  department: string;
  departmentShort: string;
  semester: number;
  year: number;
  academicYear: string;
  term: string;
  totalHours: number | null;
  periodsPerWeek: number | null;
  strength: number;
  staffName?: string;
  designation?: string;
  yearSemester?: string;
}

export interface CourseSummary extends CourseInfo {
  facultyName?: string; // HOD list only
  detailsComplete: boolean;
  detailsStarted: boolean;
  topics: number;
  topicsCovered: number;
}

export interface Lesson {
  id: number;
  sno: number;
  unit_number: number | null;
  unit_label: string | null;
  topic: string;
  co_number: string | null;
  btl: string | null;
  delivery_mode: string | null;
  reference_book: string | null;
  periods_required: number;
  periods_taken: number;
  cumulative_periods: number | null;
  is_completed: boolean;
  tentative_date: string | null;
  approval_status: string | null;
  approval_remarks: string | null;
}

export interface CoursePlan {
  info: CourseInfo;
  template: Template;
  details: Record<string, any>;
  progress: Record<string, any>;
  complete: boolean;
  lessons: Lesson[];
  students: { registerNumber: string; name: string }[]; // nominal roll of the allocated class
}

const BASE = '/api/v1/faculty/academics/my-course-plans';

const HOD_BASE = '/api/v1/department-admin/academics/faculty-course-plans';

/** HOD's read-only calls. */
export const hodCall = <T,>(path: string, method = 'GET') => request<T>(`${HOD_BASE}${path}`, method);

/** Principal / Vice Principal: every department's course plans. */
export const collegeCall = <T,>(path: string, method = 'GET') => request<T>(`/api/v1/principal/course-plans${path}`, method);

export const call = <T,>(path: string, method = 'GET', body?: unknown) => request<T>(`${BASE}${path}`, method, body);

async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const token = localStorage.getItem('authToken');
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(json.error || json.message || 'Something went wrong. Please try again.');
  return json.data as T;
}

const docxRequest = async (path: string, init: RequestInit = {}) => {
  const token = localStorage.getItem('authToken');
  const res = await fetch(`${BASE}${path}`, { ...init, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error || json.message || 'Something went wrong. Please try again.');
  }
  return res;
};

export const downloadTemplate = async (assignmentId: number, part: 'details' | 'syllabus' | 'plan') => {
  const res = await docxRequest(`/${assignmentId}/template/${part}`);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await res.blob());
  link.download = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || `course-${part}.docx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

export const uploadTemplate = async (assignmentId: number, part: 'details' | 'syllabus' | 'plan', file: File) => {
  const form = new FormData();
  form.append('file', file);
  const res = await docxRequest(`/${assignmentId}/upload/${part}`, { method: 'POST', body: form });
  return (await res.json()).data as { topics?: number; sections?: number };
};

export const dateText = (value?: string | null) => {
  if (!value) return '';
  const [y, m, d] = String(value).slice(0, 10).split('-');
  return d ? `${d}-${m}-${y}` : String(value);
};
