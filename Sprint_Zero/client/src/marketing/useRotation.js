// Advances an index every `intervalMs` unless paused. Any change of index (automatic or by the
// visitor) restarts the wait, so a manual step always gets the full interval on screen.
// Visitors who prefer reduced motion still see the examples change, but without the fade
// (motion-reduce:transition-none on the layers), and can stop it with the pause button.
import { useEffect, useState } from 'react';

export function useRotation(count, intervalMs, paused) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (paused || count < 2) return undefined;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), intervalMs);
    return () => clearTimeout(timer);
  }, [paused, count, intervalMs, index]);

  return [index, setIndex];
}
