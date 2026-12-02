// Today's actual AI spend against the cap (story 20): Google for portraits, OpenAI for photo
// checks, and OpenAI's own reported figure when the cross-check is set up.
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { formatUsd, timeAgo } from '@/lib/format.js';

// "failing" has no wording in the stories; this plain line was chosen (see docs/decisions.md).
function crossCheckLine(spend) {
  const hasFigure = spend.openai_reported_usd !== null && spend.openai_reported_usd !== undefined;
  if (spend.cross_check === 'not_configured') return 'OpenAI cross-check not set up';
  if (spend.cross_check === 'failing' && !hasFigure) return 'OpenAI cross-check failing, no figure yet';
  if (!hasFigure) return 'OpenAI cross-check not set up';
  const reported = `OpenAI reports ${formatUsd(spend.openai_reported_usd)}, updated ${timeAgo(spend.openai_reported_at)}`;
  return spend.cross_check === 'failing' ? `${reported} (the latest check failed)` : reported;
}

export default function SpendPanel({ spend }) {
  const percent = spend.cap_usd > 0 ? Math.min(100, (spend.counted_usd / spend.cap_usd) * 100) : 0;
  return (
    <Card data-testid="spend-panel">
      <CardHeader>
        <CardTitle className="text-2xl" data-testid="spend-today">
          Today: {formatUsd(spend.counted_usd)} of {formatUsd(spend.cap_usd)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Progress value={percent} aria-label="Spend against the daily cap" />
        <p className="text-sm" data-testid="spend-providers">
          Portraits on Google {formatUsd(spend.google_usd)} · Photo checks on OpenAI {formatUsd(spend.openai_measured_usd)}
        </p>
        <p className="text-sm" data-testid="spend-cross-check">{crossCheckLine(spend)}</p>
        <p className="text-sm text-muted-foreground" data-testid="spend-held">
          Held for portraits in progress: {formatUsd(spend.held_usd)} · UTC day {spend.day}
        </p>
      </CardContent>
    </Card>
  );
}
