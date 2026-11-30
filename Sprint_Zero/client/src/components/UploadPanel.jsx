// Upload area with preview, check status and photo tips.
import { useRef } from 'react';
import Alert from './Alert.jsx';

const TIPS = ['Just one dog', 'Face clearly visible', 'Good, natural light'];

export default function UploadPanel({ previewUrl, status, disabled, onFile, onReset, hasUpload }) {
  const inputRef = useRef(null);

  function handleChange(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // let the same file be picked again
    if (file) onFile(file);
  }

  return (
    <div className="card p-6">
      <label htmlFor="photo" className="block font-serif text-xl">Upload a photo of your dog</label>
      <p className="mt-1 text-sm text-stone">JPG, PNG or WEBP, up to 15 MB.</p>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        data-testid="upload-area"
        className="mt-5 flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-linen bg-parchment/50 transition hover:border-gilt disabled:cursor-not-allowed"
      >
        {previewUrl ? (
          <img src={previewUrl} alt="Your uploaded dog" data-testid="photo-preview" className="h-full w-full object-cover" />
        ) : (
          <span className="text-center text-stone">
            <span className="block text-3xl text-gilt">＋</span>
            <span className="mt-2 block text-sm">Click to choose a photo</span>
          </span>
        )}
      </button>
      <input
        ref={inputRef}
        id="photo"
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="sr-only"
        data-testid="photo-input"
        disabled={disabled}
        onChange={handleChange}
      />

      <div className="mt-4 space-y-3" aria-live="polite">
        {status?.kind === 'checking' && (
          <div role="status" className="flex items-center gap-3 text-sm text-stone" data-testid="upload-status">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-linen border-t-ink" />
            Checking your photo...
          </div>
        )}
        {status?.kind === 'success' && <Alert kind="success" testId="upload-status">{status.text}</Alert>}
        {status?.kind === 'error' && <Alert testId="upload-error">{status.text}</Alert>}
      </div>

      {hasUpload && (
        <button type="button" className="btn-link mt-4" onClick={onReset} disabled={disabled} data-testid="new-photo-button">
          Upload a new photo
        </button>
      )}

      <ul className="mt-6 grid gap-2 border-t border-linen pt-5 text-sm" data-testid="photo-tips">
        {TIPS.map((t) => (
          <li key={t} className="flex items-center gap-2 text-ink"><span className="text-gilt">✓</span>{t}</li>
        ))}
      </ul>
    </div>
  );
}
