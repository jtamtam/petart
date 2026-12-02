// "Resend email" for an unconfirmed account, with the result shown beside it.
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useSession } from './SessionProvider.jsx';

export default function ResendEmailButton({ email }) {
  const { resendConfirmation } = useSession();
  const [state, setState] = useState('idle'); // idle | sending | sent | failed
  const [error, setError] = useState('');

  async function resend() {
    setState('sending');
    setError('');
    try {
      await resendConfirmation(email);
      setState('sent');
    } catch (err) {
      setError(err?.message || "We couldn't send the email. Please try again later.");
      setState('failed');
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" onClick={resend} disabled={state === 'sending'} data-testid="resend-email-button">
        {state === 'sending' && <Spinner />}
        Resend email
      </Button>
      {state === 'sent' && <p className="text-sm" data-testid="resend-sent">Sent. Check your inbox.</p>}
      {state === 'failed' && <p className="text-sm" role="alert">{error}</p>}
    </div>
  );
}
