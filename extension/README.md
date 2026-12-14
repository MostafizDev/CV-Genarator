# Backedstory Chrome extension

Manifest V3 side panel for generating a tailored CV and cover letter from the LinkedIn job
you have open. React + Tailwind, built with Vite, styled with the web app's design tokens
(imported from `frontend/src/styles` and `frontend/src/theme.css`).

## Structure

| Path | Role |
| --- | --- |
| `manifest.config.ts` | Manifest, generated at build time into `dist/manifest.json` |
| `src/background/` | Service worker: the **only** code that calls the API or reads the session token |
| `src/sidepanel/` | Side panel UI; talks to the service worker via `chrome.runtime` messages |
| `src/content/` | Content script on linkedin.com: reads the open job when the panel asks; never calls the API |
| `src/content/selectors.ts` | **Every LinkedIn selector**, in one place — edit this when LinkedIn changes its markup |
| `src/shared/messages.ts` | Typed message contract between the panel and the service worker |
| `src/shared/job.ts` | Typed message contract between the panel and the content script |

## Reading a job

- The job is read only when you click **Read this job** in the panel, and only the job open
  in the current tab. Nothing is read in the background.
- The content script watches for job switches (LinkedIn changes jobs without reloading the
  page) and tells the panel only the new job ID, never the job's content. The panel then
  drops the old job, so it can't be used by mistake.
- If the selectors don't match, the title and company fall back to the tab title on
  `/jobs/view/` pages. For the description, select it on the page and click **Use selected text**.
  Every field stays editable.
- Jobs are identified by their canonical URL, `https://www.linkedin.com/jobs/view/<id>/`, with
  tracking parameters removed.
- The content script is injected on all of linkedin.com, because LinkedIn navigates into `/jobs`
  without a page load. It stays idle outside `/jobs`.

## Build

```bash
cd extension
npm install
npm run build          # -> extension/dist
npm run watch          # rebuild on change (then click reload on chrome://extensions)
```

The backend URL is fixed at build time. It defaults to `http://localhost:8000`; to point at
another backend, set `BACKEDSTORY_API_URL` (environment or `extension/.env`, see
`.env.example`). It must be `https://` unless it is localhost. It also sets the manifest's
host permission, so the extension can only reach linkedin.com and that one backend.

The panel's **Profile** menu opens the web app (My profile, Settings & API keys, Application
tracker) in a new tab. Its address defaults to `http://localhost:5173` for the local backend,
otherwise the API's origin; override it with `BACKEDSTORY_APP_URL`. It's the same account the
extension uses (see below).

## Load in Chrome

`chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/dist`.

## Backend configuration

The extension ID is pinned to `aiapnoiponpdlhnoaafmeikllimjflde` by the public key in
`manifest.config.ts`, wherever the unpacked folder lives. In production (`CORS_ORIGINS` set), add
`EXTENSION_ORIGINS=chrome-extension://aiapnoiponpdlhnoaafmeikllimjflde` to the backend. Locally,
the dev CORS defaults already allow it.

## Accounts: always the web app's account

The extension has no sign-in form. It uses whichever account is signed in to the Backedstory
web app in the same browser, so the two can't disagree:

- Opening the panel while not connected opens (or focuses) `<web app>/connect-extension`. Once
  you're signed in there, the page asks the backend for an extension token
  (`POST /api/auth/extension-token`) and hands it to the extension, then the tab closes itself.
- Every time the web app loads, it asks the extension which account it uses. If that's a
  different account, or none, the web app hands over its own (`frontend/src/extension/ExtensionSync.tsx`).
- Signing out on the website signs the extension out too.
- Messages come in through `externally_connectable`. Only the web app's host can message
  the extension, and the service worker also checks the exact origin, including the port.
  Other sites and other extensions can't reach it.
- The extension token is the backend's own 30-day JWT, so Google accounts work too. It's
  stored in `chrome.storage.local`, which only extension pages can read; content scripts
  can't. The extension clears it when the backend rejects it.
- A Chrome Web Store build gets a different ID: set `VITE_EXTENSION_ID` for the web app
  build, and update `EXTENSION_ORIGINS`.
