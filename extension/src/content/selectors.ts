// Every LinkedIn DOM selector the extension uses, in one place.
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
