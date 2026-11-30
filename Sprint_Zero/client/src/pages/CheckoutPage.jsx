// /checkout/:portraitId — order summary plus the customer + shipping form. No payment.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../api/client.js';
import { useSession } from '../auth/SessionProvider.jsx';
import Field from '../components/Field.jsx';
import Alert from '../components/Alert.jsx';
import Spinner from '../components/Spinner.jsx';
import { PRINT_SIZES, backgroundLabel, isEmail, sizeLabel } from '../components/validation.js';

// Form keys are the API's dot paths, so server `fields` errors map straight onto inputs.
const EMPTY = {
  'customer.full_name': '', 'customer.email': '',
  'shipping.line1': '', 'shipping.line2': '', 'shipping.city': '',
  'shipping.postal_code': '', 'shipping.country': '', print_size: '8x10',
};

function validate(v) {
  const e = {};
  const name = v['customer.full_name'].trim();
  if (!name) e['customer.full_name'] = 'Full name is required';
  else if (name.length < 2 || name.length > 100) e['customer.full_name'] = 'Full name must be 2–100 characters';
  if (!isEmail(v['customer.email'])) e['customer.email'] = 'Enter a valid email address';
  const required = { 'shipping.line1': 'Address line 1', 'shipping.city': 'City', 'shipping.postal_code': 'Postal code', 'shipping.country': 'Country' };
  for (const [key, label] of Object.entries(required)) {
    if (!v[key].trim()) e[key] = `${label} is required`;
    else if (v[key].length > 120) e[key] = `${label} must be at most 120 characters`;
  }
  if (v['shipping.line2'].length > 120) e['shipping.line2'] = 'Address line 2 must be at most 120 characters';
  if (!PRINT_SIZES.some((s) => s.value === v.print_size)) e.print_size = 'Choose a print size';
  return e;
}

const toPayload = (portraitId, v) => ({
  portrait_id: portraitId,
  print_size: v.print_size,
  customer: { full_name: v['customer.full_name'].trim(), email: v['customer.email'].trim() },
  shipping: {
    line1: v['shipping.line1'].trim(), line2: v['shipping.line2'].trim(), city: v['shipping.city'].trim(),
    postal_code: v['shipping.postal_code'].trim(), country: v['shipping.country'].trim(),
  },
});

export default function CheckoutPage() {
  const { portraitId } = useParams();
  const api = useApi();
  const { user, loading: sessionLoading } = useSession();
  const navigate = useNavigate();

  const [portrait, setPortrait] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (sessionLoading) return;
    let active = true;
    setLoadError('');
    api.getPortrait(portraitId)
      .then((d) => active && setPortrait(d.portrait))
      .catch((err) => active && setLoadError(err.message));
    return () => { active = false; };
  }, [sessionLoading, portraitId, api]);

  // Prefill the email for signed-in customers (only if the field is still empty).
  useEffect(() => {
    if (user?.email) setValues((v) => (v['customer.email'] ? v : { ...v, 'customer.email': user.email }));
  }, [user]);

  const set = (key) => (e) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const { order } = await api.createOrder(toPayload(portraitId, values));
      navigate(`/orders/${order.order_number}`, { state: { order } });
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      setFormError(err.message); // inputs are kept so the customer can retry
      setSubmitting(false);
    }
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <Alert testId="checkout-load-error">{loadError}</Alert>
        <p className="mt-4 text-sm text-stone">If you signed in after creating it, the portrait stays with your guest session — create a new one while signed in.</p>
        <Link to="/create" className="btn-primary mt-8">Create a portrait</Link>
      </div>
    );
  }
  if (!portrait) return <Spinner label="Loading your portrait..." />;

  const input = (key, label, props = {}) => (
    <Field label={label} name={key} testId={`input-${key.split('.').pop()}`}
      value={values[key]} onChange={set(key)} error={errors[key]} disabled={submitting} {...props} />
  );

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-14">
      <p className="eyebrow">Checkout</p>
      <h1 className="mt-3 text-4xl tracking-tight">Confirm your order</h1>
      <p className="mt-3 text-stone">No payment today — the PetArt team will email you about next steps.</p>

      <div className="mt-12 grid gap-10 lg:grid-cols-12">
        <aside className="lg:order-2 lg:col-span-4">
          <div className="card p-6" data-testid="order-summary">
            <h2 className="text-xl">Order summary</h2>
            <img src={portrait.image_url} alt="Your portrait" className="mt-5 aspect-[2/3] w-full rounded-lg object-cover" data-testid="summary-thumbnail" />
            <dl className="mt-5 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-stone">Style</dt><dd>Classical oil portrait</dd></div>
              <div className="flex justify-between"><dt className="text-stone">Background</dt><dd data-testid="summary-background">{backgroundLabel(portrait.background)}</dd></div>
              <div className="flex justify-between"><dt className="text-stone">Print size</dt><dd data-testid="summary-size">{sizeLabel(values.print_size)}</dd></div>
            </dl>
          </div>
        </aside>

        <form onSubmit={handleSubmit} noValidate className="card space-y-8 p-6 sm:p-8 lg:col-span-8">
          <Alert testId="checkout-error">{formError}</Alert>
          <section className="space-y-5">
            <h2 className="text-xl">Your details</h2>
            {input('customer.full_name', 'Full name', { autoComplete: 'name' })}
            {input('customer.email', 'Email', { type: 'email', autoComplete: 'email' })}
          </section>
          <section className="space-y-5">
            <h2 className="text-xl">Shipping address</h2>
            {input('shipping.line1', 'Address line 1', { autoComplete: 'address-line1' })}
            {input('shipping.line2', 'Address line 2 (optional)', { autoComplete: 'address-line2' })}
            <div className="grid gap-5 sm:grid-cols-2">
              {input('shipping.city', 'City', { autoComplete: 'address-level2' })}
              {input('shipping.postal_code', 'Postal code', { autoComplete: 'postal-code' })}
            </div>
            {input('shipping.country', 'Country', { autoComplete: 'country-name' })}
          </section>
          <section>
            <Field label="Print size" name="print_size" error={errors.print_size}>
              <select id="print_size" name="print_size" data-testid="input-print_size" className="field-input"
                value={values.print_size} onChange={set('print_size')} disabled={submitting}>
                {PRINT_SIZES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
          </section>
          <button type="submit" className="btn-primary w-full py-4 text-base" disabled={submitting} data-testid="confirm-order-button">
            {submitting ? 'Confirming...' : 'Confirm order'}
          </button>
        </form>
      </div>
    </div>
  );
}
