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
otherwise the API's origin; override it with `BACKEDSTORY_APP_URL`. The web app has its own
sign-in, using the same account.

## Load in Chrome

`chrome://extensions` → enable **Developer mode** → **Load unpacked** → select `extension/dist`.

## Backend configuration

In production (`CORS_ORIGINS` set), add the extension's origin to the backend's
`EXTENSION_ORIGINS` env var, e.g. `EXTENSION_ORIGINS=chrome-extension://<32-letter id>`.
The ID is shown on `chrome://extensions`. Locally, the dev CORS defaults already allow it.

## Sign-in

Email/password accounts only (the same `/api/auth/login` the web app uses). The JWT is
stored in `chrome.storage.local`, restricted to extension pages, and is cleared
automatically when the backend rejects it (expired after 30 days, or revoked).
