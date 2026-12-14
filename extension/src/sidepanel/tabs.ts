import { useEffect, useState } from 'react';
import type { ContentRequest, ContentResponseMap, ContentResult } from '../shared/job';

export interface ActiveTab {
  id: number;
  /** Only known for sites the extension has access to (linkedin.com); undefined otherwise. */
  url: string | undefined;
}

/** Tracks the active tab of the window this side panel belongs to. */
export function useActiveTab(): ActiveTab | null {
  const [tab, setTab] = useState<ActiveTab | null>(null);

  useEffect(() => {
    let windowId: number | undefined;
    let cancelled = false;

    const refresh = async () => {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!cancelled) setTab(active?.id !== undefined ? { id: active.id, url: active.url } : null);
    };

    const onActivated = (info: chrome.tabs.OnActivatedInfo) => {
      if (info.windowId === windowId) void refresh();
    };
    // Also fires for LinkedIn's in-page navigations (history.pushState changes the URL).
    const onUpdated = (_tabId: number, change: chrome.tabs.OnUpdatedInfo, updated: chrome.tabs.Tab) => {
      if (updated.active && updated.windowId === windowId && (change.url || change.status === 'complete')) {
        void refresh();
      }
    };

    chrome.windows.getCurrent().then((win) => {
      windowId = win.id;
      void refresh();
    });
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      cancelled = true;
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);

  return tab;
}

export type TabResult<T> = ContentResult<T> | { ok: false; error: string; notInjected: true };

/** Asks the content script in a tab; distinguishes "script not there" from other errors. */
export async function sendToTab<R extends ContentRequest>(
  tabId: number,
  request: R,
): Promise<TabResult<ContentResponseMap[R['type']]>> {
  try {
    const response = (await chrome.tabs.sendMessage(tabId, request)) as
      | ContentResult<ContentResponseMap[R['type']]>
      | undefined;
    return response ?? { ok: false, error: 'The LinkedIn tab did not respond.' };
  } catch {
    // "Receiving end does not exist": the tab was open before the extension was
    // installed or reloaded, so it has no content script yet.
    return {
      ok: false,
      notInjected: true,
      error: 'Reload the LinkedIn tab so Backedstory can read it.',
    };
  }
}
