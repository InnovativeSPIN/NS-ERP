import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import PageHeader from '@/pages/student/components/layout/PageHeader';
import { useToast } from '@/pages/student/hooks/use-toast';
import { api } from '@/hooks/useLiveData';

type Staff = { id: number; name: string; role: string; subject: string };
type Query = { id: string; subject: string; message: string; reply?: string; status: 'pending' | 'replied'; date: string; to: string; toSubject?: string };

const field = 'w-full rounded-lg border bg-background px-3 py-2 text-sm';

export default function Queries() {
  const { toast } = useToast();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [queries, setQueries] = useState<Query[]>([]);
  const [form, setForm] = useState({ facultyId: '', subject: '', message: '' });
  const [sending, setSending] = useState(false);

  const load = () => api('/insights/my-queries')
    .then(({ data }) => { setStaff(data.staff); setQueries(data.queries); })
    .catch((e: Error) => toast({ title: 'Could not load your queries', description: e.message, variant: 'destructive' }));
  useEffect(() => { load(); }, []);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await api('/insights/my-queries', { method: 'POST', body: JSON.stringify(form) });
      setForm({ facultyId: '', subject: '', message: '' });
      toast({ title: 'Query sent' });
      load();
    } catch (err) {
      toast({ title: 'Could not send the query', description: (err as Error).message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader title="My Queries" />
      <div className="grid gap-6 lg:grid-cols-2 mt-6">
        <form onSubmit={send} className="rounded-2xl border bg-card p-5 space-y-4 h-fit">
          <h2 className="font-semibold">Ask a query</h2>
          <label className="block text-xs font-medium space-y-1">Send to
            <select className={field} required value={form.facultyId} onChange={(e) => setForm({ ...form, facultyId: e.target.value, subject: staff.find((p) => String(p.id) === e.target.value)?.subject || '' })}>
              <option value="">Choose your HOD, mentor, class in-charge or a teacher</option>
              {staff.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.role})</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium space-y-1">Subject
            <input className={field + ' cursor-not-allowed'} required readOnly placeholder="Choose who to send to first" value={form.subject} />
          </label>
          <label className="block text-xs font-medium space-y-1">Your question
            <textarea className={field + ' min-h-32'} required maxLength={2000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
          </label>
          <button type="submit" disabled={sending} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            <Send className="w-4 h-4" /> {sending ? 'Sending...' : 'Send query'}
          </button>
        </form>
        <div className="space-y-3">
          {queries.length === 0 && <p className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">You have not asked anything yet.</p>}
          {queries.map((q) => (
            <article key={q.id} className="rounded-2xl border bg-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-sm break-words min-w-0">{q.subject}</h3>
                <span className={'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ' + (q.status === 'replied' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700')}>{q.status}</span>
              </div>
              <p className="text-xs text-muted-foreground">To {q.to || 'staff'} ({q.toSubject || 'Nil'}) on {q.date}</p>
              <p className="text-sm whitespace-pre-wrap break-words">{q.message}</p>
              {q.reply && <div className="rounded-lg bg-muted p-3"><p className="text-[11px] font-semibold mb-1">Reply</p><p className="text-sm whitespace-pre-wrap break-words">{q.reply}</p></div>}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
