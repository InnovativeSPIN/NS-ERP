import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/pages/admin/superadmin/components/ui/dialog';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Label } from '@/pages/admin/superadmin/components/ui/label';

export interface StaffOption {
  faculty_id: number;
  Name: string;
  faculty_college_code?: string;
  department_id?: number;
  status?: string;
}

interface Props {
  open: boolean;
  title: string;
  description: string;
  label: string;
  noneLabel: string;
  confirmLabel: string;
  staff: StaffOption[];
  current?: number | null;
  onClose: () => void;
  onConfirm: (facultyId: number | null) => Promise<void> | void;
}

// A confirmation that asks for one staff member (or nobody)
export function StaffPickerDialog({ open, title, description, label, noneLabel, confirmLabel, staff, current, onClose, onConfirm }: Props) {
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setChoice(current ? String(current) : '');
  }, [open, current]);

  const confirm = async () => {
    setSaving(true);
    try {
      await onConfirm(choice ? Number(choice) : null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="bg-card">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="staff-choice">{label}</Label>
          <select
            id="staff-choice"
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">{noneLabel}</option>
            {staff.map((person) => (
              <option key={person.faculty_id} value={person.faculty_id}>
                {person.Name}{person.faculty_college_code ? ` (${person.faculty_college_code})` : ''}
              </option>
            ))}
          </select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={confirm} disabled={saving}>{saving ? 'Saving...' : confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
