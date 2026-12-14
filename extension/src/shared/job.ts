// Messages between the side panel and the content script on the LinkedIn tab.
// The content script never talks to the Backedstory API -- only the service worker does.

export type JobField = 'title' | 'company' | 'description';

export interface ExtractedJob {
  jobId: string | null;
  /** Canonical job URL (https://www.linkedin.com/jobs/view/<id>/), or the page URL if no id. */
  url: string;
  title: string;
  company: string;
  description: string;
  /** Fields that could not be read from the page. */
  missing: JobField[];
  /** True if the description was cut to MAX_DESCRIPTION_CHARS. */
  truncated: boolean;
}

export const MAX_DESCRIPTION_CHARS = 30000;

/** panel -> content script (chrome.tabs.sendMessage) */
export type ContentRequest =
  | { type: 'content/extractJob' }
  | { type: 'content/getSelection' }
  | { type: 'content/ping' };

export interface ContentResponseMap {
  'content/extractJob': ExtractedJob;
  'content/getSelection': { text: string };
  'content/ping': { jobId: string | null };
}

/** content script -> panel (chrome.runtime.sendMessage); carries no job content. */
export interface JobChangedMessage {
  type: 'content/jobChanged';
  jobId: string | null;
}

export type ContentResult<T> = { ok: true; data: T } | { ok: false; error: string };
