// "Add a photo of your dog": tap, click or drag and drop. Once a photo is added, the same area
// shows it, and a new drop or "Change photo" replaces it.
// shadcn has no drop zone, so the area is a plain element around a shadcn Button and a hidden
// shadcn Input type="file" (logged in docs/decisions.md).
import { useRef, useState } from 'react';
import { ImagePlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import PhotoPreview from '@/components/create/PhotoPreview.jsx';
import { ACCEPT } from '@/lib/photoFiles.js';
import { cn } from '@/lib/utils';

function EmptyPrompt({ onChoose, disabled }) {
  return (
    <div
      onClick={disabled ? undefined : onChoose}
      className={cn(
        'flex flex-col items-center justify-center gap-4 px-6 py-12 text-center',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
      )}
    >
      <ImagePlusIcon className="size-6" aria-hidden="true" />
      <div>
        <p className="font-heading text-lg font-medium">Add a photo of your dog</p>
        <p className="mt-1 text-sm text-muted-foreground">Tap, click or drag it here. iPhone photos (HEIC) are fine.</p>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onChoose();
        }}
        data-testid="choose-photo-button"
      >
        Choose a photo
      </Button>
    </div>
  );
}

export default function PhotoDropArea({ photo, notice, onFiles, disabled = false }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);

  const open = () => !disabled && input.current?.click();

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (!disabled && e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      data-testid="photo-drop-area"
      className={cn(
        'rounded-lg border border-dashed border-input transition-colors',
        !photo && !disabled && 'hover:bg-muted',
        dragging && 'bg-muted',
      )}
    >
      {photo ? (
        <PhotoPreview photo={photo} notice={notice} onChoose={open} disabled={disabled} />
      ) : (
        <EmptyPrompt onChoose={open} disabled={disabled} />
      )}
      {/* `multiple` so several files can be picked; only the first is used (story 5). */}
      <Input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        aria-label="Add a photo of your dog"
        data-testid="photo-input"
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files);
          e.target.value = ''; // so the same file can be chosen again
        }}
      />
    </div>
  );
}
