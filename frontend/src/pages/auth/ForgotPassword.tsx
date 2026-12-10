import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Input } from '@/pages/admin/superadmin/components/ui/input';
import { Label } from '@/pages/admin/superadmin/components/ui/label';
import PasswordInput from '@/components/common/PasswordInput';
import { toast } from '@/components/ui/sonner';
import { passwordProblem } from '@/utils/passwordRule';

type Step = 'email' | 'code' | 'password';

const send = async (path: string, method: string, body: object) => {
  const response = await fetch(`/api/v1/auth/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || result?.message || 'Something went wrong. Please try again.');
};

export default function ForgotPassword() {
  // Each step is its own page; the email and code travel in the navigation state, so a refresh starts over
  const location = useLocation();
  const carried = (location.state || {}) as { email?: string; code?: string };
  const step: Step = location.pathname.endsWith('/code') ? 'code' : location.pathname.endsWith('/new') ? 'password' : 'email';
  const [email, setEmail] = useState(carried.email || '');
  const [code, setCode] = useState(carried.code || '');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () => run(async () => {
    await send('forgotpassword', 'POST', { email: email.trim() });
    toast.success('A code has been sent to your email.');
    navigate('/forgot-password/code', { state: { email: email.trim() } });
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'email') return sendCode();
    if (step === 'code') {
      return run(async () => {
        await send('verify-reset-code', 'POST', { email: email.trim(), code: code.trim() });
        navigate('/forgot-password/new', { state: { email: email.trim(), code: code.trim() } });
      });
    }
    const problem = passwordProblem(password.trim()) || (password !== again ? 'The two passwords do not match' : null);
    if (problem) return setError(problem);
    return run(async () => {
      // Trimmed the same way the sign-in page trims it
      await send('resetpassword', 'PUT', { email: email.trim(), code: code.trim(), password: password.trim() });
      toast.success('Password changed. Please sign in.');
      navigate('/login', { replace: true });
    });
  };

  if (step !== 'email' && !carried.email) return <Navigate to="/forgot-password" replace />;
  if (step === 'password' && !carried.code) return <Navigate to="/forgot-password" replace />;

  const title = { email: 'Forgot password', code: 'Enter the code', password: 'Choose a new password' }[step];
  const action = { email: 'Send code', code: 'Verify code', password: 'Change password' }[step];

  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-background">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {step === 'email' && 'Enter the email of your account. We will email you a 6-digit code.'}
            {step === 'code' && `Check the inbox of ${email.trim()}. The code works for 10 minutes.`}
            {step === 'password' && 'At least 4 characters.'}
          </p>
        </div>

        {step === 'email' && (
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12" autoComplete="username" required />
          </div>
        )}
        {step === 'code' && (
          <div className="space-y-2">
            <Label htmlFor="code">6-digit code</Label>
            <Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="h-12 tracking-[0.4em]" required />
          </div>
        )}
        {step === 'password' && (
          <>
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <PasswordInput id="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="again">Type it again</Label>
              <PasswordInput id="again" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required />
            </div>
          </>
        )}

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <Button type="submit" className="w-full h-12 text-base font-medium bg-primary hover:bg-primary/90" disabled={busy}>
          {busy ? 'Please wait…' : action}
        </Button>

        <div className="flex justify-between text-sm">
          <Link to="/login" className="text-primary hover:underline">Back to sign in</Link>
          {step === 'code' && (
            <button type="button" onClick={sendCode} disabled={busy} className="text-primary hover:underline disabled:opacity-50">
              Send a new code (after 1 minute)
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
