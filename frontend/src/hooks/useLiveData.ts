import { CSV_HEADER } from '@/utils/collegeHeader';
import { recordDownload } from '@/utils/recordDownload';
import { useCallback, useEffect, useState } from 'react';

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken')}`, 'Content-Type': 'application/json' });

/** Calls the API with the signed-in user's token and returns the parsed body. */
export async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`/api/v1${path}`, { ...init, headers: headers() });
  const body = await res.json();
  if (!body.success) throw new Error(body.error || body.message || `Request failed (${res.status})`);
  return body;
}

/** Loads `data` from an endpoint; the second value reloads it after a change. */
export function useLiveData<T>(path: string, initial: T): [T, () => void] {
  const [data, setData] = useState<T>(initial);
  const load = useCallback(() => {
    api(path).then((body) => setData(body.data)).catch((err) => console.error(`Failed to load ${path}`, err));
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return [data, load];
}

export interface Reports {
  months: string[];
  attendance: { name: string; attendance: number }[];
  performance: { name: string; avg: number }[];
  grades: { name: string; value: number }[];
  shortage: { rollNo: string; name: string; className: string; attendance: number; shortage: number }[];
  departments: { dept: string; students: number; faculty: number; attendance: number; passRate: number }[];
  summary: Record<'students' | 'faculty' | 'departments' | 'classes' | 'avgAttendance' | 'avgScore' | 'classesConducted' | 'syllabusCoverage' | 'internalAssessments' | 'shortageCount' | 'avgClassStrength' | 'passRate', number>;
}

export const NO_REPORTS: Reports = {
  months: [], attendance: [], performance: [], grades: [], shortage: [], departments: [],
  summary: { students: 0, faculty: 0, departments: 0, classes: 0, avgAttendance: 0, avgScore: 0, classesConducted: 0, syllabusCoverage: 0, internalAssessments: 0, shortageCount: 0, avgClassStrength: 0, passRate: 0 },
};

export function downloadText(filename: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Header names are what the course plan CSV upload reads. */
export const downloadCoursePlanTemplate = () => downloadText('Course-Plan-Template.csv',
  'sno,unit_label,topic,co_number,btl,delivery_mode,reference_book,periods_required,tentative_date\n' +
  '1,Unit 1,Introduction to the subject,CO1,BT2,PPT,T1,1,2027-01-11\n');

export function downloadCsv(filename: string, rows: object[]) {
  if (!rows.length) return false;
  const columns = Object.keys(rows[0]).filter((k) => k !== 'password' && typeof (rows[0] as any)[k] !== 'object');
  // quote every cell and neutralise spreadsheet formulas
  const cell = (v: unknown) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const csv = [columns.map(cell).join(','), ...rows.map((r: any) => columns.map((c) => cell(r[c])).join(','))].join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + CSV_HEADER + csv], { type: 'text/csv;charset=utf-8;' }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
  recordDownload(filename);
  return true;
}
