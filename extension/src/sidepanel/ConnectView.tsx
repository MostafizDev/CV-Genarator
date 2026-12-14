import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import { sendToBackground } from '../shared/messages';

interface Props {
  /** Open the Backedstory tab right away (not after the user just disconnected). */
  autoOpen: boolean;
  notice?: string;
}

// The extension has no sign-in form of its own: it uses whichever account is signed in to
// the Backedstory web app. This opens the web app's connect page; once the user is signed in
// there, the web app hands the account to the extension and the panel updates by itself
// (App.tsx watches the stored session).
export default function ConnectView({ autoOpen, notice }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const autoOpenedRef = useRef(false);

  const openBackedstory = async () => {
    setError(null);
    const result = await sendToBackground({ type: 'auth/openConnect' });
    if (result.ok) setOpened(true);
    else setError(result.error);
  };

  useEffect(() => {
    if (autoOpen && !autoOpenedRef.current) {
      autoOpenedRef.current = true; // StrictMode runs effects twice in development
      void openBackedstory();
    }
  }, [autoOpen]);

  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
      <div>
        <h1 className="text-base font-bold text-blue-950">Connect your Backedstory account</h1>
        <p className="mt-1 text-sm text-slate-500">
          The extension uses the account you're signed in with on the Backedstory website, so the two always match.
        </p>
      </div>

      {notice && (
        <p className="rounded-md bg-amber-600/10 px-3 py-2 text-sm text-amber-700" role="status">
          {notice}
        </p>
      )}

      {opened && (
        <div className="space-y-1 rounded-md bg-blue-600/10 px-3 py-2 text-sm text-blue-800" role="status">
          <p className="flex items-start gap-2">
            <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
            Waiting for you to sign in on the Backedstory tab. This panel updates by itself.
          </p>
          <p className="text-xs">
            Already signed in but still waiting? The Backedstory tab says what went wrong. The button below reloads it
            and tries again.
          </p>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={openBackedstory}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
      >
        {opened ? <RefreshCw className="h-4 w-4" aria-hidden /> : <ExternalLink className="h-4 w-4" aria-hidden />}
        {opened ? 'Show and retry the Backedstory tab' : 'Sign in on Backedstory'}
      </button>
    </div>
  );
}
