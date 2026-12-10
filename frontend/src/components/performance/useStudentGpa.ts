import { useEffect, useState } from 'react';
import { api } from '@/hooks/useLiveData';

/** CGPA and latest semester GPA from the student's recorded results; null while there are none. */
export function useStudentGpa(studentId?: string | number) {
  const [gpa, setGpa] = useState<{ cgpa: string | null; semester: string | null; credits: number | null }>({ cgpa: null, semester: null, credits: null });
  useEffect(() => {
    setGpa({ cgpa: null, semester: null, credits: null });
    if (!studentId) return;
    let current = true;
    api(`/performance/${studentId}`).then(({ data }) => {
      const latest = [...data.semesters].reverse().find((s: { gpa: number | null }) => s.gpa !== null);
      // a CGPA of 0 with no graded semester and no arrear means nothing is recorded yet
      const any = Boolean(latest) || data.summary.cgpa > 0 || data.summary.arrears > 0;
      if (current && any) setGpa({ cgpa: data.summary.cgpa.toFixed(2), semester: latest ? latest.gpa.toFixed(2) : null, credits: data.summary.creditsEarned });
    }).catch(() => {});
    return () => { current = false; };
  }, [studentId]);
  return gpa;
}
