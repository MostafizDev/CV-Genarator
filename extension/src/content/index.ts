// Content script for linkedin.com.
//
// It reads a job ONLY when the side panel asks (after the user clicks), and only the job
// open in this tab. On its own it does one thing: notice when the open job changes (LinkedIn
// is a single-page app, so this happens without a page load) and tell the panel the new job
// id -- never the job's content. It never calls the Backedstory API.
//
// It is injected on all of linkedin.com, not just /jobs, because LinkedIn navigates into
// /jobs without a page load, which would otherwise leave the script missing. Outside /jobs
// it stays idle.
import type { ContentRequest, ContentResult, ExtractedJob, JobChangedMessage, JobField } from '../shared/job';
import { MAX_DESCRIPTION_CHARS } from '../shared/job';
import { canonicalJobUrl, jobIdFromUrl } from '../shared/linkedin';
import {
  DESCRIPTION_HEADINGS_TO_STRIP,
  DOCUMENT_TITLE_FALLBACK,
  JOB_SELECTORS,
  RENDER_TIMEOUT_MS,
} from './selectors';

// ---- reading the page --------------------------------------------------------------

function firstText(selectors: readonly string[], { multiline = false } = {}): string {
  for (const selector of selectors) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const text = cleanText(multiline ? el.innerText : el.textContent ?? '', multiline);
      if (text) return text;
    }
  }
  return '';
}

function cleanText(raw: string, multiline: boolean): string {
  const text = raw.replace(/ /g, ' ');
  if (!multiline) return text.replace(/\s+/g, ' ').trim();
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripLeadingHeading(description: string): string {
  const [first, ...rest] = description.split('\n');
  return DESCRIPTION_HEADINGS_TO_STRIP.some((h) => first.trim().toLowerCase() === h.toLowerCase())
    ? rest.join('\n').trim()
    : description;
}

function titleAndCompanyFromDocumentTitle(): { title: string; company: string } {
  if (!location.pathname.startsWith(DOCUMENT_TITLE_FALLBACK.onlyOnPathPrefix)) return { title: '', company: '' };
  const match = document.title.trim().match(DOCUMENT_TITLE_FALLBACK.pattern);
  return match ? { title: match[1].trim(), company: match[2].trim() } : { title: '', company: '' };
}

function readJob(): ExtractedJob {
  const jobId = jobIdFromUrl(location.href);
  const fallback = titleAndCompanyFromDocumentTitle();
  const title = firstText(JOB_SELECTORS.title) || fallback.title;
  const company = firstText(JOB_SELECTORS.company) || fallback.company;
  let description = stripLeadingHeading(firstText(JOB_SELECTORS.description, { multiline: true }));
  const truncated = description.length > MAX_DESCRIPTION_CHARS;
  if (truncated) description = description.slice(0, MAX_DESCRIPTION_CHARS);

  const missing: JobField[] = [];
  if (!title) missing.push('title');
  if (!company) missing.push('company');
  if (!description) missing.push('description');

  return {
    jobId,
    url: jobId ? canonicalJobUrl(jobId) : location.origin + location.pathname,
    title,
    company,
    description,
    missing,
    truncated,
  };
}

/** Resolves once the job's title and description have rendered, or after the timeout. */
function waitForJobToRender(isReady: () => boolean, timeoutMs = RENDER_TIMEOUT_MS): Promise<void> {
  if (isReady()) return Promise.resolve();
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (isReady()) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
    function finish() {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    }
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}

const hasTitleAndDescription = () =>
  !!firstText(JOB_SELECTORS.title) && !!firstText(JOB_SELECTORS.description, { multiline: true });

// ---- requests from the side panel ---------------------------------------------------

chrome.runtime.onMessage.addListener((request: ContentRequest, sender, sendResponse) => {
  // Only this extension's own pages (the side panel) may ask; content scripts can't be
  // messaged by web pages, but check anyway.
  if (sender.id !== chrome.runtime.id || sender.tab) return false;

  const reply = (result: ContentResult<unknown>) => sendResponse(result);
  switch (request?.type) {
    case 'content/ping':
      reply({ ok: true, data: { jobId: jobIdFromUrl(location.href) } });
      return false;
    case 'content/getSelection':
      reply({ ok: true, data: { text: cleanText(window.getSelection()?.toString() ?? '', true) } });
      return false;
    case 'content/extractJob':
      // If the URL just switched to another job, the old job may still be on screen:
      // wait for the switch to finish rendering first, so we never read the previous job.
      checkForJobChange()
        .then(() => waitForJobToRender(hasTitleAndDescription))
        .then(
          () => reply({ ok: true, data: readJob() }),
          () => reply({ ok: false, error: 'Could not read this job.' }),
        );
      return true; // async response
    default:
      return false;
  }
});

// ---- noticing job changes without a page load ----------------------------------------
// LinkedIn swaps jobs with history.pushState, which content scripts can't hook. Watch the
// URL instead: re-check it whenever the DOM changes (debounced) and on a slow timer as a
// backstop. When the job id changes, wait for the new job's details to render, then tell
// the panel the new id. Nothing about the job's content is sent.

let lastHref = location.href;
let lastJobId = jobIdFromUrl(location.href);
let checkScheduled = false;
// Settles once the most recent job switch has finished rendering.
let switchSettled: Promise<void> = Promise.resolve();

function notifyJobChanged(jobId: string | null) {
  const message: JobChangedMessage = { type: 'content/jobChanged', jobId };
  // Rejects when no side panel is open to receive it -- that's fine.
  chrome.runtime.sendMessage(message).catch(() => {});
}

function checkForJobChange(): Promise<void> {
  checkScheduled = false;
  if (location.href === lastHref) return switchSettled;
  lastHref = location.href;

  const jobId = jobIdFromUrl(location.href);
  if (jobId === lastJobId) return switchSettled;
  const previousTitle = firstText(JOB_SELECTORS.title);
  lastJobId = jobId;

  switchSettled = (async () => {
    if (jobId) {
      // The URL changes before the details pane re-renders; wait for the new title.
      await waitForJobToRender(() => {
        const title = firstText(JOB_SELECTORS.title);
        return !!title && title !== previousTitle && hasTitleAndDescription();
      });
    }
    if (jobId === lastJobId) notifyJobChanged(jobId);
  })();
  return switchSettled;
}

function scheduleCheck() {
  if (checkScheduled) return;
  checkScheduled = true;
  setTimeout(checkForJobChange, 250);
}

new MutationObserver(scheduleCheck).observe(document.documentElement, { childList: true, subtree: true });
setInterval(scheduleCheck, 1000);
window.addEventListener('popstate', scheduleCheck);
