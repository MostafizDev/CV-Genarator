import { useCallback, useEffect, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { sendToBackground, type SessionUser } from '../shared/messages';
import ConnectView from './ConnectView';
import JobPanel from './JobPanel';
import ProfileMenu from './ProfileMenu';

type State =
  | { status: 'loading' }
  | { status: 'signedOut'; autoOpen: boolean; notice?: string }
  | { status: 'signedIn'; user: SessionUser }
  | { status: 'error'; message: string };

interface StoredSession {
  user?: SessionUser;
}

export default function App() {
  const [state, setState] = useState<State>({ status: 'loading' });

  const loadSession = useCallback(async (autoOpen = true) => {
    setState({ status: 'loading' });
    const result = await sendToBackground({ type: 'auth/getSession' });
    if (!result.ok) {
      setState({ status: 'error', message: result.error });
    } else if (result.data.user) {
      setState({ status: 'signedIn', user: result.data.user });
    } else {
      setState({ status: 'signedOut', autoOpen });
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  // The session changes from outside the panel: the web app connects an account (or a
  // different one), signs the extension out, or the service worker drops an expired token.
  useEffect(() => {
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !('session' in changes)) return;
      const next = changes.session.newValue as StoredSession | undefined;
      if (next?.user) {
        setState({ status: 'signedIn', user: next.user });
      } else {
        setState((prev) =>
          prev.status === 'signedIn'
            ? { status: 'signedOut', autoOpen: false, notice: 'The extension was signed out.' }
            : prev,
        );
      }
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, []);

  const disconnect = async () => {
    await sendToBackground({ type: 'auth/logout' });
    setState({ status: 'signedOut', autoOpen: false });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <span className="text-lg font-extrabold text-blue-950">Backedstory</span>
        {state.status === 'signedIn' && <ProfileMenu user={state.user} onSignOut={disconnect} />}
      </header>

      <main className="flex-1 p-4">
        {state.status === 'loading' && (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Checking your session…
          </div>
        )}

        {state.status === 'signedOut' && <ConnectView autoOpen={state.autoOpen} notice={state.notice} />}

        {state.status === 'error' && (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-2 text-sm text-red-600" role="alert">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>{state.message}</p>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => loadSession()}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={disconnect}
                className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-50"
              >
                Disconnect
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
