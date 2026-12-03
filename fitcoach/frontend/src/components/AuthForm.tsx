'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { applyTheme, getThemeMode } from '@/lib/theme';
import { Button, Field, inputClass, Notice } from './ui';

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const { signIn } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const localTheme = getThemeMode();
      const res = await api<{ token: string }>(isLogin ? '/auth/login' : '/auth/register', {
        body: isLogin ? { email, password } : { name, email, password },
      });
      const me = await signIn(res.token);
      // Login: DB theme wins (applied in AuthProvider). Register: keep local and seed DB.
      if (!isLogin) {
        try {
          await api('/me/theme', { method: 'PUT', body: { theme: localTheme } });
          applyTheme(localTheme);
        } catch {}
      }
      router.replace(me?.profile ? '/dashboard' : '/onboarding');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="animate-rise">
      <h1 className="text-3xl font-semibold sm:text-4xl">{isLogin ? 'Welcome back' : 'Create your account'}</h1>
      <p className="mt-2 text-muted">
        {isLogin ? 'Sign in to pick up where you left off.' : 'It takes about two minutes to set up your plan.'}
      </p>

      <form onSubmit={submit} className="mt-8 space-y-5">
        {!isLogin && (
          <Field label="Your name" htmlFor="name">
            <input id="name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={60} />
          </Field>
        )}
        <Field label="Email" htmlFor="email">
          <input id="email" type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint={isLogin ? undefined : 'At least 8 characters'}>
          <input
            id="password"
            type="password"
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            required
            minLength={isLogin ? undefined : 8}
          />
        </Field>

        {error && <Notice>{error}</Notice>}

        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {isLogin ? 'Sign in' : 'Create account'}
        </Button>
      </form>

      <p className="mt-6 text-center text-muted">
        {isLogin ? 'New here? ' : 'Already have an account? '}
        <Link href={isLogin ? '/register' : '/login'} className="font-semibold text-primary hover:underline">
          {isLogin ? 'Create an account' : 'Sign in'}
        </Link>
      </p>
    </div>
  );
}
