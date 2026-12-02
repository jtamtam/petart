// /portraits/:id — progress while generating, then the portrait in its black frame with its
// photo tip, Try again, Use a different photo, Download and Order this print. Failed portraits say so.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { InfoIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import MessageAlert from '@/components/MessageAlert.jsx';
import PageLoading from '@/components/PageLoading.jsx';
import PortraitFrame from '@/components/PortraitFrame.jsx';
import Turnstile from '@/components/Turnstile.jsx';
import GeneratingState from '@/components/portrait/GeneratingState.jsx';
import DownloadButton from '@/components/portrait/DownloadButton.jsx';
import RetryError from '@/components/portrait/RetryError.jsx';
import { usePortrait } from '@/hooks/usePortrait.js';
import { useStartPortrait } from '@/hooks/useStartPortrait.js';
import { GENERATION_FAILED } from '@/lib/messages.js';

const big = 'h-11 px-5';

// A new portrait from the same photo, with a fresh Turnstile check. Hidden once the photo is gone.
function TryAgain({ portrait, onError }) {
  const navigate = useNavigate();
  const { turnstile, start, starting } = useStartPortrait();

  if (!portrait.photo_available) return null;

  async function tryAgain() {
    onError(null);
    try {
      const { portrait: next } = await start(portrait.photo_id);
      navigate(`/portraits/${next.id}`);
    } catch (err) {
      onError(err);
    }
  }

  return (
    <>
      <Button variant="outline" size="lg" className={big} onClick={tryAgain} disabled={starting} data-testid="try-again-button">
        {starting && <Spinner />}
        Try again
      </Button>
      <Turnstile ref={turnstile} />
    </>
  );
}

// Goes to /create with an empty upload area.
function DifferentPhoto() {
  return (
    <Button variant="outline" size="lg" className={big} asChild>
      <Link to="/create" data-testid="different-photo-button">Use a different photo</Link>
    </Button>
  );
}

function Failed({ portrait, retryError, setRetryError }) {
  return (
    <div className="flex flex-col gap-8" data-testid="portrait-failed">
      <h1 className="text-3xl font-medium sm:text-4xl">We couldn't make this portrait</h1>
      <MessageAlert message={GENERATION_FAILED} testId="portrait-failure" />
      <RetryError error={retryError} />
      <div className="flex flex-wrap gap-3">
        <TryAgain portrait={portrait} onError={setRetryError} />
        <DifferentPhoto />
      </div>
    </div>
  );
}

function Ready({ portrait, retryError, setRetryError }) {
  return (
    <div className="flex flex-col gap-8" data-testid="portrait-ready">
      <div className="flex flex-col gap-4">
        <PortraitFrame src={portrait.image_url} />
        {portrait.photo_tip && (
          <p className="flex items-start gap-2 text-sm" data-testid="photo-tip">
            <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {portrait.photo_tip}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <TryAgain portrait={portrait} onError={setRetryError} />
        <DifferentPhoto />
        <DownloadButton portraitId={portrait.id} />
        <Button size="lg" className={big} asChild>
          <Link to={`/checkout/${portrait.id}`} data-testid="order-button">Order this print</Link>
        </Button>
      </div>
      <RetryError error={retryError} />
    </div>
  );
}

function PortraitView({ id }) {
  const { portrait, error } = usePortrait(id);
  const [retryError, setRetryError] = useState(null);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-28" data-testid="portrait-error">
        <MessageAlert message={error.message} />
        <Button className="mt-8" asChild>
          <Link to="/create">Create a portrait</Link>
        </Button>
      </div>
    );
  }
  if (!portrait) return <PageLoading label="Loading your portrait..." />;

  const props = { portrait, retryError, setRetryError };
  return (
    <div className="mx-auto max-w-5xl px-6 py-12 sm:py-16">
      {portrait.status === 'generating' && <GeneratingState portrait={portrait} />}
      {portrait.status === 'ready' && <Ready {...props} />}
      {portrait.status === 'failed' && <Failed {...props} />}
    </div>
  );
}

// Keyed by id, so "Try again" starts the next portrait's page from a clean state.
export default function PortraitPage() {
  const { id } = useParams();
  return <PortraitView key={id} id={id} />;
}
