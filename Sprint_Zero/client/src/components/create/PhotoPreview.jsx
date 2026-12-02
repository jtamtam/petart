// The one photo: checking, accepted ("Looks good", "Change photo") or refused
// (reason in bold, tip, "Choose another photo"). Shown inside the drop area.
import { CheckIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import MessageAlert from '@/components/MessageAlert.jsx';

function Picture({ photo }) {
  const src = photo.photo?.image_url || photo.preview;
  if (src) return <img src={src} alt="Your photo" className="max-h-full max-w-full object-contain" />;
  return <p className="px-3 text-center text-sm break-all text-muted-foreground">{photo.name || 'Your photo'}</p>;
}

export default function PhotoPreview({ photo, notice, onChoose, disabled }) {
  const refused = photo.status === 'refused';
  return (
    <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center" data-testid="photo-tile" data-status={photo.status}>
      <div className="flex h-64 w-full shrink-0 items-center justify-center overflow-hidden bg-muted sm:w-64">
        <Picture photo={photo} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
        {photo.status === 'checking' && (
          <p className="flex items-center gap-2 text-sm" data-testid="photo-checking"><Spinner /> Checking...</p>
        )}
        {photo.status === 'accepted' && (
          <p className="flex items-center gap-2 text-sm" data-testid="photo-accepted"><CheckIcon className="size-4" /> Looks good</p>
        )}
        {refused && <MessageAlert message={photo.message} tip={photo.tip} testId="photo-refused" />}
        <MessageAlert message={notice} kind="info" testId="one-photo-notice" />
        <Button
          type="button"
          variant="outline"
          onClick={onChoose}
          disabled={disabled}
          data-testid={refused ? 'choose-another-photo-button' : 'change-photo-button'}
        >
          {refused ? 'Choose another photo' : 'Change photo'}
        </Button>
      </div>
    </div>
  );
}
