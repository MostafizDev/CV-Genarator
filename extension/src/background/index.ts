// Service worker: the only part of the extension that calls the Backedstory API or holds
// the session token. The side panel (and later the content script) talk to it through
// chrome.runtime messages defined in shared/messages.ts.
import type { ExtensionRequest, Result } from '../shared/messages';
import { API_ORIGIN, ApiError } from './api';
import { getVerifiedUser, login, logout, restrictStorageToExtensionPages } from './session';

// Clicking the toolbar icon opens the side panel.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error('[backedstory] setPanelBehavior failed', err));

void restrictStorageToExtensionPages();

chrome.runtime.onInstalled.addListener(() => {
  console.info(`[backedstory] installed; API origin ${API_ORIGIN}`);
});

/** True for messages from this extension's own pages (the side panel), not content scripts. */
function isFromExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL(''));
}

async function handle(request: ExtensionRequest): Promise<unknown> {
  switch (request.type) {
    case 'auth/getSession':
      return { user: await getVerifiedUser(), apiOrigin: API_ORIGIN };
    case 'auth/login':
      if (!request.email?.trim() || !request.password) {
        throw new ApiError(400, 'bad_request', 'Enter your email and password.');
      }
      return { user: await login(request.email, request.password) };
    case 'auth/logout':
      await logout();
      return null;
  }
}

chrome.runtime.onMessage.addListener((request: ExtensionRequest, sender, sendResponse) => {
  // Job-change notices from the content script are for the side panel, not for us.
  if ((request as { type?: string })?.type?.startsWith('content/')) return false;

  if (!isFromExtensionPage(sender)) {
    sendResponse({ ok: false, code: 'bad_request', error: 'Not allowed.' } satisfies Result<never>);
    return false;
  }

  handle(request)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((err: unknown) => {
      if (err instanceof ApiError) {
        sendResponse({ ok: false, code: err.code, error: err.message } satisfies Result<never>);
      } else {
        console.error('[backedstory] unexpected error handling', request.type, err);
        sendResponse({ ok: false, code: 'server', error: 'Something went wrong in the extension.' } satisfies Result<never>);
      }
    });
  return true; // keep the channel open for the async response
});
