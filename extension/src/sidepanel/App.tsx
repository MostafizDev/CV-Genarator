import { useCallback, useEffect, useState } from 'react';
import { Loader2, LogOut, WifiOff } from 'lucide-react';
import { sendToBackground, type SessionUser } from '../shared/messages';
import JobPanel from './JobPanel';
import LoginView from './LoginView';

type State =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: string }
  | { status: 'signedIn'; user: SessionUser }
  | { status: 'error'; message: string };

export default function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  const loadSession = useCallback(async () => {
    setState({ status: 'loading' });
    const result = await sendToBackground({ type: 'auth/getSession' });
    if (!result.ok) {
      setState({ status: 'error', message: result.error });
    } else if (result.data.user) {
      setState({ status: 'signedIn', user: result.data.user });
    } else {
      setState({ status: 'signedOut' });
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  // The service worker clears the session on a 401 (expired or revoked token); follow it.
  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && 'session' in changes && !changes.session.newValue) {
        setState((prev) =>
          prev.status === 'signedIn' ? { status: 'signedOut', notice: 'You have been signed out.' } : prev,
        );
      }
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  const signOut = async () => {
    await sendToBackground({ type: 'auth/logout' });
    setState({ status: 'signedOut' });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <span className="text-lg font-extrabold text-blue-950">Backedstory</span>
        {state.status === 'signedIn' && (
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-50 hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        )}
      </header>

      <main className="flex-1 p-4">
        {state.status === 'loading' && (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Checking your session…
          </div>
        )}

        {state.status === 'signedOut' && (
          <LoginView notice={state.notice} onSignedIn={(user) => setState({ status: 'signedIn', user })} />
        )}

        {state.status === 'error' && (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-2 text-sm text-red-600" role="alert">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>{state.message}</p>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={loadSession}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={signOut}
                className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-50"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        {state.status === 'signedIn' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Signed in as <span className="font-semibold text-slate-900">{state.user.email}</span>
            </p>
            <JobPanel />
          </div>
        )}
      </main>
    </div>
  );
}
