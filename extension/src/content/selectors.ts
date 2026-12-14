// Every LinkedIn DOM selector the extension uses, in one place.
//
// How a job is read (src/content/index.ts), from the page you have open, in order:
//   1. JOB_SELECTORS below (class names of LinkedIn's older layouts).
//   2. Layout-independent rules, for layouts whose class names are generated (e.g. the
//      /jobs/search-results/ layout): the description is the text under the "About the job"
//      heading; the details area is the nearest section around it that links to a company
//      page; the company is that link's text; the title is the link to the job's own
//      /jobs/view/<id>/ page, or the first heading in the details area.
//   3. The user's own text selection ("Use selected text" in the panel).
// (Fetching LinkedIn's public job page instead was tried and dropped: LinkedIn blocks
// scripted requests for it with HTTP 999 / 429.)

// Links to a company's LinkedIn page; the first one in the job details area is the employer.
export const COMPANY_LINK = 'a[href*="/company/"]';

// The "About the company" card's link also contains the follower count
// ("EXFO166,853 followers"); this strips it so only the name is kept.
export const COMPANY_FOLLOWERS_SUFFIX = /\s*[\d.,]+\s*[KkMm]?\s*followers?\s*$/i;

// Headings that introduce the description on the signed-in page, whatever its class names.
// The text under the first one found is used when no description selector matches.
export const ABOUT_THE_JOB_HEADINGS = ['About the job', 'About this job', 'Job description'];

// ---- the signed-in page ----------------------------------------------------------
//
// LinkedIn changes its markup often. When extraction stops working:
//   1. open a job, right-click the title / company / description -> Inspect,
//   2. add a selector that matches it to the TOP of the relevant list below,
//   3. rebuild (npm run build) and reload the extension.
// Each list is tried in order; the first selector that matches an element with text wins.
// Keep old selectors below new ones -- LinkedIn often serves several layouts at once
// (signed in vs. signed out, A/B tests, the search split view vs. the full job page).

export const JOB_SELECTORS = {
  title: [
    '.job-details-jobs-unified-top-card__job-title h1',
    '.job-details-jobs-unified-top-card__job-title',
    '.jobs-unified-top-card__job-title',
    '.jobs-details-top-card__job-title',
    '.top-card-layout__title', // signed-out job page
    '.jobs-details h1',
  ],
  company: [
    '.job-details-jobs-unified-top-card__company-name a',
    '.job-details-jobs-unified-top-card__company-name',
    '.jobs-unified-top-card__company-name a',
    '.jobs-unified-top-card__company-name',
    '.jobs-details-top-card__company-url',
    '.topcard__org-name-link', // signed-out job page
  ],
  description: [
    '#job-details',
    '.jobs-description__content .jobs-box__html-content',
    '.jobs-description-content__text',
    '.jobs-box__html-content',
    '.show-more-less-html__markup', // signed-out job page
    '.description__text',
  ],
} as const;

// Fallback for title and company: on the full job page (/jobs/view/<id>/) the tab title is
// "<Job title> | <Company> | LinkedIn", optionally prefixed with a notification count
// like "(3) ". Not used on search pages, whose tab title describes the search instead.
export const DOCUMENT_TITLE_FALLBACK = {
  onlyOnPathPrefix: '/jobs/view/',
  pattern: /^(?:\(\d+\)\s*)?(.+?)\s+\|\s+(.+?)\s+\|\s+LinkedIn$/,
} as const;

// Heading lines LinkedIn puts at the top of the description; dropped from the text.
export const DESCRIPTION_HEADINGS_TO_STRIP = ['About the job', 'Job description', 'Description'];

// How long to wait for a job's details to render after it is opened (ms).
export const RENDER_TIMEOUT_MS = 4000;
