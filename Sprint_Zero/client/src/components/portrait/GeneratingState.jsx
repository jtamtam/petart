// "Creating your portrait": what the server is doing right now, how long it has been going,
// and a progress bar. The server reports the stage it has reached (`step`, polled every
// 3 seconds); the bar follows the clock between stages and never claims to be done.
// When the stage is unknown (the free test engine, or a server restart) only the clock shows.
import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const EXPECTED_MS = 90_000;

const STAGES = [
  { key: 'reading', label: 'Reading your photo', floor: 5 },
  { key: 'studying', label: "Studying your dog's face", floor: 15 },
  { key: 'drawing', label: 'Drawing the portrait', floor: 35 },
  { key: 'checking', label: 'Checking the likeness', floor: 70 },
];
const REDRAW = [
  { key: 'redrawing', label: 'Redrawing for a closer likeness', floor: 78 },
  { key: 'rechecking', label: 'Checking the likeness again', floor: 90 },
];

function elapsedMs(startedAt) {
  return Math.max(0, Date.now() - new Date(startedAt).getTime());
}

function clock(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function GeneratingState({ portrait }) {
  const [now, setNow] = useState(() => elapsedMs(portrait.created_at));

  useEffect(() => {
    const timer = setInterval(() => setNow(elapsedMs(portrait.created_at)), 1000);
    return () => clearInterval(timer);
  }, [portrait.created_at]);

  const redrawing = REDRAW.some((s) => s.key === portrait.step);
  const stages = redrawing ? [...STAGES, ...REDRAW] : STAGES;
  const current = stages.findIndex((s) => s.key === portrait.step);
  const byClock = Math.round(95 * (1 - Math.exp(-now / EXPECTED_MS)));
  const value = Math.min(95, Math.max(byClock, current >= 0 ? stages[current].floor : 0));

  return (
    <div data-testid="portrait-generating" data-step={portrait.step || ''}>
      <h1 className="text-3xl font-medium sm:text-4xl">Creating your portrait</h1>
      <p className="mt-3 text-muted-foreground">
        This takes one to two minutes. You can stay on this page, or come back to it from My portraits.
      </p>
      <div className="mt-8 flex items-center gap-4">
        <Progress value={value} className="h-1 flex-1" aria-label="Creating your portrait" />
        <span className="w-12 text-right text-sm tabular-nums text-muted-foreground" data-testid="portrait-elapsed" aria-label="Time so far">
          {clock(now)}
        </span>
      </div>
      {current >= 0 ? (
        <ol className="mt-6 space-y-2" aria-live="polite" data-testid="portrait-stages">
          {stages.map((stage, i) => (
            <li key={stage.key} className={cn('flex items-center gap-3 text-sm', i > current && 'text-muted-foreground')}>
              {i < current && <Check className="size-4" aria-hidden="true" />}
              {i === current && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {i > current && <span className="size-4" aria-hidden="true" />}
              <span className={cn(i === current && 'font-medium')}>{stage.label}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-6 flex items-center gap-3 text-sm" aria-live="polite">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Working on it
        </p>
      )}
      <Skeleton className="mt-8 aspect-[3/2] w-full rounded-none motion-reduce:animate-none" data-testid="portrait-frame-pending" />
    </div>
  );
}
