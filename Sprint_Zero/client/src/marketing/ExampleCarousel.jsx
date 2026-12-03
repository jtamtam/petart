// The landing example: one portrait per test dog, cross-fading every 5 seconds.
// It keeps rolling whatever the mouse does; the visitor can step with the arrows, the dots,
// a swipe or the keyboard arrows. A manual step restarts the 5 seconds. There is no pause
// button (owner, 2026-12-02).
// shadcn has no cross-fade component: the stacked layers are plain elements inside PortraitFrame
// (logged in docs/decisions.md); the controls are shadcn Buttons.
import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PortraitFrame from '@/components/PortraitFrame.jsx';
import DogPlaceholder from '@/components/DogPlaceholder.jsx';
import { cn } from '@/lib/utils';
import { EXAMPLES } from './examples.js';
import { useRotation } from './useRotation.js';

const INTERVAL_MS = 5000;
const SWIPE_PX = 40;

function Layer({ example, visible, onLoad }) {
  const fade = cn(
    'absolute inset-0 size-full transition-opacity duration-1000 ease-in-out motion-reduce:transition-none',
    visible ? 'opacity-100' : 'opacity-0',
  );
  if (example.src) {
    return <img src={example.src} alt={visible ? `Example portrait of dog ${example.dog}` : ''} className={cn(fade, 'object-contain')} draggable="false" onLoad={onLoad} onError={onLoad} />;
  }
  return <DogPlaceholder ears={example.ears} className={fade} />;
}

export default function ExampleCarousel() {
  const [index, setIndex] = useRotation(EXAMPLES.length, INTERVAL_MS, false);
  // The first example loads with the page; the others mount (and load) right after.
  const [preloaded, setPreloaded] = useState(!EXAMPLES[0]?.src);
  const touchX = useRef(null);
  const count = EXAMPLES.length;
  const step = (by) => setIndex((i) => (i + by + count) % count);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  };
  const onTouchStart = (e) => { touchX.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) >= SWIPE_PX) step(dx < 0 ? 1 : -1);
  };

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Example portraits"
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
    >
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        data-testid="landing-example"
        data-index={index}
      >
        <PortraitFrame testId="landing-frame">
          {EXAMPLES.map((example, i) =>
            i === 0 || preloaded ? <Layer key={example.dog} example={example} visible={i === index} onLoad={i === 0 ? () => setPreloaded(true) : undefined} /> : null,
          )}
        </PortraitFrame>
      </div>
      <div className="mt-3 flex items-center justify-center gap-1" data-testid="landing-controls">
        <Button variant="ghost" size="icon-sm" aria-label="Previous example" onClick={() => step(-1)} data-testid="landing-prev">
          <ChevronLeft />
        </Button>
        <div className="flex items-center" role="group" aria-label="Choose an example">
          {EXAMPLES.map((example, i) => (
            <Button
              key={example.dog}
              variant="ghost"
              size="icon-sm"
              aria-label={`Show dog ${example.dog}`}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => setIndex(i)}
              data-testid={`landing-dot-${example.dog}`}
              className="rounded-full hover:bg-transparent"
            >
              <span className={cn('block size-2 rounded-full bg-foreground transition-opacity', i === index ? 'opacity-100' : 'opacity-25')} />
            </Button>
          ))}
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Next example" onClick={() => step(1)} data-testid="landing-next">
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
