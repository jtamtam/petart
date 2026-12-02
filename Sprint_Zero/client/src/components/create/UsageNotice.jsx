// "3 of 4 portraits left today", or the limit message and when the next portrait frees up.
// A real 429 from POST /api/portraits wins over GET /api/usage, and its message is shown as sent.
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import MessageAlert from '@/components/MessageAlert.jsx';
import { friendlyDuration } from '@/lib/duration.js';
import { limitMessage } from '@/lib/messages.js';

export default function UsageNotice({ usage, limitError, signedIn }) {
  const message = limitError?.message || limitMessage(usage);
  if (!message) {
    if (!usage) return null;
    return (
      <p className="text-sm text-muted-foreground" data-testid="usage-line">
        {usage.remaining} of {usage.daily_limit} portraits left today
      </p>
    );
  }
  const retry = limitError ? limitError.retry_after_seconds : usage?.retry_after_seconds;
  return (
    <MessageAlert message={message} kind="info" testId="limit-notice">
      {retry ? <p>Your next portrait is available in {friendlyDuration(retry)}</p> : null}
      {!signedIn && (
        <Button className="mt-3 no-underline!" asChild>
          <Link to="/signup" data-testid="limit-signup">Create a free account</Link>
        </Button>
      )}
    </MessageAlert>
  );
}
