// The message contract between the side panel (and, later, the content script) and the
// service worker. The service worker is the only part of the extension that talks to the
// Backedstory API or touches the session token; everything else asks it via these messages.

export interface SessionUser {
  id: string;
  email: string;
  display_name: string;
}

import type { FilenameField, GapAnalysis, GeneratedCV } from '../../../frontend/src/types';

/** The job as sent to the backend: what was read from LinkedIn, after the user's edits. */
export interface JobInput {
  title: string;
  company: string;
  description: string;
  url: string | null;
}

export interface AnalyzeResult {
  gap_analysis_enabled: boolean;
  gap_analysis: GapAnalysis | null;
}

export interface GenerateResult {
  cv: GeneratedCV;
  cover_letter: string;
  application_id: number | null;
  gap_analysis: GapAnalysis | null;
}

export type ExtensionRequest =
  | { type: 'auth/getSession' }
  | { type: 'auth/openConnect' }
  | { type: 'auth/logout' }
  | { type: 'job/analyze'; job: JobInput }
  | { type: 'job/generate'; job: JobInput; gapAnalysis: GapAnalysis | null }
  | { type: 'doc/exportPdf'; kind: 'cv' | 'cover_letter'; content: GeneratedCV | string }
  | { type: 'doc/save'; applicationId: number; cv: GeneratedCV; coverLetter: string }
  | { type: 'prefs/filenameFields' };

export interface ResponseMap {
  'auth/getSession': { user: SessionUser | null; apiOrigin: string };
  'auth/openConnect': null;
  'auth/logout': null;
  'job/analyze': AnalyzeResult;
  'job/generate': GenerateResult;
  // PDFs come back base64-encoded: extension messages can only carry JSON.
  'doc/exportPdf': { base64: string };
  'doc/save': null;
  'prefs/filenameFields': FilenameField[];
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
    // Every handler returns data (null at least). None means the background service worker is
    // an older version that doesn't know this request: the panel was updated without reloading
    // the extension.
    if (response.ok && response.data === undefined) {
      return {
        ok: false,
        code: 'server',
        error:
          'Backedstory was updated but not fully reloaded. Open chrome://extensions, click the reload icon on Backedstory, then reload the LinkedIn tab.',
      };
    }
    return response;
  } catch {
    return { ok: false, code: 'server', error: 'The extension service worker is unavailable. Try reloading it.' };
  }
}
