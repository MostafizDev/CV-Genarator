// The extension manifest, generated at build time (see vite.config.ts) so that the
// backend's host permission always matches the API URL the extension was built for.
//
// Permissions are deliberately minimal:
//   storage    -- the session (JWT) lives in chrome.storage.local
//   sidePanel  -- the UI
//   hosts      -- linkedin.com (to read the open job) and the Backedstory backend only

// Public key that pins the extension ID to aiapnoiponpdlhnoaafmeikllimjflde however the
// unpacked folder is named or where it lives. The web app needs a fixed ID to hand the
// signed-in account to the extension (see externally_connectable below), and the backend's
// EXTENSION_ORIGINS uses it. This is a PUBLIC key, not a secret; the matching private key
// was never kept and isn't needed (the Chrome Web Store assigns its own ID on publishing,
// which then goes in VITE_EXTENSION_ID / EXTENSION_ORIGINS instead).
export const EXTENSION_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA4CXSHV37xKPihNjJf1ZMxV3ZdGLw3vYM9ICxZUkS58sdIGeLbEkFJ3dESydK+JKZvoDY40wQYPxb+dMR9GWXFt8g3erAJjRojUmGiC2mqZbIEPaeDdky4zwTTFiJj10/qjCGB87A9FUlXOI7vIjmjhWEI3rOtQzvhYyO8aXI4Hd/+DCQU1PtGGztGqxgGdzNNio0WTbpvxgI5fStzNdF2dNfxUdA0PzxbylkVStKhuyr2RziwKSUkkyOa7sANkMnqKjzfUIhB9c/atsBxj3Nc2W6U7wtSFaOj5MyYs8hVR5k4HGEgUw3agZKj4KFSWBm/CghCITvNgl8fRCZdhK2rwIDAQAB';

/** Match patterns can't carry a port; a host pattern without one covers every port. */
function hostPattern(origin: string): string {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/*`;
}

export function buildManifest(apiOrigin: string, appOrigin: string) {
  return {
    manifest_version: 3,
    name: 'Backedstory',
    version: '0.1.0',
    description: 'Generate a tailored, evidence-grounded CV and cover letter for the LinkedIn job you have open.',
    key: EXTENSION_PUBLIC_KEY,
    permissions: ['storage', 'sidePanel'],
    host_permissions: [...new Set(['https://www.linkedin.com/*', hostPattern(apiOrigin), hostPattern(appOrigin)])],
    background: {
      service_worker: 'background.js',
      type: 'module',
    },
    // Injected on all of linkedin.com (not only /jobs/*) because LinkedIn navigates into
    // /jobs without a page load; outside /jobs the script stays idle. It reads a job only
    // when the side panel asks, after a user action.
    content_scripts: [
      {
        matches: ['https://www.linkedin.com/*'],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
    // Only the Backedstory web app may message the extension (to hand over the signed-in
    // account, or sign it out). Other sites and other extensions can't.
    externally_connectable: {
      matches: [hostPattern(appOrigin)],
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    action: {
      default_title: 'Open Backedstory',
    },
  };
}
