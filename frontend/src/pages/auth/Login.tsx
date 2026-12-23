import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import nsErpLogo from '@/assets/ns-erp.png';
import AnimatedLogo from '@/components/common/AnimatedLogo';
import PasswordInput from '@/components/common/PasswordInput';
import { UserRole } from '@/types/auth';
import { Button } from '@/pages/admin/superadmin/components/ui/button';
import { Input } from '@/pages/admin/superadmin/components/ui/input';
import { Label } from '@/pages/admin/superadmin/components/ui/label';
import { Lock, Mail } from 'lucide-react';
import { toast } from '@/components/ui/sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/pages/admin/superadmin/components/ui/alert-dialog';

const roleRoutes: Record<string, string> = {
  secretary: '/admin/secretary',
  'leave-admin': '/leave-admin',
  student: '/student/dashboard',
  faculty: '/faculty/dashboard',
  'department-admin': '/admin/department-admin/dashboard',
  executive: '/admin/executive/dashboard',
  executiveadmin: '/admin/executive/dashboard',
  'executive-admin': '/admin/executive/dashboard',
  principal: '/admin/executive/dashboard',
  'vice-principal': '/admin/secretary',
  'vice principal': '/admin/executive/dashboard',
  superadmin: '/admin/superadmin',
  'super-admin': '/admin/superadmin',
  academic: '/admin/academic',
  academicadmin: '/admin/academic',
  exam_cell_admin: '/admin/exam-cell',
  placement_cell_admin: '/admin/superadmin',
  research_development_admin: '/admin/superadmin',
};


// Entrance: each part fades in and rises, one after another. Skipped when the device asks for less motion.
const RISE = 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 fill-mode-both';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const signedInHere = useRef(false); // greet only after pressing Sign In, not when already signed in
  const { login, isAuthenticated, user } = useAuth();
  const { loginError, clearLoginError } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isAuthenticated && user?.role) {
      const userRoleStr = (typeof user.role === 'object' ? (user.role as any)?.role_name || (user.role as any)?.name : user.role)?.toString().toLowerCase();
      const target = (userRoleStr && roleRoutes[userRoleStr]) || roleRoutes[user.role] || '/student/dashboard';
      if (!signedInHere.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        navigate(target, { replace: true });
        return;
      }
      setWelcome(true);
      const timer = setTimeout(() => navigate(target, { replace: true }), 1600);
      return () => clearTimeout(timer);
    }
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    signedInHere.current = true;
    const success = await login(email, password);
    signedInHere.current = success;
    setIsLoading(false);

    if (success) {
      toast.success('Welcome back! Logged in successfully.');
    } else {
      toast.error('Sign-in failed. Check your details; five wrong passwords lock the account for 15 minutes.');
    }
  };

  return (
    <div className="min-h-screen flex">
      {welcome && (
        <div role="status" className="fixed inset-0 z-50 bg-primary animate-in fade-in duration-300">
        <div className="flex h-full flex-col items-center justify-center gap-6 p-6 text-center gradient-primary">
          <div className="relative h-40 w-40 animate-in zoom-in-50 duration-700">
            <span className="absolute inset-0 animate-spin rounded-full border-4 border-white/20 border-t-white" />
            <img src={nsErpLogo} alt="" className="absolute inset-3 h-[136px] w-[136px] object-contain" />
          </div>
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 delay-300 fill-mode-both">
            <p className="text-3xl font-bold text-primary-foreground">Welcome, {user?.name}</p>
            <p className="mt-2 text-primary-foreground/80">Opening your dashboard...</p>
          </div>
        </div>
        </div>
      )}
      {/* Left side - Branding */}
      <div className="relative hidden overflow-hidden lg:flex lg:w-1/2 gradient-primary items-center justify-center p-12">
        <div className="max-w-md text-center">
          <div className="mb-8 flex justify-center">
            <AnimatedLogo className="w-[min(36vw,380px)]" />
          </div>
          <h1 className={`text-4xl font-bold text-primary-foreground mb-4 ${RISE}`} style={{ animationDelay: '4.2s' }}>
            NS-ERP
          </h1>
          <p className={`text-lg text-primary-foreground/80 ${RISE}`} style={{ animationDelay: '4.4s' }}>
            Education management system for students, faculty, and administration.
          </p>
        </div>
      </div>

      {/* Right side - Login form */}
      <div className="flex flex-col w-full lg:w-1/2 min-h-screen p-8 bg-[#f3e9d8] justify-between">
        <div className="w-full max-w-md mx-auto my-auto space-y-8">
          <div className={`text-center lg:hidden mb-8 ${RISE}`}>
            <img
                src={nsErpLogo}
                alt="NS-ERP"
                className="h-24 w-auto object-contain"
              />
            <div>
              <h1 className="font-bold text-white text-sm leading-tight uppercase tracking-tight">NS-ERP</h1>
            </div>
          </div>

          <Link to="/" className="inline-block text-sm text-muted-foreground hover:text-primary hover:underline">← Back to home</Link>
          <h1 className="sr-only">Sign in</h1>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className={`space-y-2 delay-150 ${RISE}`}>
              <Label htmlFor="email" className="flex items-center gap-2">
                <Mail className="h-4 w-4" />
                Email or register number
              </Label>
              <Input
                id="email"
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email or register number"
                className="h-12"
                autoComplete="username"
                required
              />
            </div>

            <div className={`space-y-2 delay-300 ${RISE}`}>
              <Label htmlFor="password" className="flex items-center gap-2">
                <Lock className="h-4 w-4" />
                Password
              </Label>
              <PasswordInput
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
              />
              <div className="text-right">
                <Link to="/forgot-password" state={{ email }} className="text-sm text-primary hover:underline">Forgot password?</Link>
              </div>
            </div>

            <div className={`delay-500 ${RISE}`}>
            <Button
              type="submit"
              className="w-full h-12 text-base font-medium bg-primary hover:bg-primary/90 motion-safe:active:scale-[0.98]"
              disabled={isLoading}
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Signing in...
                </span>
              ) : (
                'Sign In'
              )}
            </Button>
            </div>
          </form>

          <AlertDialog open={!!loginError} onOpenChange={(open) => { if (!open) clearLoginError(); }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Sign-in failed</AlertDialogTitle>
                <AlertDialogDescription>
                  {loginError || 'Invalid credentials or user not found.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={() => clearLoginError()}>Close</AlertDialogCancel>
                <AlertDialogAction onClick={() => clearLoginError()}>OK</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  );
}

