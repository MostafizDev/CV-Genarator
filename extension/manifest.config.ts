// The extension manifest, generated at build time (see vite.config.ts) so that the
// backend's host permission always matches the API URL the extension was built for.
//
// Permissions are deliberately minimal:
//   storage    -- the signed-in session (JWT) lives in chrome.storage.local
//   sidePanel  -- the UI
//   hosts      -- linkedin.com (to read the open job) and the Backedstory backend only
export function buildManifest(apiOrigin: string) {
  const api = new URL(apiOrigin);
  // Match patterns can't carry a port; a host pattern without one covers every port.
  const apiHostPattern = `${api.protocol}//${api.hostname}/*`;

  return {
    manifest_version: 3,
    name: 'Backedstory',
    version: '0.1.0',
    description: 'Generate a tailored, evidence-grounded CV and cover letter for the LinkedIn job you have open.',
    permissions: ['storage', 'sidePanel'],
    host_permissions: ['https://www.linkedin.com/*', apiHostPattern],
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
    side_panel: {
      default_path: 'sidepanel.html',
    },
    action: {
      default_title: 'Open Backedstory',
    },
  };
}
