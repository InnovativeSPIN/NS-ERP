import React, { useEffect, useState } from 'react';
import { api } from '@/hooks/useLiveData';
import { useToast } from '@/pages/admin/executive/components/ui/use-toast';

const field = 'mt-1 block w-full rounded-lg border border-border bg-card p-2.5 text-foreground shadow-sm disabled:opacity-50';

/** Timed backups and attendance reminders; both run only while the server is running. */
export default function AutomationSettings({ readOnly, onSaved }: { readOnly: boolean; onSaved: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState({ autoBackup: 'off', backupTime: '02:00', reminders: false, reminderTime: '16:00' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/executive/automation').then((b) => setForm(b.data)).catch((e) => toast({ title: 'Could not load the timed jobs', description: e.message, variant: 'destructive' }));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/executive/automation', { method: 'PUT', body: JSON.stringify(form) });
      toast({ title: 'Timed jobs saved' });
      onSaved();
    } catch (err: any) {
      toast({ title: 'Not saved', description: err.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-4 text-xs">
      <h3 className="text-lg font-bold text-foreground">Automatic Backups & Reminders</h3>
      <div className="grid gap-4 md:grid-cols-4">
        <label className="font-bold text-muted-foreground uppercase">Automatic full backup
          <select className={field} disabled={readOnly} value={form.autoBackup} onChange={(e) => setForm({ ...form, autoBackup: e.target.value })}>
            <option value="off">Off</option><option value="daily">Daily</option><option value="weekly">Weekly</option>
          </select>
        </label>
        <label className="font-bold text-muted-foreground uppercase">Backup time
          <input type="time" required className={field} disabled={readOnly} value={form.backupTime} onChange={(e) => setForm({ ...form, backupTime: e.target.value })} />
        </label>
        <label className="font-bold text-muted-foreground uppercase">Pending attendance reminder
          <select className={field} disabled={readOnly} value={form.reminders ? 'on' : 'off'} onChange={(e) => setForm({ ...form, reminders: e.target.value === 'on' })}>
            <option value="off">Off</option><option value="on">Every day</option>
          </select>
        </label>
        <label className="font-bold text-muted-foreground uppercase">Reminder time
          <input type="time" required className={field} disabled={readOnly} value={form.reminderTime} onChange={(e) => setForm({ ...form, reminderTime: e.target.value })} />
        </label>
      </div>
      <p className="text-muted-foreground">These run while the server is running, using its clock; a missed time is caught up later the same day. Old backup files are not deleted automatically.</p>
      <button type="submit" disabled={readOnly || busy} className="rounded-lg bg-blue-600 px-6 py-2.5 font-bold text-white hover:bg-blue-700 disabled:opacity-50">Save timed jobs</button>
    </form>
  );
}
