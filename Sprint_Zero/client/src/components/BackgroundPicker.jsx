// The five background swatches. Disabled until a photo is accepted.
import { BACKGROUNDS } from './validation.js';

export default function BackgroundPicker({ value, onChange, disabled }) {
  return (
    <fieldset disabled={disabled} className="disabled:opacity-50">
      <legend className="font-serif text-xl">Choose a background</legend>
      <div className="mt-4 grid grid-cols-5 gap-3" role="radiogroup" aria-label="Background color">
        {BACKGROUNDS.map((b) => {
          const selected = value === b.value;
          return (
            <button
              key={b.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={b.label}
              data-testid={`swatch-${b.value}`}
              onClick={() => onChange(b.value)}
              className="group flex flex-col items-center gap-2 disabled:cursor-not-allowed"
            >
              <span
                className={`h-12 w-12 rounded-full border transition ${selected ? 'ring-2 ring-ink ring-offset-2 ring-offset-white' : 'border-ink/15 group-hover:ring-1 group-hover:ring-ink/30 group-hover:ring-offset-2'}`}
                style={{ background: b.swatch }}
              />
              <span className={`text-xs ${selected ? 'font-semibold text-ink' : 'text-stone'}`}>{b.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
