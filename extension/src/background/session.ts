import type { SessionUser } from '../shared/messages';
import { ApiError, apiFetch, type ApiOptions } from './api';

// The signed-in session: the backend-issued JWT plus a display copy of the user.
// It lives in chrome.storage.local so it survives browser restarts (the JWT itself
// expires after 30 days, after which /api/auth/me returns 401 and we sign out).
const SESSION_KEY = 'session';

interface StoredSession {
  token: string;
  user: SessionUser;
}

// Keep the session out of reach of content scripts (they run on linkedin.com). Only the
// service worker and the side panel -- trusted extension pages -- can read it.
export async function restrictStorageToExtensionPages(): Promise<void> {
  try {
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  } catch (err) {
    console.warn('[backedstory] could not restrict storage access level', err);
  }
}

async function readSession(): Promise<StoredSession | null> {
  const stored = await chrome.storage.local.get(SESSION_KEY);
  const session = stored[SESSION_KEY] as StoredSession | undefined;
  return session?.token ? session : null;
}

function toSessionUser(user: SessionUser): SessionUser {
  // Store only what the UI needs.
  return { id: user.id, email: user.email, display_name: user.display_name };
}

/** Who the stored session belongs to (not re-verified); nulls when signed out. */
export async function storedUser(): Promise<{ userId: string | null; email: string | null }> {
  const user = (await readSession())?.user;
  return { userId: user?.id ?? null, email: user?.email ?? null };
}

/**
 * Adopts the account the web app handed over: confirms the token with the backend first
 * (so a bad or foreign token is never stored), then replaces whatever session was stored.
 */
export async function connectWithToken(token: string): Promise<SessionUser> {
  if (typeof token !== 'string' || !token) {
    throw new ApiError(400, 'bad_request', 'No account was provided.');
  }
  const user = toSessionUser(await apiFetch<SessionUser>('/auth/me', { token }));
  await chrome.storage.local.set({ [SESSION_KEY]: { token, user } satisfies StoredSession });
  return user;
}

export async function logout(): Promise<void> {
  await chrome.storage.local.remove(SESSION_KEY);
}

/** Returns the signed-in user after confirming the token with the backend, or null. */
export async function getVerifiedUser(): Promise<SessionUser | null> {
  const session = await readSession();
  if (!session) return null;
  try {
    const user = toSessionUser(await apiFetch<SessionUser>('/auth/me', { token: session.token }));
    await chrome.storage.local.set({ [SESSION_KEY]: { token: session.token, user } satisfies StoredSession });
    return user;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'unauthenticated') {
      await logout();
      return null;
    }
    throw err;
  }
}

/**
 * Calls an authenticated API endpoint with the stored token. A 401 clears the session
 * (the side panel watches storage and returns to the sign-in screen).
 */
export async function authedFetch<T>(path: string, options: Omit<ApiOptions, 'token'> = {}): Promise<T> {
  const session = await readSession();
  if (!session) throw new ApiError(401, 'unauthenticated', 'Please sign in to Backedstory.');
  try {
    return await apiFetch<T>(path, { ...options, token: session.token });
  } catch (err) {
    if (err instanceof ApiError && err.code === 'unauthenticated') {
      await logout();
      throw new ApiError(401, 'unauthenticated', 'Your session has expired. Please sign in again.');
    }
    throw err;
  }
}
