// Turns retry_after_seconds into "20 minutes" or "3 hours".
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function friendlyDuration(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) return 'a moment';
  const minutes = Math.ceil(s / 60);
  if (minutes < 60) return plural(minutes, 'minute');
  return plural(Math.round(minutes / 60), 'hour');
}
