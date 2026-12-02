// The error from a "Try again", shown as the API sent it, plus when the next portrait frees up.
import MessageAlert from '@/components/MessageAlert.jsx';
import { friendlyDuration } from '@/lib/duration.js';

export default function RetryError({ error }) {
  if (!error) return null;
  return (
    <MessageAlert message={error.message} tip={error.tip} testId="retry-error">
      {error.retry_after_seconds && error.error !== 'capacity_reached' ? (
        <p>Your next portrait is available in {friendlyDuration(error.retry_after_seconds)}</p>
      ) : null}
    </MessageAlert>
  );
}
