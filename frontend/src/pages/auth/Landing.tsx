import { Link, Navigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import AnimatedLogo from '@/components/common/AnimatedLogo';

// Animated logo, then the Sign In button and a footer.
export default function Landing() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/login" replace />; // the login page sends them to their dashboard

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center gap-10 overflow-hidden gradient-primary px-6 pb-16 pt-6">
      <h1 className="sr-only">NS-ERP</h1>
      <div aria-hidden="true">
        <span className="absolute -left-20 -top-20 h-72 w-72 rounded-full bg-white/10 blur-2xl motion-safe:animate-[pulse_6s_ease-in-out_infinite]" />
        <span className="absolute -bottom-24 -right-16 h-96 w-96 rounded-full bg-amber-300/20 blur-3xl motion-safe:animate-[pulse_8s_ease-in-out_infinite]" />
      </div>

      <AnimatedLogo />

      <div className="relative motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-6 motion-safe:duration-700 fill-mode-both" style={{ animationDelay: '4.7s' }}>
        <Link
          to="/login"
          className="group inline-flex items-center gap-2 rounded-full bg-[#f3e9d8] px-10 py-3.5 text-base font-semibold text-primary transition hover:shadow-xl motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f3e9d8]/50"
        >
          Sign In
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>

      <footer className="absolute inset-x-0 bottom-0 px-4 py-4 text-center text-sm text-primary-foreground/75 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-1000 fill-mode-both" style={{ animationDelay: '5s' }}>
        Made by NSCET
      </footer>
    </main>
  );
}
