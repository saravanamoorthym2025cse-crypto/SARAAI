import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';

export function AuthPage() {
  const { login, register } = useAuth();
  const { pushToast } = useToast();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        pushToast({ title: 'Welcome back', message: 'Signed in to SARA AI.', variant: 'success' });
      } else {
        await register(name.trim(), email.trim(), password);
        pushToast({ title: 'Account created', message: 'Your SARA AI workspace is ready.', variant: 'success' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[#070B14] text-slate-100">
      {/* Left Visual Showcase */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden border-r border-white/10 p-10">
        <img
          src="/src/assets/images/auth_neural_horizon_1796964447493.jpg"
          alt="SARA AI neural glass sculpture"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/45 to-[#070B14]/65" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-9 w-9 overflow-hidden rounded-lg border border-white/20 bg-slate-900">
            <img
              src="/src/assets/images/sara_assistant_emblem_1796964446239.jpg"
              alt="SARA AI emblem"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-white">SARA AI</span>
        </div>

        <div className="relative z-10 max-w-lg space-y-4">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white leading-tight">
            Your personal AI operating system for voice, tasks, and memory.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Converse naturally in real time, schedule persistent reminders across time zones, automate task workflows, and organize personal context in one private workspace.
          </p>
          <div className="flex items-center gap-3 pt-2 text-xs text-slate-400">
            <span>Real-time Voice</span>
            <span aria-hidden="true">·</span>
            <span>Automated Task Tools</span>
            <span aria-hidden="true">·</span>
            <span>Private Memory Vault</span>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <div className="flex lg:hidden items-center gap-2.5 pb-2">
              <span className="font-display text-xl font-bold text-white">SARA AI</span>
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              {mode === 'login' ? 'Sign in to your workspace' : 'Create your SARA account'}
            </h1>
            <p className="text-sm text-slate-400">
              {mode === 'login'
                ? 'Access your encrypted tasks, reminders, memory vault, and voice sessions.'
                : 'Set up your personal assistant profile in seconds.'}
            </p>
          </div>

          <div className="flex rounded-lg border border-white/10 bg-[#0E1525] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="w-full rounded-lg border border-white/10 bg-[#0E1525] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full rounded-lg border border-white/10 bg-[#0E1525] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full rounded-lg border border-white/10 bg-[#0E1525] py-2.5 pl-10 pr-11 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <span>
                {submitting
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
