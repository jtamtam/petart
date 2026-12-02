// The landing example: one portrait per test dog, cross-fading every 5 seconds.
// The examples are opaque black-and-white portraits, shown as they are in the black frame.
// shadcn has no cross-fade component: the stacked layers are plain elements inside PortraitFrame
// (logged in docs/decisions.md); the dots are shadcn Buttons.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import PortraitFrame from '@/components/PortraitFrame.jsx';
import DogPlaceholder from '@/components/DogPlaceholder.jsx';
import { cn } from '@/lib/utils';
import { EXAMPLES } from './examples.js';
import { useRotation } from './useRotation.js';

const INTERVAL_MS = 5000;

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
  const [hovered, setHovered] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [index, setIndex] = useRotation(EXAMPLES.length, INTERVAL_MS, hovered || tapped);
  // The first example loads with the page; the others mount (and load) right after.
  const [preloaded, setPreloaded] = useState(!EXAMPLES[0]?.src);
  const preloadRest = () => setPreloaded(true);

  return (
    <div>
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={() => setTapped((t) => !t)}
        data-testid="landing-example"
        data-index={index}
        data-paused={hovered || tapped ? 'true' : 'false'}
      >
        <PortraitFrame testId="landing-frame">
          {EXAMPLES.map((example, i) =>
            i === 0 || preloaded ? <Layer key={example.dog} example={example} visible={i === index} onLoad={i === 0 ? preloadRest : undefined} /> : null,
          )}
        </PortraitFrame>
      </div>
      <div className="mt-4 flex justify-center gap-1" role="group" aria-label="Choose an example">
        {EXAMPLES.map((example, i) => (
          <Button
            key={example.dog}
            variant="ghost"
            size="icon-xs"
            aria-label={`Show dog ${example.dog}`}
            aria-current={i === index ? 'true' : undefined}
            onClick={() => setIndex(i)}
            data-testid={`landing-dot-${example.dog}`}
            className="rounded-full hover:bg-transparent"
          >
            <span className={cn('block size-1.5 rounded-full bg-foreground transition-opacity', i === index ? 'opacity-100' : 'opacity-25')} />
          </Button>
        ))}
      </div>
    </div>
  );
}
