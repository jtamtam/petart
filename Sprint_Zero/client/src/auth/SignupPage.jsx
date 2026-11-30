import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useSession } from './SessionProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import Field from '../components/Field.jsx';
import Alert from '../components/Alert.jsx';
import { isEmail } from '../components/validation.js';

const isDuplicate = (err) =>
  err?.code === 'user_already_exists' || /already (registered|exists)/i.test(err?.message || '');

export default function SignupPage() {
  const { session, signUp } = useSession();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (session && !submitting) return <Navigate to="/create" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!isEmail(email)) next.email = 'Enter a valid email address';
    if (password.length < 8) next.password = 'Password must be at least 8 characters';
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const data = await signUp(email.trim(), password);
      // With "Confirm email" on, Supabase hides duplicates as a user with no identities.
      if (data.user && data.user.identities?.length === 0) throw { code: 'user_already_exists' };
      if (!data.session) { setCheckEmail(true); setSubmitting(false); return; }
      navigate('/create', { replace: true });
    } catch (err) {
      setFormError(isDuplicate(err) ? 'duplicate' : err?.message || 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  if (checkEmail) {
    return (
      <AuthLayout title="Almost there">
        <Alert kind="info" testId="check-email">Check your email to confirm your account</Alert>
        <p className="mt-6 text-sm text-stone">Once confirmed, <Link to="/login" className="btn-link">log in</Link> to continue.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="Keep your portraits and orders in one place.">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {formError && (
          <Alert testId="signup-error">
            {formError === 'duplicate'
              ? <>An account with this email already exists. <Link to="/login" className="underline">Log in instead</Link></>
              : formError}
          </Alert>
        )}
        <Field label="Email" name="email" type="email" autoComplete="email" testId="email-input"
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <Field label="Password" name="password" type="password" autoComplete="new-password" testId="password-input"
          placeholder="At least 8 characters"
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <button type="submit" className="btn-primary w-full" disabled={submitting} data-testid="signup-button">
          {submitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-stone">
        Already have an account?{' '}
        <Link to="/login" className="btn-link" data-testid="go-to-login">Log in</Link>
      </p>
    </AuthLayout>
  );
}
