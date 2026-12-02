// /login — email and password through supabase-js. Claims guest history after every log-in.
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import FormField from '@/components/FormField.jsx';
import MessageAlert from '@/components/MessageAlert.jsx';
import { isEmail } from '@/lib/format.js';
import { useSession } from './SessionProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import ResendEmailButton from './ResendEmailButton.jsx';

const notConfirmed = (err) => err?.code === 'email_not_confirmed' || /email not confirmed/i.test(err?.message || '');
const badCredentials = (err) => err?.code === 'invalid_credentials' || /invalid login credentials/i.test(err?.message || '');

export default function LoginPage() {
  const { session, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/portraits';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(null); // the email waiting for confirmation
  const [submitting, setSubmitting] = useState(false);

  if (session && !submitting) return <Navigate to={from} replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!isEmail(email)) next.email = 'Enter a valid email address';
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    setFormError('');
    setUnconfirmed(null);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    const address = email.trim().toLowerCase();
    try {
      await signIn(address, password);
      navigate(from, { replace: true });
    } catch (err) {
      if (notConfirmed(err)) setUnconfirmed(address);
      else if (badCredentials(err)) setFormError('Incorrect email or password');
      else setFormError(err?.message || 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Log in" subtitle="See your portraits and orders.">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        <MessageAlert message={formError} testId="login-error" />
        {unconfirmed && (
          <MessageAlert message={`Please confirm your email first. We sent a link to ${unconfirmed}.`} kind="info" testId="login-unconfirmed">
            <div className="mt-3">
              <ResendEmailButton email={unconfirmed} />
            </div>
          </MessageAlert>
        )}
        <FormField label="Email" name="email" type="email" autoComplete="email" testId="email-input"
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <FormField label="Password" name="password" type="password" autoComplete="current-password" testId="password-input"
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <Button type="submit" size="lg" className="h-11" disabled={submitting} data-testid="login-button">
          {submitting && <Spinner />}
          {submitting ? 'Logging in...' : 'Log in'}
        </Button>
      </form>
      <p className="mt-8 text-sm text-muted-foreground">
        New to PetArt?{' '}
        <Link to="/signup" state={location.state} className="text-foreground underline" data-testid="go-to-signup">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
