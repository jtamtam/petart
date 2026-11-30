// /create — upload a photo, pass the dog check, pick a background, generate portraits.
// The accepted upload id lives in the URL (?upload=<id>) so a reload restores everything.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApi } from '../api/client.js';
import { useSession } from '../auth/SessionProvider.jsx';
import UploadPanel from '../components/UploadPanel.jsx';
import BackgroundPicker from '../components/BackgroundPicker.jsx';
import { EmptyStage, GeneratingPanel, PortraitView, VersionStrip } from '../components/PortraitStage.jsx';
import Alert from '../components/Alert.jsx';
import Spinner from '../components/Spinner.jsx';
import { ALLOWED_TYPES, MAX_BYTES, MIN_SIDE, shortestSide } from '../components/validation.js';

const ACCEPTED = 'Looks great — pick a background';
const LIMIT_REACHED = "You've used all retries for this photo — upload a new photo to start again.";

export default function CreatePage() {
  const api = useApi();
  const { loading: sessionLoading } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const uploadId = params.get('upload');

  const [upload, setUpload] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | checking | generating
  const [previewUrl, setPreviewUrl] = useState(null);
  const [status, setStatus] = useState(null); // { kind: checking|success|error, text }
  const [background, setBackground] = useState('black');
  const [selectedId, setSelectedId] = useState(null);
  const [genError, setGenError] = useState('');
  const [seconds, setSeconds] = useState(0);

  // Restore an upload from the URL after a reload (wait for the session first).
  useEffect(() => {
    if (sessionLoading || !uploadId || upload?.id === uploadId) return;
    let active = true;
    setRestoring(true);
    api.getUpload(uploadId)
      .then(({ upload: u }) => {
        if (!active) return;
        setUpload(u);
        setPreviewUrl(u.image_url);
        setStatus({ kind: 'success', text: ACCEPTED });
        const last = u.portraits[u.portraits.length - 1];
        setSelectedId(last?.id || null);
        if (last) setBackground(last.background);
      })
      .catch((err) => {
        if (!active) return;
        const hint = err.status === 404 ? ' Please upload your photo again.' : '';
        setStatus({ kind: 'error', text: err.message + hint });
        setParams({}, { replace: true });
      })
      .finally(() => active && setRestoring(false));
    return () => { active = false; };
  }, [sessionLoading, uploadId, api]); // eslint-disable-line react-hooks/exhaustive-deps

  // Elapsed-time counter while a portrait is painting.
  useEffect(() => {
    if (phase !== 'generating') return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  function reset() {
    setUpload(null);
    setPreviewUrl(null);
    setStatus(null);
    setSelectedId(null);
    setGenError('');
    setBackground('black');
    setParams({}, { replace: true });
  }

  async function handleFile(file) {
    reset();
    if (!ALLOWED_TYPES.includes(file.type)) {
      setStatus({ kind: 'error', text: 'Please upload a JPG, PNG or WEBP photo.' });
      return;
    }
    if (file.size > MAX_BYTES) {
      setStatus({ kind: 'error', text: 'Photo must be under 15 MB.' });
      return;
    }
    const side = await shortestSide(file); // null = can't decode here; let the server decide
    if (side !== null && side < MIN_SIDE) {
      setStatus({ kind: 'error', text: 'This photo is too small — please use a larger one.' });
      return;
    }

    setPreviewUrl(URL.createObjectURL(file));
    setStatus({ kind: 'checking' });
    setPhase('checking');
    try {
      const { upload: u } = await api.createUpload(file);
      setUpload(u);
      setStatus({ kind: 'success', text: ACCEPTED });
      setParams({ upload: u.id }, { replace: true });
    } catch (err) {
      setStatus({ kind: 'error', text: err.message });
    } finally {
      setPhase('idle');
    }
  }

  async function generate() {
    setGenError('');
    setPhase('generating');
    try {
      const { portrait, regenerations_left } = await api.createPortrait(upload.id, background);
      setUpload((u) => ({ ...u, portraits: [...u.portraits, portrait], regenerations_left }));
      setSelectedId(portrait.id);
    } catch (err) {
      setGenError(err.message);
      // The server owns the counter: refresh it if we've hit the per-upload limit.
      if (err.status === 409) {
        api.getUpload(upload.id).then(({ upload: u }) => setUpload(u)).catch(() => {});
      }
    } finally {
      setPhase('idle');
    }
  }

  const busy = phase !== 'idle';
  const portraits = upload?.portraits || [];
  const selected = portraits.find((p) => p.id === selectedId) || portraits[portraits.length - 1];
  const left = upload?.regenerations_left ?? 0;
  const limitReached = portraits.length > 0 && left === 0;

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-14">
      <p className="eyebrow">Create</p>
      <h1 className="mt-3 text-4xl tracking-tight">Create your portrait</h1>
      <p className="mt-3 max-w-2xl text-stone">One photo, one classical oil portrait. Pick a background, then try a few versions until it feels right.</p>

      <div className="mt-12 grid gap-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          {restoring ? <div className="card"><Spinner label="Loading your photo..." /></div> : (
            <UploadPanel
              previewUrl={previewUrl}
              status={status}
              disabled={busy}
              onFile={handleFile}
              onReset={reset}
              hasUpload={Boolean(upload)}
            />
          )}

          <div className="card space-y-6 p-6">
            <BackgroundPicker value={background} onChange={setBackground} disabled={!upload || busy || limitReached} />
            {portraits.length === 0 ? (
              <button type="button" className="btn-primary w-full" onClick={generate}
                disabled={!upload || busy} data-testid="create-portrait-button">
                Create my portrait
              </button>
            ) : (
              <p className="text-sm text-stone">Pick a color, then press "Try again" to paint a new version.</p>
            )}
          </div>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <div className="mx-auto w-full max-w-md">
            {phase === 'generating' ? <GeneratingPanel seconds={seconds} />
              : selected ? <PortraitView portrait={selected} /> : <EmptyStage />}
          </div>

          <div className="mx-auto w-full max-w-md space-y-5">
            {genError && <Alert testId="generate-error">{genError}</Alert>}

            {portraits.length > 0 && (
              <>
                <p className="text-sm text-ink" data-testid="regenerations-left">Regenerations left: {left}</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" className="btn-secondary" onClick={generate}
                    disabled={busy || limitReached} data-testid="try-again-button">
                    Try again
                  </button>
                  <button type="button" className="btn-primary" disabled={busy || !selected}
                    onClick={() => navigate(`/checkout/${selected.id}`)} data-testid="order-portrait-button">
                    Order this portrait
                  </button>
                  <a href={selected?.download_url} download="petart-portrait.png"
                    className={`btn-secondary ${busy ? 'pointer-events-none opacity-50' : ''}`}
                    data-testid="download-preview">
                    Download preview
                  </a>
                </div>
                {limitReached && genError !== LIMIT_REACHED && <Alert kind="info" testId="limit-reached">{LIMIT_REACHED}</Alert>}
                <VersionStrip portraits={portraits} selectedId={selected?.id} onSelect={setSelectedId} disabled={busy} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
