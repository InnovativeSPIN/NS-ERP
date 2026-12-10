import React, { useRef, useState } from 'react';
import { FileText, Upload, Eye, Check, Undo2 } from 'lucide-react';
import { api, useLiveData } from '@/hooks/useLiveData';
import { toast } from '@/components/ui/sonner';

export interface Paper {
  id: number;
  subject: string;
  code: string;
  semester: string;
  uploadedOn?: string;
  faculty: string;
  mine: boolean;
  status: 'pending' | 'uploaded' | 'approved';
}

const STATUS = {
  pending: { tone: 'bg-warning/10 text-warning', label: 'Pending Upload' },
  uploaded: { tone: 'bg-secondary/10 text-secondary', label: 'Under Review' },
  approved: { tone: 'bg-success/10 text-success', label: 'Approved' },
};
const button = 'inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50';
const field = 'mt-1 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm';

const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('authToken')}` });

function RequestPaper({ onSaved }: { onSaved: () => void }) {
  const [people] = useLiveData<{ faculty: { id: number; name: string }[] }>('/insights/department-people', { faculty: [] });
  const empty = { facultyId: '', subject: '', code: '', semester: '' };
  const [form, setForm] = useState(empty);
  const set = (key: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [key]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/insights/assessments/papers', { method: 'POST', body: JSON.stringify(form) });
      toast.success('Question paper requested');
      setForm(empty);
      onSaved();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <form onSubmit={save} className="widget-card grid gap-3 md:grid-cols-5 md:items-end">
      <label className="text-sm font-medium">Faculty
        <select required className={field} value={form.facultyId} onChange={set('facultyId')}>
          <option value="">Choose</option>
          {people.faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium">Subject<input required maxLength={255} className={field} value={form.subject} onChange={set('subject')} /></label>
      <label className="text-sm font-medium">Subject code<input required maxLength={20} className={field} value={form.code} onChange={set('code')} /></label>
      <label className="text-sm font-medium">Semester<input required type="number" min={1} max={8} className={field} value={form.semester} onChange={set('semester')} /></label>
      <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Request paper</button>
    </form>
  );
}

/** Question papers asked from faculty; `hod` adds requesting, approving and returning. */
export function QuestionPapers({ papers, reload, hod = false }: { papers: Paper[]; reload: () => void; hod?: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef(0);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    const res = await fetch(`/api/v1/insights/assessments/papers/${target.current}/file`, { method: 'POST', headers: auth(), body });
    const result = await res.json().catch(() => ({}));
    if (!result.success) return toast.error(result.error || result.message || 'Upload failed');
    toast.success('Question paper uploaded');
    reload();
  };

  const view = async (paper: Paper) => {
    const res = await fetch(`/api/v1/insights/assessments/papers/${paper.id}/file`, { headers: auth() });
    if (!res.ok) return toast.error('No file is available for this paper');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = `${paper.code}-question-paper.pdf`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const decide = async (paper: Paper, action: 'approve' | 'return') => {
    try {
      await api(`/insights/assessments/papers/${paper.id}`, { method: 'PUT', body: JSON.stringify({ action }) });
      toast.success(action === 'approve' ? 'Paper approved' : 'Paper returned to the faculty member');
      reload();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {hod && <RequestPaper onSaved={reload} />}
      <input ref={picker} type="file" accept="application/pdf" className="hidden" onChange={upload} />
      {papers.length === 0 && (
        <p className="widget-card text-center text-sm text-muted-foreground">
          {hod ? 'No question papers have been requested yet.' : 'Your HOD has not asked you for a question paper yet.'}
        </p>
      )}
      {papers.map((paper) => (
        <div key={paper.id} className="widget-card flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-primary/10 p-3"><FileText className="h-6 w-6 text-primary" /></div>
            <div>
              <h4 className="font-semibold text-foreground">{paper.subject}</h4>
              <p className="text-sm text-muted-foreground">{paper.code} Semester {paper.semester}{hod && ` · ${paper.faculty}`}</p>
              {paper.status !== 'pending' && paper.uploadedOn && <p className="mt-1 text-xs text-muted-foreground">Uploaded: {paper.uploadedOn}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS[paper.status].tone}`}>{STATUS[paper.status].label}</span>
            {paper.mine && paper.status !== 'approved' && (
              <button type="button" className={button} onClick={() => { target.current = paper.id; picker.current?.click(); }}>
                <Upload className="h-4 w-4" /> {paper.status === 'pending' ? 'Upload Paper' : 'Replace'}
              </button>
            )}
            {paper.status !== 'pending' && <button type="button" className={button} onClick={() => view(paper)}><Eye className="h-4 w-4" /> Download</button>}
            {hod && paper.status === 'uploaded' && (
              <>
                <button type="button" className={button} onClick={() => decide(paper, 'approve')}><Check className="h-4 w-4" /> Approve</button>
                <button type="button" className={button} onClick={() => decide(paper, 'return')}><Undo2 className="h-4 w-4" /> Return</button>
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
