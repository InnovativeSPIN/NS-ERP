import { SignatureCard } from '@/components/common/SignatureCard';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Check, Edit2, KeyRound, Lock, Mail, Phone, ShieldCheck, User, X, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import ProfilePhotoControl from '@/components/common/ProfilePhotoControl';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/pages/faculty/components/ui/tabs';
import { Button } from '@/components/ui/button';

const ROLES: Record<string, string> = {
  superadmin: 'Super Admin',
  executiveadmin: 'Executive Admin',
  executive: 'Executive Admin',
  academicadmin: 'Academic Admin',
  academic: 'Academic Admin',
  examcelladmin: 'Exam Cell Admin',
  viceprincipal: 'Vice Principal',
  secretary: 'Secretary',
  principal: 'Principal',
  placementcelladmin: 'Placement Cell Admin',
  researchdevelopmentadmin: 'Research & Development Admin',
};

type Me = { name?: string; email?: string; phone?: string | null; designation?: string | null };
type Editable = 'name' | 'phone';

/** Profile of the logins that have no staff record. Laid out like the HOD and staff profile. */
export default function AccountProfile() {
  const { user, updateUserData } = useAuth();
  const [me, setMe] = useState<Me>({ name: user?.name, email: user?.email });
  const [editing, setEditing] = useState<Editable | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/v1/auth/me')
      .then((r) => r.json())
      .then((r) => { if (r?.success && r.data) setMe(r.data); })
      .catch(() => { /* the name and email from sign-in stay on screen */ });
  }, []);

  const role = ROLES[String(user?.role || '').toLowerCase().replace(/[^a-z]/g, '')] || user?.role || '';

  const save = async () => {
    if (!editing) return;
    const text = value.trim();
    if (editing === 'name' && !text) return setError('Please enter your name');
    setError('');
    try {
      const response = await fetch('/api/v1/auth/updatedetails', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [editing]: text || null }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.error || result?.message || 'Could not save');
      setMe(result.data);
      if (editing === 'name') updateUserData({ name: text });
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  const row = (Icon: LucideIcon, label: string, text?: string | null, field?: Editable) => (
    <div className="flex items-start gap-3 text-sm">
      <Icon className="w-4 h-4 text-primary flex-shrink-0 mt-1" />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground font-medium">{label}</p>
        {field && editing === field ? (
          <div className="space-y-1 mt-1">
            <input value={value} onChange={(e) => { setValue(e.target.value); setError(''); }} aria-label={label}
              type={field === 'phone' ? 'tel' : 'text'} maxLength={field === 'phone' ? 20 : 100}
              className="w-full rounded-md border bg-background px-2 py-1.5 text-sm" autoFocus />
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            <div className="flex gap-1">
              <button type="button" onClick={save} aria-label="Save" className="p-1 bg-green-600 text-white rounded"><Check className="w-3 h-3" /></button>
              <button type="button" onClick={() => setEditing(null)} aria-label="Cancel" className="p-1 bg-muted rounded"><X className="w-3 h-3" /></button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <p className="font-medium text-foreground break-all">{text || <span className="text-muted-foreground italic text-xs">Not set</span>}</p>
            {field && (
              <button type="button" onClick={() => { setError(''); setValue(text || ''); setEditing(field); }}
                className="p-1 hover:bg-muted rounded opacity-60 hover:opacity-100 transition-opacity flex-shrink-0" aria-label={`Edit ${label}`}>
                <Edit2 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className="mb-8">
        <h1 className="page-header font-serif text-2xl md:text-3xl font-bold text-foreground">{role} Profile</h1>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="widget-card rounded-2xl bg-card p-6 shadow-md lg:col-span-1">
          <div className="text-center">
            <ProfilePhotoControl />
            <h2 className="font-serif text-xl font-bold text-foreground break-words">{me.name}</h2>
            <p className="text-secondary font-medium">{me.designation || role}</p>
          </div>
          <div className="mt-6 space-y-4">
            <div className="bg-muted rounded-xl p-2.5 border border-border/50 text-center mb-8 max-w-[260px] mx-auto shadow-sm">
              <p className="text-xs text-muted-foreground font-semibold mb-1">Login</p>
              <p className="font-mono font-bold text-foreground text-sm break-all">{me.email}</p>
            </div>
            {row(User, 'Name', me.name, 'name')}
            {row(Mail, 'Email', me.email)}
            {row(Phone, 'Phone', me.phone, 'phone')}
          </div>
        </div>

        <div className="widget-card rounded-2xl bg-card p-6 shadow-md lg:col-span-2">
          <Tabs defaultValue="account">
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="account">Account</TabsTrigger>
              <TabsTrigger value="security">Security</TabsTrigger>
            </TabsList>
            <TabsContent value="account" className="space-y-4">
              <h3 className="flex items-center gap-2 text-lg font-serif font-bold text-foreground"><Briefcase className="w-5 h-5 text-secondary" /> Account Details</h3>
              <div className="rounded-xl border bg-muted/30 p-5 grid gap-5 sm:grid-cols-2">
                {row(Briefcase, 'Designation', me.designation || role)}
                {row(ShieldCheck, 'Role', role)}
              </div>
            </TabsContent>
            <TabsContent value="security" className="space-y-4">
              <h3 className="flex items-center gap-2 text-lg font-serif font-bold text-foreground"><Lock className="w-5 h-5 text-secondary" /> Password</h3>
              <div className="rounded-xl border bg-muted/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-muted-foreground">Change the password you use to sign in.</p>
                <Button asChild><Link to="/admin/change-password"><KeyRound className="w-4 h-4 mr-2" /> Change Password</Link></Button>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
      <SignatureCard />
    </>
  );
}
