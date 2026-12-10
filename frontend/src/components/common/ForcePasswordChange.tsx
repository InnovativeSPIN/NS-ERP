import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import PasswordInput from '@/components/common/PasswordInput';
import { passwordProblem } from '@/utils/passwordRule';
import { api } from '@/hooks/useLiveData';

/** Covers the app until a weak password has been replaced. The server refuses everything else meanwhile. */
export default function ForcePasswordChange() {
  const { user, logout } = useAuth();
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user?.mustChangePassword) return null;

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const signOut = () => {
    logout();
    window.location.assign('/login');
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(form.next) || (form.next !== form.again ? 'The two new passwords do not match' : '');
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await api('/auth/updatepassword', { method: 'PUT', body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }) });
      signOut(); // sign in again with the new password
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="change-password-title" className="fixed inset-0 z-[100] overflow-y-auto bg-background p-6 flex">
      <form onSubmit={submit} className="m-auto w-full max-w-md space-y-4">
        <h1 id="change-password-title" className="text-2xl font-bold text-foreground">Change your password</h1>
        <p className="text-sm text-muted-foreground">Your password is too easy to guess. Choose a new one to continue: at least 4 characters.</p>
        {([['current', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['again', 'New password again', 'new-password']] as const).map(([key, label, auto]) => (
          <label key={key} className="block space-y-1 text-sm font-medium text-foreground">
            {label}
            <PasswordInput value={form[key]} onChange={set(key)} autoComplete={auto} required />
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <button type="submit" disabled={busy} className="w-full h-12 rounded-md bg-primary text-primary-foreground font-medium disabled:opacity-60">
          {busy ? 'Saving...' : 'Change password'}
        </button>
        <button type="button" onClick={signOut} className="w-full text-sm text-muted-foreground hover:underline">Sign out</button>
      </form>
    </div>
  );
}
