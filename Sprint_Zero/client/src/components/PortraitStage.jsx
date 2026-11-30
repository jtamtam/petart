// Right-hand side of /create: placeholder, progress panel, or the portrait with versions.
import { backgroundLabel } from './validation.js';

function Frame({ children }) {
  return (
    <div className="rounded-sm bg-gradient-to-br from-[#c9a96a] via-[#8a6a35] to-[#c9a96a] p-3 shadow-xl shadow-ink/20">
      <div className="relative aspect-[2/3] overflow-hidden rounded-[2px] bg-[#3b2a14] p-1.5">{children}</div>
    </div>
  );
}

export function GeneratingPanel({ seconds }) {
  return (
    <Frame>
      <div role="status" data-testid="generating-panel" className="flex h-full flex-col items-center justify-center gap-5 bg-ink px-8 text-center text-ivory">
        <span className="h-10 w-10 animate-spin rounded-full border-2 border-ivory/20 border-t-gilt" />
        <p className="font-serif text-xl">Painting your portrait... this takes up to a minute</p>
        <p className="text-sm text-ivory/60">{seconds}s — please keep this tab open.</p>
      </div>
    </Frame>
  );
}

export function EmptyStage() {
  return (
    <Frame>
      <div className="flex h-full items-center justify-center bg-parchment px-10 text-center text-stone">
        Your portrait will appear here.
      </div>
    </Frame>
  );
}

export function PortraitView({ portrait }) {
  return (
    <Frame>
      <img
        src={portrait.image_url}
        alt={`Classical portrait on a ${backgroundLabel(portrait.background).toLowerCase()} background`}
        data-testid="portrait-image"
        className="h-full w-full object-cover"
      />
    </Frame>
  );
}

export function VersionStrip({ portraits, selectedId, onSelect, disabled }) {
  if (portraits.length < 2) return null;
  return (
    <div>
      <p className="text-sm text-stone">Versions — click to choose the one to order</p>
      <div className="mt-3 flex flex-wrap gap-3" data-testid="portrait-versions">
        {portraits.map((p, i) => (
          <button
            key={p.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(p.id)}
            aria-pressed={p.id === selectedId}
            aria-label={`Version ${i + 1}, ${backgroundLabel(p.background)}`}
            data-testid={`portrait-thumb-${i}`}
            className={`h-24 w-16 overflow-hidden rounded-md border-2 transition ${p.id === selectedId ? 'border-ink' : 'border-transparent opacity-70 hover:opacity-100'}`}
          >
            <img src={p.image_url} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}
