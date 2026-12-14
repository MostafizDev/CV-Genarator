import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, PlugZap, XCircle } from 'lucide-react';
import { issueExtensionToken } from '../api/client';
import { connectExtension, extensionUserId } from '../extension/bridge';

type State =
  | { status: 'connecting' }
  | { status: 'connected'; email: string }
  | { status: 'noExtension' }
  | { status: 'error'; message: string };

/**
 * Opened by the Chrome extension's side panel when it isn't connected. Reaching this page
 * means the visitor is signed in (LoginGate shows the sign-in form first otherwise), so it
 * hands that account to the extension, which then closes this tab.
 */
export const ConnectExtensionPage: React.FC = () => {
  const [state, setState] = useState<State>({ status: 'connecting' });
  const startedRef = useRef(false);

  const connect = useCallback(async () => {
    setState({ status: 'connecting' });
    try {
      if ((await extensionUserId()) === undefined) {
        setState({ status: 'noExtension' });
        return;
      }
      const result = await connectExtension(await issueExtensionToken(), { closeTab: true });
      if (result?.ok) setState({ status: 'connected', email: result.data.user.email });
      else setState({ status: 'error', message: result?.error || 'The extension did not respond.' });
    } catch (err: any) {
      setState({ status: 'error', message: err.message || 'Could not connect the extension.' });
    }
  }, []);

  useEffect(() => {
    if (startedRef.current) return; // StrictMode runs effects twice in development
    startedRef.current = true;
    void connect();
  }, [connect]);

  return (
    <div className="max-w-lg mx-auto px-4 py-16">
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 text-center space-y-4">
        {state.status === 'connecting' && (
          <>
            <Loader2 className="w-10 h-10 mx-auto text-blue-600 animate-spin" />
            <h1 className="text-xl font-bold text-blue-950">Connecting the Backedstory extension…</h1>
          </>
        )}

        {state.status === 'connected' && (
          <>
            <CheckCircle2 className="w-10 h-10 mx-auto text-green-600" />
            <h1 className="text-xl font-bold text-blue-950">Extension connected</h1>
            <p className="text-sm text-slate-600">
              The extension is now signed in as <span className="font-semibold text-slate-900">{state.email}</span>.
              This tab will close by itself; go back to LinkedIn to continue.
            </p>
          </>
        )}

        {state.status === 'noExtension' && (
          <>
            <PlugZap className="w-10 h-10 mx-auto text-amber-600" />
            <h1 className="text-xl font-bold text-blue-950">Extension not found</h1>
            <p className="text-sm text-slate-600">
              Install or enable the Backedstory extension in this browser (chrome://extensions), then reload this page.
            </p>
            <button
              type="button"
              onClick={() => void connect()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              Try again
            </button>
          </>
        )}

        {state.status === 'error' && (
          <>
            <XCircle className="w-10 h-10 mx-auto text-red-600" />
            <h1 className="text-xl font-bold text-blue-950">Couldn't connect the extension</h1>
            <p className="text-sm text-slate-600">{state.message}</p>
            <button
              type="button"
              onClick={() => void connect()}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
};
