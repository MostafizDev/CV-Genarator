import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ExternalLink, FileText, Loader2, RefreshCw, TextSelect } from 'lucide-react';
import type { ExtractedJob, JobChangedMessage, JobField } from '../shared/job';
import { canonicalJobUrl, isLinkedInJobsPage, jobIdFromUrl } from '../shared/linkedin';
import MatchPanel from './MatchPanel';
import { sendToTab, useActiveTab } from './tabs';

// Below this, a "description" is almost certainly not the full job description.
const SHORT_DESCRIPTION_CHARS = 200;

const FIELD_LABELS: Record<JobField, string> = { title: 'job title', company: 'company', description: 'description' };

const inputClass =
  'mt-1 block w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 ' +
  'focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20';
const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60';
const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 hover:bg-slate-50 disabled:opacity-60';

export default function JobPanel() {
  const tab = useActiveTab();
  const [pageJobId, setPageJobId] = useState<string | null>(null);
  const [job, setJob] = useState<ExtractedJob | null>(null);
  const [busy, setBusy] = useState<'read' | 'selection' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Bumped on every read, so the match panel starts fresh (and re-checks) for each read.
  const [readCount, setReadCount] = useState(0);
  const [lastSource, setLastSource] = useState<'read' | 'selection'>('read');

  const onJobsPage = isLinkedInJobsPage(tab?.url);

  // The job open in the tab: from the tab URL, and from the content script, which reports
  // job switches once the new job has rendered.
  useEffect(() => {
    setPageJobId(jobIdFromUrl(tab?.url));
  }, [tab?.id, tab?.url]);

  useEffect(() => {
    const onMessage = (message: JobChangedMessage, sender: chrome.runtime.MessageSender) => {
      if (message?.type === 'content/jobChanged' && sender.id === chrome.runtime.id && sender.tab?.id === tab?.id) {
        setPageJobId(message.jobId);
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [tab?.id]);

  // A different job (or tab) than the one read: drop the old one so it can't be used by mistake.
  const readJobId = job?.jobId;
  useEffect(() => {
    if (job && readJobId !== pageJobId) {
      setJob(null);
      setNotice(pageJobId ? 'You opened a different job.' : null);
    }
    setError(null);
    // Only re-check when the open job or tab changes, not on every edit of the fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageJobId, tab?.id]);

  const readJob = async () => {
    if (!tab) return;
    setBusy('read');
    setError(null);
    setNotice(null);
    const result = await sendToTab(tab.id, { type: 'content/extractJob' });
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setPageJobId(result.data.jobId);
    setJob(result.data);
    setLastSource('read');
    setReadCount((n) => n + 1);
    if (result.data.missing.length === 3) {
      setError(
        "Couldn't read this job from the page. Select the job description on LinkedIn and click “Use selected text”, then fill in the title and company.",
      );
    }
  };

  const useSelection = async () => {
    if (!tab) return;
    setBusy('selection');
    setError(null);
    const result = await sendToTab(tab.id, { type: 'content/getSelection' });
    setBusy(null);
    if (!result.ok) return setError(result.error);
    const text = result.data.text;
    if (!text) {
      return setError('Nothing is selected. Highlight the job description on the LinkedIn page, then click again.');
    }
    setNotice(null);
    setLastSource('selection');
    setJob((current) => {
      const base: ExtractedJob = current ?? {
        jobId: pageJobId,
        url: pageJobId ? canonicalJobUrl(pageJobId) : (tab.url ?? ''),
        title: '',
        company: '',
        description: '',
        missing: ['title', 'company', 'description'],
        truncated: false,
      };
      return { ...base, description: text, truncated: false, missing: base.missing.filter((f) => f !== 'description') };
    });
  };

  const update = (field: 'title' | 'company' | 'description', value: string) =>
    setJob((current) => (current ? { ...current, [field]: value } : current));

  if (!tab) return null;

  if (!onJobsPage) {
    return (
      <EmptyCard>
        Open a job on <span className="font-semibold text-slate-900">linkedin.com/jobs</span> in this window to read it
        here.
      </EmptyCard>
    );
  }

  const selectionButton = (
    <button type="button" onClick={useSelection} disabled={busy !== null} className={secondaryButton}>
      {busy === 'selection' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <TextSelect className="h-4 w-4" aria-hidden />}
      Use selected text
    </button>
  );

  return (
    <div className="space-y-3">
      {notice && (
        <p className="rounded-md bg-blue-600/10 px-3 py-2 text-sm text-blue-800" role="status">
          {notice}
        </p>
      )}

      {!job && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-500">
            {pageJobId
              ? 'A LinkedIn job is open in this tab.'
              : 'No single job is open. Pick a job from the list, or select its description on the page and use the selected text.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={readJob} disabled={busy !== null} className={primaryButton}>
              {busy === 'read' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileText className="h-4 w-4" aria-hidden />}
              {busy === 'read' ? 'Reading…' : 'Read this job'}
            </button>
            {selectionButton}
          </div>
        </div>
      )}

      {error && (
        <p className="flex items-start gap-2 rounded-md bg-red-600/10 px-3 py-2 text-sm text-red-700" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      {job && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <Warnings job={job} />

          <label className="block text-sm font-medium text-slate-900">
            Job title
            <input value={job.title} onChange={(e) => update('title', e.target.value)} className={inputClass} />
          </label>
          <label className="block text-sm font-medium text-slate-900">
            Company
            <input value={job.company} onChange={(e) => update('company', e.target.value)} className={inputClass} />
          </label>
          {job.url && (
            <a
              href={job.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 break-all text-xs text-blue-600 hover:underline"
            >
              {job.url}
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
            </a>
          )}
          <label className="block text-sm font-medium text-slate-900">
            Description
            <textarea
              value={job.description}
              onChange={(e) => update('description', e.target.value)}
              rows={12}
              className={`${inputClass} font-normal`}
            />
          </label>
          <p className="text-xs text-slate-500">{job.description.length.toLocaleString()} characters</p>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={readJob} disabled={busy !== null} className={secondaryButton}>
              {busy === 'read' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
              Read again
            </button>
            {selectionButton}
          </div>
        </div>
      )}

      {job && (
        <MatchPanel
          key={`${job.jobId ?? 'selection'}-${readCount}`}
          job={{
            title: job.title,
            company: job.company,
            description: job.description,
            url: job.jobId ? canonicalJobUrl(job.jobId) : null,
          }}
          autoCheck={lastSource === 'read'}
        />
      )}
    </div>
  );
}

function Warnings({ job }: { job: ExtractedJob }) {
  const messages: string[] = [];
  const missing = job.missing.filter((f) => !job[f].trim());
  if (missing.length) {
    messages.push(`Couldn't read the ${missing.map((f) => FIELD_LABELS[f]).join(' or ')} from the page. Fill it in below.`);
  }
  if (job.description.trim() && job.description.trim().length < SHORT_DESCRIPTION_CHARS) {
    messages.push('The description looks short. If it is incomplete, select the full description on LinkedIn and click “Use selected text”.');
  }
  if (job.truncated) messages.push('The description was very long and has been shortened.');
  if (!messages.length) return null;
  return (
    <ul className="space-y-1 rounded-md bg-amber-600/10 px-3 py-2 text-sm text-amber-700" role="status">
      {messages.map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
}

function EmptyCard({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-sm text-slate-500">{children}</div>;
}
