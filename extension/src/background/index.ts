// Service worker: the only part of the extension that calls the Backedstory API or holds
// the session token. The side panel (and the content script) talk to it through
// chrome.runtime messages defined in shared/messages.ts.
//
// Accounts: the extension has no sign-in form. It always uses the account signed in to the
// Backedstory web app, which hands it over through chrome.runtime.sendMessage (allowed only
// for the web app's origin by externally_connectable) -- see the onMessageExternal handler.
import type { ExtensionRequest, ExternalRequest, Result } from '../shared/messages';
import { API_ORIGIN, ApiError } from './api';
import { authedFetch, connectWithToken, getVerifiedUser, logout, restrictStorageToExtensionPages, storedUser } from './session';

const APP_ORIGIN = __APP_ORIGIN__;
const CONNECT_PATH = '/connect-extension';

// Clicking the toolbar icon opens the side panel.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('[backedstory] setPanelBehavior failed', err));

void restrictStorageToExtensionPages();

chrome.runtime.onInstalled.addListener(() => {
  console.info(`[backedstory] installed; API ${API_ORIGIN}, web app ${APP_ORIGIN}`);
});

/** True for messages from this extension's own pages (the side panel), not content scripts. */
function isFromExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''));
}

/**
 * Shows the web app's connect page: if it's already open, brings it to the front and reloads
 * it (so a page that got stuck runs the handoff again); otherwise opens it.
 */
async function openConnectTab(): Promise<void> {
  const url = new URL(APP_ORIGIN);
  // Query patterns can't carry a port, so match the host and then compare origins exactly.
  const candidates = await chrome.tabs.query({ url: `${url.protocol}//${url.hostname}/*` });
  const existing = candidates.find((t) => t.url?.startsWith(`${APP_ORIGIN}${CONNECT_PATH}`));
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.reload(existing.id);
    return;
  }
  await chrome.tabs.create({ url: `${APP_ORIGIN}${CONNECT_PATH}` });
}

async function handle(request: ExtensionRequest): Promise<unknown> {
  switch (request.type) {
    case 'auth/getSession':
      return { user: await getVerifiedUser(), apiOrigin: API_ORIGIN };
    case 'auth/openConnect':
      await openConnectTab();
      return null;
    case 'auth/logout':
      await logout();
      return null;
    case 'job/analyze':
      return keepAlive(authedFetch('/extension/analyze', { method: 'POST', body: request.job }));
    case 'job/generate':
      return keepAlive(
        authedFetch('/extension/generate', {
          method: 'POST',
          body: { ...request.job, gap_analysis: request.gapAnalysis },
        }),
      );
    case 'doc/exportPdf':
      return {
        base64: await keepAlive(
          authedFetch<string>('/export-pdf', {
            method: 'POST',
            body: { type: request.kind, content: request.content, template_id: null },
            responseType: 'base64',
          }),
        ),
      };
    case 'doc/save':
      await authedFetch(`/applications/${request.applicationId}`, {
        method: 'PUT',
        body: { generated_cv: request.cv, generated_cover_letter: request.coverLetter },
      });
      return null;
    case 'prefs/filenameFields': {
      const prefs = await authedFetch<{ pdf_filename_fields?: string[] }>('/preferences');
      return prefs.pdf_filename_fields ?? [];
    }
    default:
      throw new ApiError(400, 'bad_request', 'Unknown request.');
  }
}

/**
 * Chrome stops an idle service worker after ~30 seconds, and AI generation can take longer
 * than that. Calling an extension API resets the idle timer, so do that while waiting.
 */
async function keepAlive<T>(work: Promise<T>): Promise<T> {
  const timer = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  try {
    return await work;
  } finally {
    clearInterval(timer);
  }
}

function respond(promise: Promise<unknown>, sendResponse: (r: Result<unknown>) => void, label: string) {
  promise
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err: unknown) => {
      if (err instanceof ApiError) {
        sendResponse({ ok: false, code: err.code, error: err.message });
      } else {
        console.error('[backedstory] unexpected error handling', label, err);
        sendResponse({ ok: false, code: 'server', error: 'Something went wrong in the extension.' });
      }
    });
}

chrome.runtime.onMessage.addListener((request: ExtensionRequest, sender, sendResponse) => {
  // Job-change notices from the content script are for the side panel, not for us.
  if ((request as { type?: string })?.type?.startsWith('content/')) return false;

  if (!isFromExtensionPage(sender)) {
    sendResponse({ ok: false, code: 'bad_request', error: 'Not allowed.' } satisfies Result<never>);
    return false;
  }
  respond(handle(request), sendResponse, request.type);
  return true; // keep the channel open for the async response
});

// ---- the Backedstory web app ----------------------------------------------------------

async function handleExternal(request: ExternalRequest, sender: chrome.runtime.MessageSender): Promise<unknown> {
  switch (request?.type) {
    case 'backedstory/whoami':
      return await storedUser();
    case 'backedstory/connect': {
      const user = await connectWithToken(request.token);
      // The connect page was opened by the extension just for this; close it once done.
      const tabId = sender.tab?.id;
      if (request.closeTab && tabId !== undefined) {
        setTimeout(() => chrome.tabs.remove(tabId).catch(() => {}), 1500);
      }
      return { user };
    }
    case 'backedstory/disconnect':
      await logout();
      return null;
    default:
      throw new ApiError(400, 'bad_request', 'Unknown request.');
  }
}

chrome.runtime.onMessageExternal.addListener((request: ExternalRequest, sender, sendResponse) => {
  // externally_connectable already limits this to the web app; check the exact origin anyway
  // (the manifest pattern can't include a port).
  if (sender.origin !== APP_ORIGIN) {
    sendResponse({ ok: false, code: 'bad_request', error: 'Not allowed.' } satisfies Result<never>);
    return false;
  }
  respond(handleExternal(request, sender), sendResponse, `external ${request?.type}`);
  return true;
});
