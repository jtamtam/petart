// /create — add one photo, screened as it's added, then "Create my portrait".
// The accepted photo id lives in the URL (?photo=<id>) so a reload keeps it.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import MessageAlert from '@/components/MessageAlert.jsx';
import Turnstile from '@/components/Turnstile.jsx';
import PhotoDropArea from '@/components/create/PhotoDropArea.jsx';
import PhotoGuidance from '@/components/create/PhotoGuidance.jsx';
import UsageNotice from '@/components/create/UsageNotice.jsx';
import { useApi } from '@/api/useApi.js';
import { useSession } from '@/auth/SessionProvider.jsx';
import { usePhoto } from '@/hooks/usePhoto.js';
import { useStartPortrait } from '@/hooks/useStartPortrait.js';
import { useUsage } from '@/hooks/useUsage.js';
import { PHOTO_MISSING, PRIVACY_LINE } from '@/lib/messages.js';

const LIMIT_ERRORS = ['daily_limit_reached', 'network_limit_reached'];

export default function CreatePage() {
  const api = useApi();
  const navigate = useNavigate();
  const { session, loading } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [initialId] = useState(() => searchParams.get('photo'));
  const { photo, notice, missing, addFiles, clear } = usePhoto(api, initialId, !loading);
  const { turnstile, start, starting } = useStartPortrait();
  const [usage, refreshUsage] = useUsage();
  const [formError, setFormError] = useState(null); // { message, tip }
  const [limitError, setLimitError] = useState(null);

  // Keep the URL in step with the photo the server knows about, so a reload restores it.
  const photoId = photo?.photoId || '';
  useEffect(() => {
    if ((searchParams.get('photo') || '') === photoId) return;
    setSearchParams(photoId ? { photo: photoId } : {}, { replace: true });
  }, [photoId, searchParams, setSearchParams]);

  const atLimit = Boolean(limitError) || usage?.remaining === 0;
  const canCreate = photo?.status === 'accepted' && !atLimit && !starting;

  function handleFiles(files) {
    setFormError(null);
    addFiles(files);
  }

  async function handleCreate() {
    setFormError(null);
    try {
      const { portrait } = await start(photo.photo.id);
      navigate(`/portraits/${portrait.id}`);
    } catch (err) {
      if (err.error === 'photo_missing') {
        clear();
        setFormError({ message: err.message });
      } else if (LIMIT_ERRORS.includes(err.error)) {
        setLimitError(err);
        refreshUsage();
      } else {
        setFormError({ message: err.message, tip: err.tip });
      }
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
      <h1 className="text-4xl font-medium sm:text-5xl">Create your portrait</h1>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_16rem]">
        <div className="flex flex-col gap-4">
          <PhotoDropArea photo={photo} notice={notice} onFiles={handleFiles} disabled={starting} />
          <p className="text-sm text-muted-foreground" data-testid="privacy-line">{PRIVACY_LINE}</p>
        </div>
        <PhotoGuidance />
      </div>

      <div className="mt-12 flex max-w-2xl flex-col gap-5">
        <MessageAlert message={formError?.message || (missing ? PHOTO_MISSING : null)} tip={formError?.tip} testId="create-error" />
        <UsageNotice usage={usage} limitError={limitError} signedIn={Boolean(session)} />
        <Turnstile ref={turnstile} />
        <Button size="lg" className="h-12 self-start px-6 text-base" disabled={!canCreate} onClick={handleCreate}
          data-testid="create-portrait-button">
          {starting && <Spinner />}
          Create my portrait
        </Button>
      </div>
    </div>
  );
}
