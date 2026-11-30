import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from './SessionProvider.jsx';
import AuthLayout from './AuthLayout.jsx';
import Field from '../components/Field.jsx';
import Alert from '../components/Alert.jsx';
import { isEmail } from '../components/validation.js';

function friendlyError(err) {
  if (/invalid login credentials/i.test(err?.message || '')) return 'Incorrect email or password';
  if (/email not confirmed/i.test(err?.message || '')) return 'Please confirm your email before logging in.';
  return err?.message || 'Something went wrong. Please try again.';
}

export default function LoginPage() {
  const { session, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/account';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (session && !submitting) return <Navigate to={from} replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!isEmail(email)) next.email = 'Enter a valid email address';
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setFormError(friendlyError(err));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Log in to see your portraits and orders.">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <Alert testId="login-error">{formError}</Alert>
        <Field label="Email" name="email" type="email" autoComplete="email" testId="email-input"
          value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <Field label="Password" name="password" type="password" autoComplete="current-password" testId="password-input"
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
        <button type="submit" className="btn-primary w-full" disabled={submitting} data-testid="login-button">
          {submitting ? 'Logging in...' : 'Log in'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-stone">
        New to PetArt?{' '}
        <Link to="/signup" state={location.state} className="btn-link" data-testid="go-to-signup">Create an account</Link>
      </p>
    </AuthLayout>
  );
}
