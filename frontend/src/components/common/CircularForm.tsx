import { useState, type FormEvent } from 'react';
import { Plus, Send, X } from 'lucide-react';
import { toast } from '@/components/ui/sonner';
import { AUDIENCE_LABEL } from '@/utils/audience';

const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary';
const MAX_FILE = 10 * 1024 * 1024;

export function CircularForm({ onPosted, choices = ['faculty', 'student', 'placement', 'all'] }: { onPosted: () => void; choices?: string[] }) {
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [to, setTo] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);

    const toggle = (value: string) => setTo((now) => {
        if (value === 'all') return now.includes('all') ? [] : ['all'];
        const rest = now.filter((v) => v !== 'all');
        return rest.includes(value) ? rest.filter((v) => v !== value) : [...rest, value];
    });

    const post = async (e: FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return toast.error('Enter a title');
        if (!message.trim() && !file) return toast.error('Write the instructions or attach a file');
        if (file && file.size > MAX_FILE) return toast.error('The file must be 10 MB or smaller');
        if (!to.length) return toast.error('Choose who should receive it');

        const body = new FormData();
        body.append('title', title);
        body.append('message', message);
        body.append('targetRole', JSON.stringify(to));
        if (file) body.append('files', file);

        setBusy(true);
        try {
            const token = localStorage.getItem('authToken');
            const res = await fetch('/api/v1/announcements', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body });
            const result = await res.json();
            if (!result.success) return toast.error(result.error || result.message || 'Could not post the circular');
            toast.success('Circular posted');
            setTitle(''); setMessage(''); setFile(null); setTo([]); setOpen(false);
            onPosted();
        } catch {
            toast.error('Could not post the circular');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mb-6">
            <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
                {open ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {open ? 'Cancel' : 'New Circular'}
            </button>

            {open && (
                <form onSubmit={post} className="mt-4 space-y-4 rounded-xl border border-border bg-card p-5">
                    <label className="block space-y-1 text-sm font-medium">
                        Title
                        <input className={field} maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} />
                    </label>
                    <label className="block space-y-1 text-sm font-medium">
                        Instructions
                        <textarea className={`${field} min-h-[140px]`} value={message} onChange={(e) => setMessage(e.target.value)} />
                    </label>
                    <label className="block space-y-1 text-sm font-medium">
                        PDF or Word file (optional, up to 10 MB)
                        <input type="file" accept=".pdf,.doc,.docx" className={field} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                    </label>
                    <fieldset>
                        <legend className="mb-2 text-sm font-medium">Send to</legend>
                        <div className="flex flex-wrap gap-4">
                            {choices.map((value) => (
                                <label key={value} className="flex items-center gap-2 text-sm cursor-pointer">
                                    <input type="checkbox" checked={to.includes(value)} onChange={() => toggle(value)} />
                                    {AUDIENCE_LABEL[value]}
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
                        <Send className="w-4 h-4" /> {busy ? 'Posting…' : 'Post Circular'}
                    </button>
                </form>
            )}
        </div>
    );
}
