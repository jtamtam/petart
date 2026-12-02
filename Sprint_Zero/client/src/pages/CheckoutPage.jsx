// /checkout/:portraitId — size, name, email and address, then "Confirm order". No payment, no colour.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import FormField from '@/components/FormField.jsx';
import MessageAlert from '@/components/MessageAlert.jsx';
import PageLoading from '@/components/PageLoading.jsx';
import PortraitFrame from '@/components/PortraitFrame.jsx';
import PrintSizeSelect from '@/components/checkout/PrintSizeSelect.jsx';
import { EMPTY_FORM, toPayload, validate } from '@/components/checkout/checkoutForm.js';
import { useApi } from '@/api/useApi.js';
import { useSession } from '@/auth/SessionProvider.jsx';
import { sizeLabel } from '@/lib/format.js';

export default function CheckoutPage() {
  const { portraitId } = useParams();
  const api = useApi();
  const navigate = useNavigate();
  const { user, loading } = useSession();

  const [portrait, setPortrait] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [values, setValues] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (loading) return undefined;
    let active = true;
    api.getPortrait(portraitId)
      .then((d) => active && setPortrait(d.portrait))
      .catch((err) => active && setLoadError(err));
    return () => {
      active = false;
    };
  }, [loading, portraitId, api]);

  // Prefill the account email, unless the customer has typed one already.
  useEffect(() => {
    if (user?.email) setValues((v) => (v['customer.email'] ? v : { ...v, 'customer.email': user.email }));
  }, [user]);

  const setValue = (key, value) => {
    setValues((v) => ({ ...v, [key]: value }));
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
      else if (err.field) setErrors({ [err.field]: err.message });
      setFormError(err.message); // the inputs stay as typed, so the customer can retry
      setSubmitting(false);
    }
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-6 py-28" data-testid="checkout-load-error">
        <MessageAlert message={loadError.message} />
        <Button className="mt-8" asChild><Link to="/create">Create a portrait</Link></Button>
      </div>
    );
  }
  if (!portrait) return <PageLoading label="Loading your portrait..." />;
  if (portrait.status !== 'ready') {
    return (
      <div className="mx-auto max-w-xl px-6 py-28" data-testid="checkout-not-ready">
        <MessageAlert message="This portrait isn't ready yet." />
        <Button className="mt-8" asChild><Link to={`/portraits/${portrait.id}`}>Back to the portrait</Link></Button>
      </div>
    );
  }

  const field = (key, label, props = {}) => (
    <FormField label={label} name={key} id={key} testId={`input-${key.split('.').pop()}`} value={values[key]}
      onChange={(e) => setValue(key, e.target.value)} error={errors[key]} disabled={submitting} {...props} />
  );

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
      <h1 className="text-4xl font-medium sm:text-5xl">Order your print</h1>
      <p className="mt-3 text-muted-foreground">No payment today. The PetArt team will email you about next steps.</p>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_24rem]">
        <aside className="flex flex-col gap-5 lg:order-2" data-testid="order-summary">
          <PortraitFrame src={portrait.image_url} />
          <p className="text-sm" data-testid="summary-size">Print size: {sizeLabel(values.print_size)}</p>
        </aside>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-10">
          <MessageAlert message={formError} testId="checkout-error" />
          <FieldGroup>
            <PrintSizeSelect value={values.print_size} onChange={(v) => setValue('print_size', v)} error={errors.print_size} disabled={submitting} />
          </FieldGroup>
          <FieldGroup>
            <h2 className="text-xl font-medium">Your details</h2>
            {field('customer.full_name', 'Full name', { autoComplete: 'name' })}
            {field('customer.email', 'Email', { type: 'email', autoComplete: 'email' })}
          </FieldGroup>
          <FieldGroup>
            <h2 className="text-xl font-medium">Shipping address</h2>
            {field('shipping.line1', 'Address line 1', { autoComplete: 'address-line1' })}
            {field('shipping.line2', 'Address line 2 (optional)', { autoComplete: 'address-line2' })}
            <div className="grid gap-5 sm:grid-cols-2">
              {field('shipping.city', 'City', { autoComplete: 'address-level2' })}
              {field('shipping.postal_code', 'Postal code', { autoComplete: 'postal-code' })}
            </div>
            {field('shipping.country', 'Country', { autoComplete: 'country-name' })}
          </FieldGroup>
          <Button type="submit" size="lg" className="h-12 text-base" disabled={submitting} data-testid="confirm-order-button">
            {submitting && <Spinner />}
            {submitting ? 'Confirming...' : 'Confirm order'}
          </Button>
        </form>
      </div>
    </div>
  );
}
