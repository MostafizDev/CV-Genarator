// Talks to the Backedstory Chrome extension (extension/ in this repo), which uses whatever
// account is signed in here. Chrome exposes chrome.runtime.sendMessage to this page only
// when an installed extension lists this site in its externally_connectable, so all of
// this is a no-op for visitors without the extension (or in other browsers).
//
// Message types mirror ExternalRequest in extension/src/shared/messages.ts.

// The unpacked extension's ID is pinned by the public key in extension/manifest.config.ts.
// A Chrome Web Store build gets a different ID: set VITE_EXTENSION_ID for that build.
export const EXTENSION_ID: string = import.meta.env.VITE_EXTENSION_ID || 'aiapnoiponpdlhnoaafmeikllimjflde';

type ExternalRequest =
  | { type: 'backedstory/whoami' }
  | { type: 'backedstory/connect'; token: string; closeTab?: boolean }
  | { type: 'backedstory/disconnect' };

type ExtensionResult<T> = { ok: true; data: T } | { ok: false; error: string };

interface ChromeRuntimeLike {
  sendMessage: (extensionId: string, message: unknown, callback: (response: unknown) => void) => void;
  lastError?: { message?: string };
}

function runtime(): ChromeRuntimeLike | null {
  const chromeGlobal = (globalThis as { chrome?: { runtime?: ChromeRuntimeLike } }).chrome;
  return typeof chromeGlobal?.runtime?.sendMessage === 'function' ? chromeGlobal.runtime : null;
}

/** Sends a message to the extension; resolves null if it isn't installed or doesn't answer. */
function send<T>(message: ExternalRequest, timeoutMs = 3000): Promise<ExtensionResult<T> | null> {
  const rt = runtime();
  if (!rt) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    try {
      rt.sendMessage(EXTENSION_ID, message, (response) => {
        clearTimeout(timer);
        // Reading lastError marks it handled ("Could not establish connection" when the
        // extension isn't installed or is disabled).
        resolve(rt.lastError ? null : ((response as ExtensionResult<T>) ?? null));
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

export interface ExtensionAccount {
  userId: string | null;
  email: string | null;
}

/** Who the extension is signed in as (nulls if no one); undefined if it isn't reachable. */
export async function extensionAccount(): Promise<ExtensionAccount | undefined> {
  const result = await send<ExtensionAccount>({ type: 'backedstory/whoami' });
  return result?.ok ? { userId: result.data.userId ?? null, email: result.data.email ?? null } : undefined;
}

/** The user id the extension is signed in as; undefined if the extension isn't reachable. */
export async function extensionUserId(): Promise<string | null | undefined> {
  return (await extensionAccount())?.userId;
}

/** Hands an extension token to the extension. Returns null if the extension isn't reachable. */
export function connectExtension(token: string, { closeTab = false } = {}) {
  return send<{ user: { id: string; email: string } }>({ type: 'backedstory/connect', token, closeTab }, 10000);
}

/** Signs the extension out (best effort; resolves even if it isn't installed). */
export async function disconnectExtension(): Promise<void> {
  await send({ type: 'backedstory/disconnect' });
}
