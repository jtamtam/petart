// /auth/callback — where the confirmation link lands (implicit flow: the session is in the URL hash).
// Signs in, claims guest history, then goes to /portraits with a welcome notice.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import PageLoading from '@/components/PageLoading.jsx';
import { landingUrl, supabase } from '@/supabase.js';
import { claimGuestHistory } from './SessionProvider.jsx';
import AuthLayout from './AuthLayout.jsx';

const WELCOME = 'Your email is confirmed. Welcome to PetArt.';

// Supabase puts errors such as otp_expired in the hash or the query string.
function linkError() {
  if (landingUrl.path !== '/auth/callback') return null;
  const params = new URLSearchParams(landingUrl.hash.replace(/^#/, ''));
  const query = new URLSearchParams(landingUrl.search);
  return params.get('error_code') || params.get('error') || query.get('error_code') || query.get('error');
}

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [failed, setFailed] = useState(() => Boolean(linkError()));

  useEffect(() => {
    if (failed) return undefined;
    let active = true;
    // getSession waits for supabase-js to finish reading the link.
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      if (!data.session) {
        setFailed(true);
        return;
      }
      await claimGuestHistory(data.session.access_token);
      if (active) navigate('/portraits', { replace: true, state: { notice: WELCOME } });
    });
    return () => {
      active = false;
    };
  }, [failed, navigate]);

  if (!failed) return <PageLoading label="Confirming your email..." />;

  return (
    <AuthLayout title="Link expired">
      <p data-testid="callback-error">
        This confirmation link has expired or was already used. Log in to get a new one.
      </p>
      <Button className="mt-8" asChild>
        <Link to="/login" data-testid="callback-login">Log in</Link>
      </Button>
    </AuthLayout>
  );
}
