import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Gauge, Loader2, Save, Sparkles } from 'lucide-react';
import { CoverLetterPreviewPanel } from '../../../frontend/src/components/CoverLetterPreviewPanel';
import { CvPreviewPanel } from '../../../frontend/src/components/CvPreviewPanel';
import { GapAnalysisPanel } from '../../../frontend/src/components/GapAnalysisPanel';
import type { FilenameField, GapAnalysis, GeneratedCV } from '../../../frontend/src/types';
import { downloadBlob } from '../../../frontend/src/utils/pdfExport';
import { buildPdfFilename } from '../../../frontend/src/utils/pdfFilename';
import { sendToBackground, type AnalyzeResult, type GenerateResult, type JobInput } from '../shared/messages';

// Match-score bands shown with the score. The score is the share of the job's explicit
// requirements the profile shows (services/gap_analysis.py), not a guess at an ATS's verdict.
const STRONG_MATCH = 70;
const PARTIAL_MATCH = 50;

const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60';
const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 hover:bg-slate-50 disabled:opacity-60';

type Busy = 'analyze' | 'generate' | 'save' | 'cv' | 'cover_letter' | null;

interface Props {
  job: JobInput;
  /** Check the match as soon as this panel appears (right after "Read this job"). */
  autoCheck: boolean;
}

export default function MatchPanel({ job, autoCheck }: Props) {
  const complete = !!(job.title.trim() && job.company.trim() && job.description.trim());
  const jobKey = JSON.stringify(job);

  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [analyzedKey, setAnalyzedKey] = useState<string | null>(null);
  const [result, setResult] = useState<GenerateResult | null>(null);
  const [cv, setCv] = useState<GeneratedCV | null>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [filenameFields, setFilenameFields] = useState<FilenameField[]>([]);

  const analyze = async () => {
    setBusy('analyze');
    setError(null);
    const response = await sendToBackground({ type: 'job/analyze', job });
    setBusy(null);
    if (!response.ok) return setError(response.error);
    setAnalysis(response.data);
    setAnalyzedKey(jobKey);
  };

  const autoChecked = useRef(false);
  useEffect(() => {
    if (autoCheck && complete && !autoChecked.current) {
      autoChecked.current = true;
      void analyze();
    }
    // Once, when the panel first shows a freshly read job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void sendToBackground({ type: 'prefs/filenameFields' }).then((r) => r.ok && setFilenameFields(r.data));
  }, []);

  const generate = async () => {
    setBusy('generate');
    setError(null);
    // Reuse the match check only if it was run on exactly these job details.
    const gapAnalysis: GapAnalysis | null = analyzedKey === jobKey ? (analysis?.gap_analysis ?? null) : null;
    const response = await sendToBackground({ type: 'job/generate', job, gapAnalysis });
    setBusy(null);
    if (!response.ok) return setError(response.error);
    setResult(response.data);
    setCv(response.data.cv);
    setCoverLetter(response.data.cover_letter);
    setSavedKey(JSON.stringify([response.data.cv, response.data.cover_letter]));
    if (response.data.gap_analysis) {
      setAnalysis({ gap_analysis_enabled: true, gap_analysis: response.data.gap_analysis });
      setAnalyzedKey(jobKey);
    }
  };

  const save = async () => {
    if (!result?.application_id || !cv) return;
    setBusy('save');
    setError(null);
    const response = await sendToBackground({
      type: 'doc/save',
      applicationId: result.application_id,
      cv,
      coverLetter,
    });
    setBusy(null);
    if (!response.ok) return setError(response.error);
    setSavedKey(JSON.stringify([cv, coverLetter]));
  };

  const download = async (kind: 'cv' | 'cover_letter') => {
    if (!cv) return;
    setBusy(kind);
    setError(null);
    const response = await sendToBackground({ type: 'doc/exportPdf', kind, content: kind === 'cv' ? cv : coverLetter });
    setBusy(null);
    if (!response.ok) return setError(`Couldn't create the PDF: ${response.error}`);
    const bytes = Uint8Array.from(atob(response.data.base64), (c) => c.charCodeAt(0));
    downloadBlob(
      new Blob([bytes], { type: 'application/pdf' }),
      buildPdfFilename(kind === 'cv' ? 'CV' : 'CoverLetter', filenameFields, {
        fullName: cv.full_name,
        company: job.company,
        designation: job.title,
        experiences: cv.experience,
      }),
    );
  };

  const gap = analysis?.gap_analysis ?? null;
  const analysisStale = analysis !== null && analyzedKey !== jobKey;
  const unsaved = cv !== null && savedKey !== JSON.stringify([cv, coverLetter]);

  return (
    <div className="space-y-3">
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Gauge className="h-4 w-4 text-blue-600" aria-hidden />
          Your match for this job
        </h2>

        {!complete && (
          <p className="text-sm text-slate-500">Fill in the job title, company and description above to check your match.</p>
        )}

        {complete && !analysis && busy !== 'analyze' && (
          <p className="text-sm text-slate-500">
            See how your profile matches this job's stated requirements, and which skills are missing.
          </p>
        )}

        {busy === 'analyze' && (
          <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Checking your profile against this job…
          </p>
        )}

        {analysis && !analysis.gap_analysis_enabled && (
          <p className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-600">
            The match score is turned off in{' '}
            <AppLink path="/settings">Settings → Preferences</AppLink>. You can still create a CV and cover letter.
          </p>
        )}

        {gap && <MatchVerdict score={gap.score} />}
        {analysisStale && (
          <p className="text-xs text-amber-700">You changed the job details since this check. Check again to update it.</p>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={analyze} disabled={!complete || busy !== null} className={secondaryButton}>
            {busy === 'analyze' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Gauge className="h-4 w-4" aria-hidden />}
            {analysis ? 'Check again' : 'Check my match'}
          </button>
          <button type="button" onClick={generate} disabled={!complete || busy !== null} className={primaryButton}>
            {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
            {busy === 'generate' ? 'Creating…' : result ? 'Create again' : 'Create CV & cover letter'}
          </button>
        </div>
        {busy === 'generate' && (
          <p className="text-xs text-slate-500" role="status">
            This usually takes 20–60 seconds. Keep this panel open.
          </p>
        )}
      </section>

      {error && <ErrorMessage message={error} />}

      {gap && <GapAnalysisPanel gapAnalysis={gap} />}

      {result && cv && (
        <>
          <section className="space-y-2 rounded-lg border border-green-200 bg-green-100 p-3 text-sm text-green-800">
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4" aria-hidden />
              Your CV and cover letter are ready
            </p>
            <p>They are saved in your application tracker. Edit them below, then download the PDFs.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={save} disabled={!unsaved || busy !== null} className={secondaryButton}>
                {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
                {unsaved ? 'Save my edits' : 'All edits saved'}
              </button>
              {result.application_id && (
                <AppLink path={`/tracker/${result.application_id}`} button>
                  Open in tracker
                </AppLink>
              )}
            </div>
          </section>

          <CvPreviewPanel
            cv={cv}
            onChange={(updater) => setCv((prev) => (prev ? updater(prev) : prev))}
            onExport={() => void download('cv')}
            exporting={busy === 'cv'}
          />
          <CoverLetterPreviewPanel
            value={coverLetter}
            onChange={setCoverLetter}
            onExport={() => void download('cover_letter')}
            exporting={busy === 'cover_letter'}
          />
        </>
      )}
    </div>
  );
}

function MatchVerdict({ score }: { score: number | null }) {
  if (score === null) return null;
  if (score >= STRONG_MATCH) {
    return (
      <p className="rounded-md bg-green-100 px-3 py-2 text-sm text-green-800">
        <span className="font-semibold">Strong match ({score}%).</span> Create a CV and cover letter tailored to this job.
      </p>
    );
  }
  if (score >= PARTIAL_MATCH) {
    return (
      <p className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-800">
        <span className="font-semibold">Partial match ({score}%).</span> Check the gaps below. You can still create a CV
        and cover letter.
      </p>
    );
  }
  return (
    <p className="rounded-md bg-red-100 px-3 py-2 text-sm text-red-800">
      <span className="font-semibold">Low match ({score}%).</span> Your profile doesn't show many of this job's
      requirements. You can still create a CV and cover letter; they only use what is in your profile.
    </p>
  );
}

function ErrorMessage({ message }: { message: string }) {
  const needsKey = /provider|api key/i.test(message);
  const needsProfile = /profile is empty/i.test(message);
  return (
    <div className="space-y-2 rounded-md bg-red-600/10 px-3 py-2 text-sm text-red-700" role="alert">
      <p className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {message}
      </p>
      {needsKey && <AppLink path="/settings">Add an AI key in Settings</AppLink>}
      {needsProfile && <AppLink path="/profile">Fill in your profile</AppLink>}
    </div>
  );
}

function AppLink({ path, button, children }: { path: string; button?: boolean; children: ReactNode }) {
  const open = () => void chrome.tabs.create({ url: `${__APP_ORIGIN__}${path}` });
  return (
    <button
      type="button"
      onClick={open}
      className={button ? secondaryButton : 'inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline'}
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden />
    </button>
  );
}
