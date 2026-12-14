import type { ErrorCode } from '../shared/messages';

export const API_ORIGIN = __API_ORIGIN__;
const API_BASE = `${API_ORIGIN}/api`;

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string;
}

/** Calls the Backedstory API and returns the parsed JSON body, or throws an ApiError. */
export async function apiFetch<T>(path: string, { method = 'GET', body, token }: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // Auth is the bearer token only; never send or store cookies for the API.
      credentials: 'omit',
    });
  } catch {
    throw new ApiError(0, 'network', `Can't reach Backedstory at ${API_ORIGIN}. Check that the backend is running.`);
  }

  if (!response.ok) {
    const code: ErrorCode =
      response.status === 401 ? 'unauthenticated' : response.status < 500 ? 'bad_request' : 'server';
    throw new ApiError(response.status, code, await errorDetail(response));
  }

  if (response.status === 204) return null as T;
  return (await response.json()) as T;
}

async function errorDetail(response: Response): Promise<string> {
  const fallback = `Backedstory returned an error (HTTP ${response.status}).`;
  try {
    const body = await response.json();
    // FastAPI validation errors (422) come back as a list of {msg} objects.
    if (Array.isArray(body.detail)) {
      return body.detail.map((d: { msg?: string }) => (d.msg ?? '').replace(/^Value error, /, '')).join(' ') || fallback;
    }
    return typeof body.detail === 'string' ? body.detail : fallback;
  } catch {
    return fallback;
  }
}
