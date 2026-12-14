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
  | { type: 'auth/login'; email: string; password: string }
  | { type: 'auth/logout' };

export interface ResponseMap {
  'auth/getSession': { user: SessionUser | null; apiOrigin: string };
  'auth/login': { user: SessionUser };
  'auth/logout': null;
}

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
