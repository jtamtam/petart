// "Creating your portrait..." with a progress bar that eases towards 95% over about two minutes.
// The server doesn't report progress, so the bar is time-based and never claims to be done.
import { useEffect, useState } from 'react';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';

const EXPECTED_MS = 90_000;

function progressSince(startedAt) {
  const elapsed = Date.now() - new Date(startedAt).getTime();
  return Math.min(95, Math.round(95 * (1 - Math.exp(-Math.max(0, elapsed) / EXPECTED_MS))));
}

export default function GeneratingState({ portrait }) {
  const [value, setValue] = useState(() => progressSince(portrait.created_at));

  useEffect(() => {
    const timer = setInterval(() => setValue(progressSince(portrait.created_at)), 1000);
    return () => clearInterval(timer);
  }, [portrait.created_at]);

  return (
    <div data-testid="portrait-generating">
      <h1 className="text-3xl font-medium sm:text-4xl">Creating your portrait... this takes one to two minutes</h1>
      <Progress value={value} className="mt-8 h-1" aria-label="Creating your portrait" />
      <Skeleton className="mt-8 aspect-[3/2] w-full rounded-none motion-reduce:animate-none" data-testid="portrait-frame-pending" />
    </div>
  );
}
