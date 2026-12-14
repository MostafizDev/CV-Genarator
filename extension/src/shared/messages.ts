// The message contract between the side panel (and, later, the content script) and the
// service worker. The service worker is the only part of the extension that talks to the
// Backedstory API or touches the session token; everything else asks it via these messages.

export interface SessionUser {
  id: string;
  email: string;
  display_name: string;
}

export type ExtensionRequest =
  | { type: 'auth/getSession' }
  | { type: 'auth/openConnect' }
  | { type: 'auth/logout' };

export interface ResponseMap {
  'auth/getSession': { user: SessionUser | null; apiOrigin: string };
  'auth/openConnect': null;
  'auth/logout': null;
}

// Messages the Backedstory web app sends the extension (chrome.runtime.sendMessage with the
// extension's ID; allowed by externally_connectable). The extension never signs in by
// itself: it always uses the account signed in to the web app. The web app keeps its own
// copy of these types in frontend/src/extension/bridge.ts.
export type ExternalRequest =
  | { type: 'backedstory/whoami' }
  | { type: 'backedstory/connect'; token: string; closeTab?: boolean }
  | { type: 'backedstory/disconnect' };

export type ErrorCode = 'unauthenticated' | 'network' | 'server' | 'bad_request';

export type Result<T> = { ok: true; data: T } | { ok: false; error: string; code: ErrorCode };

export type ResponseFor<R extends ExtensionRequest> = Result<ResponseMap[R['type']]>;

/** Sends a request to the service worker and returns its typed result (never throws). */
export async function sendToBackground<R extends ExtensionRequest>(request: R): Promise<ResponseFor<R>> {
  try {
    const response = (await chrome.runtime.sendMessage(request)) as ResponseFor<R> | undefined;
    if (!response) {
      return { ok: false, code: 'server', error: 'The extension did not respond. Try reloading it.' };
    }
    return response;
  } catch {
    return { ok: false, code: 'server', error: 'The extension service worker is unavailable. Try reloading it.' };
  }
}
