import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { sendToBackground, type SessionUser } from '../shared/messages';

interface Props {
  notice?: string;
  onSignedIn: (user: SessionUser) => void;
}

export default function LoginView({ notice, onSignedIn }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await sendToBackground({ type: 'auth/login', email, password });
    setSubmitting(false);
    if (result.ok) {
      setPassword('');
      onSignedIn(result.data.user);
    } else {
      setError(result.error);
    }
  };

  const inputClass =
    'mt-1 block w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 ' +
    'focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20';

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-slate-200 bg-white p-4" noValidate>
      <div>
        <h1 className="text-base font-bold text-blue-950">Sign in</h1>
        <p className="mt-1 text-sm text-slate-500">Use the email and password of your Backedstory account.</p>
      </div>

      {notice && !error && (
        <p className="rounded-md bg-amber-600/10 px-3 py-2 text-sm text-amber-700" role="status">
          {notice}
        </p>
      )}

      <label className="block text-sm font-medium text-slate-900">
        Email
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </label>

      <label className="block text-sm font-medium text-slate-900">
        Password
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClass}
        />
      </label>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {submitting ? 'Signing in…' : 'Sign in'}
      </button>

      <p className="text-xs text-slate-500">
        Accounts that only use Google sign-in can't sign in here yet.
      </p>
    </form>
  );
}
