// LinkedIn job URL handling, shared by the content script and the side panel.
//
// A job can be open in three URL shapes:
//   /jobs/view/<id>/                      full job page
//   /jobs/search/?currentJobId=<id>       search results with the job in the side pane
//   /jobs/collections/...?currentJobId=<id>  recommended / saved collections
// Every shape is reduced to the job id, and the job is always referred to by its canonical
// URL (no tracking parameters), so the same job is recognised however it was opened.

const LINKEDIN_HOST = 'www.linkedin.com';
const VIEW_PATH = /^\/jobs\/view\/(\d+)/;
const JOB_ID = /^\d{4,20}$/;

/** True for any page on linkedin.com/jobs, whether or not a single job is open. */
export function isLinkedInJobsPage(rawUrl: string | undefined): boolean {
  const url = safeUrl(rawUrl);
  return !!url && url.hostname === LINKEDIN_HOST && url.pathname.startsWith('/jobs');
}

/** The LinkedIn job id open at this URL, or null if no single job is open. */
export function jobIdFromUrl(rawUrl: string | undefined): string | null {
  const url = safeUrl(rawUrl);
  if (!url || url.hostname !== LINKEDIN_HOST || !url.pathname.startsWith('/jobs')) return null;
  const fromPath = url.pathname.match(VIEW_PATH)?.[1];
  if (fromPath) return fromPath;
  const fromQuery = url.searchParams.get('currentJobId');
  return fromQuery && JOB_ID.test(fromQuery) ? fromQuery : null;
}

export function canonicalJobUrl(jobId: string): string {
  return `https://${LINKEDIN_HOST}/jobs/view/${jobId}/`;
}

function safeUrl(rawUrl: string | undefined): URL | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}
