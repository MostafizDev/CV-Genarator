import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, PlugZap, Puzzle, RefreshCw, Unplug } from 'lucide-react';
import { getCurrentUser, issueExtensionToken } from '../api/client';
import type { CurrentUser } from '../types';
import { connectExtension, disconnectExtension, extensionAccount, EXTENSION_ID, type ExtensionAccount } from '../extension/bridge';

// Where to get the extension until it's on the Chrome Web Store: the latest build from the
// "Chrome extension" GitHub Actions workflow (.github/workflows/extension.yml).
const EXTENSION_DOWNLOAD_URL = 'https://github.com/MostafizDev/CV-Genarator/actions/workflows/extension.yml';

type Status =
  | { kind: 'loading' }
  | { kind: 'notInstalled' }
  | { kind: 'installed'; account: ExtensionAccount };

const card = 'bg-white border border-slate-200 rounded-xl shadow-sm p-6';
const primaryButton =
  'inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60';
const secondaryButton =
  'inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold disabled:opacity-60';

/** Shows whether the Chrome extension is installed and which account it uses, and manages it. */
export const ExtensionPage: React.FC = () => {
  const [me, setMe] = useState<CurrentUser | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [busy, setBusy] = useState<'connect' | 'disconnect' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setStatus({ kind: 'loading' });
    setError(null);
    try {
      const [user, account] = await Promise.all([getCurrentUser(), extensionAccount()]);
      setMe(user);
      setStatus(account === undefined ? { kind: 'notInstalled' } : { kind: 'installed', account });
    } catch (err: any) {
      setError(err.message || 'Could not check the extension.');
      setStatus({ kind: 'notInstalled' });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connect = async () => {
    setBusy('connect');
    setError(null);
    try {
      const result = await connectExtension(await issueExtensionToken());
      if (!result?.ok) setError(result?.error || 'The extension did not respond.');
    } catch (err: any) {
      setError(err.message || 'Could not connect the extension.');
    }
    setBusy(null);
    await refresh();
  };

  const disconnect = async () => {
    setBusy('disconnect');
    setError(null);
    await disconnectExtension();
    setBusy(null);
    await refresh();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-blue-950 flex items-center gap-2">
          <Puzzle className="w-6 h-6 text-blue-600" />
          Chrome extension
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Generate a tailored CV and cover letter from the LinkedIn job you have open. The extension uses the account
          you're signed in with here.
        </p>
      </div>

      <section className={card}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-base font-bold text-slate-900">Status in this browser</h2>
          <button type="button" onClick={() => void refresh()} className={secondaryButton} disabled={status.kind === 'loading'}>
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>

        <div className="mt-4">
          {status.kind === 'loading' && (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Checking for the extension…
            </p>
          )}

          {status.kind === 'notInstalled' && (
            <div className="flex items-start gap-3">
              <PlugZap className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-sm text-slate-600">
                <p className="font-semibold text-slate-900">Not detected</p>
                <p>
                  The extension isn't installed or is turned off in this browser. Install it with the steps below, then
                  click Refresh.
                </p>
              </div>
            </div>
          )}

          {status.kind === 'installed' && me && status.account.userId === me.id && (
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0 mt-0.5" />
                <div className="text-sm text-slate-600">
                  <p className="font-semibold text-slate-900">Connected</p>
                  <p>
                    Signed in as <span className="font-semibold text-slate-900">{status.account.email || me.email}</span>,
                    the same account as this site.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Disconnecting signs the extension out until you next open this site. To stop using it, turn it off
                    in chrome://extensions.
                  </p>
                </div>
              </div>
              <button type="button" onClick={disconnect} disabled={busy !== null} className={secondaryButton}>
                {busy === 'disconnect' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unplug className="w-4 h-4" />}
                Disconnect
              </button>
            </div>
          )}

          {status.kind === 'installed' && me && status.account.userId !== me.id && (
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm text-slate-600">
                  <p className="font-semibold text-slate-900">
                    {status.account.userId ? 'Connected to a different account' : 'Installed, not connected'}
                  </p>
                  <p>
                    {status.account.userId
                      ? `The extension is signed in as ${status.account.email || 'another account'}.`
                      : 'The extension is installed but not signed in.'}{' '}
                    Connect it to <span className="font-semibold text-slate-900">{me.email}</span>.
                  </p>
                </div>
              </div>
              <button type="button" onClick={connect} disabled={busy !== null} className={primaryButton}>
                {busy === 'connect' && <Loader2 className="w-4 h-4 animate-spin" />}
                {status.account.userId ? 'Switch to this account' : 'Connect'}
              </button>
            </div>
          )}

          {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900">Install or update</h2>
        <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
          <li>
            Open the{' '}
            <a href={EXTENSION_DOWNLOAD_URL} target="_blank" rel="noreferrer" className="font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1">
              latest extension build <ExternalLink className="w-3 h-3" />
            </a>
            , pick the newest successful run, and download <span className="font-mono text-xs">backedstory-extension</span>{' '}
            under Artifacts. Unzip it.
          </li>
          <li>
            Go to <span className="font-mono text-xs">chrome://extensions</span> and turn on <strong>Developer mode</strong>.
          </li>
          <li>
            Click <strong>Load unpacked</strong> and choose the unzipped folder. To update, replace the folder's files and
            click the reload icon on the Backedstory card.
          </li>
          <li>Pin Backedstory from the puzzle-piece menu, then click its icon on a LinkedIn job.</li>
        </ol>
        <p className="mt-4 text-xs text-slate-500">
          Extension ID: <span className="font-mono">{EXTENSION_ID}</span>
        </p>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-slate-900">How it works</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-600 list-disc list-inside">
          <li>The extension always uses the account signed in here. Signing out of this site signs it out too.</li>
          <li>It reads a job only when you click "Read this job", and only the job open in that tab.</li>
          <li>Your profile, AI provider and API keys stay in Profile and Settings on this site.</li>
        </ul>
      </section>
    </div>
  );
};
