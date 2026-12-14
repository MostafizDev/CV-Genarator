import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { getCurrentUser, issueExtensionToken } from '../api/client';
import { connectExtension, extensionUserId } from './bridge';

const CONNECT_PATH = '/connect-extension';

/**
 * Keeps the Chrome extension on the same account as this site. Rendered once inside the
 * signed-in app: if the extension is installed and signed in as someone else (or no one),
 * it is handed the current account. Does nothing without the extension.
 */
export function ExtensionSync() {
  const { pathname } = useLocation();
  const onConnectPage = pathname === CONNECT_PATH;

  useEffect(() => {
    if (onConnectPage) return; // that page connects explicitly and reports the result
    let cancelled = false;
    (async () => {
      const extensionUser = await extensionUserId();
      if (extensionUser === undefined || cancelled) return; // extension not installed
      const me = await getCurrentUser();
      if (cancelled || extensionUser === me.id) return;
      await connectExtension(await issueExtensionToken());
    })().catch(() => {
      // Best effort: the extension can always be connected from its own panel.
    });
    return () => {
      cancelled = true;
    };
  }, [onConnectPage]);

  return null;
}
