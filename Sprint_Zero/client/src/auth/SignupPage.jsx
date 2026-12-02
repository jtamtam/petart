// /signup — POST /api/auth/signup, then "Check your email". No session until the link is opened.
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import FormField from '@/components/FormField.jsx';
import MessageAlert from '@/components/MessageAlert.jsx';
import { isEmail } from '@/lib/format.js';
import { useSession } from './SessionProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import ResendEmailButton from './ResendEmailButton.jsx';

function validate(email, password) {
  const errors = {};
  if (!isEmail(email)) errors.email = 'Enter a valid email address';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  return errors;
}

function CheckEmail({ email }) {
  return (
    <AuthLayout title="Check your email">
      <p data-testid="check-email">
        We sent a confirmation link to {email}. Open it to finish creating your account.
      </p>
      <div className="mt-8">
        <ResendEmailButton email={email} />
      </div>
    </AuthLayout>
  );
}

export default function SignupPage() {
  const { session, signUp } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null); // { message, taken }
  const [sentTo, setSentTo] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  if (session) return <Navigate to="/portraits" replace />;
  if (sentTo) return <CheckEmail email={sentTo} />;

  async function handleSubmit(e) {
    e.preventDefault();
    const found = validate(email, password);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const result = await signUp(email.trim(), password);
      setSentTo(result.email);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else if (err.field) setErrors({ [err.field]: err.message });
      if (!err.field || err.error === 'email_taken') {
        setFormError({ message: err.message, taken: err.error === 'email_taken' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="Confirm your email for 8 portraits a day, and keep them all in one place.">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        {formError && (
          <MessageAlert message={formError.message} testId="signup-error">
            {formError.taken && (
              <Link to="/login" className="underline" data-testid="signup-login-link">Log in instead</Link>
            )}
          </MessageAlert>
        )}
        <FormField label="Email" name="email" type="email" autoComplete="email" testId="email-input"
          value={email} onChange={(e) => setEmail(e.target.value)} error={formError?.taken ? undefined : errors.email} />
        <FormField label="Password" name="password" type="password" autoComplete="new-password" testId="password-input"
          placeholder="At least 8 characters"
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <Button type="submit" size="lg" className="h-11" disabled={submitting} data-testid="signup-button">
          {submitting && <Spinner />}
          {submitting ? 'Creating account...' : 'Create account'}
        </Button>
      </form>
      <p className="mt-8 text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link to="/login" className="text-foreground underline" data-testid="go-to-login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
