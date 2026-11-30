// /orders/:orderNumber — the thank-you page after "Confirm order".
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useApi } from '../api/client.js';
import { useSession } from '../auth/SessionProvider.jsx';
import Alert from '../components/Alert.jsx';
import Spinner from '../components/Spinner.jsx';
import { backgroundLabel, formatDate, sizeLabel } from '../components/validation.js';

export default function OrderConfirmationPage() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const api = useApi();
  const { loading: sessionLoading } = useSession();
  const passed = location.state?.order;
  const [order, setOrder] = useState(passed?.order_number === orderNumber ? passed : null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (order || sessionLoading) return;
    let active = true;
    api.getOrder(orderNumber)
      .then((d) => active && setOrder(d.order))
      .catch((err) => active && setError(err.message));
    return () => { active = false; };
  }, [order, sessionLoading, orderNumber, api]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <Alert testId="order-error">{error}</Alert>
        <Link to="/" className="btn-secondary mt-8">Go home</Link>
      </div>
    );
  }
  if (!order) return <Spinner label="Loading your order..." />;

  const s = order.shipping;
  return (
    <div className="mx-auto max-w-[1000px] px-6 py-20">
      <div className="text-center">
        <p className="eyebrow">Order {order.order_number}</p>
        <h1 className="mt-4 text-4xl tracking-tight md:text-5xl" data-testid="order-confirmed-heading">
          Thank you — your order is confirmed
        </h1>
        <p className="mt-4 text-lg">Order number <strong data-testid="order-number">{order.order_number}</strong></p>
        <p className="mx-auto mt-3 max-w-lg text-stone" data-testid="next-steps">
          The PetArt team will email you at {order.customer.email} about next steps. No payment has been taken.
        </p>
      </div>

      <div className="card mt-14 grid gap-8 p-6 sm:grid-cols-[180px_1fr] sm:p-8">
        <img src={order.portrait.image_url} alt="Your ordered portrait" className="aspect-[2/3] w-full rounded-lg object-cover" />
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-stone">Background</dt><dd className="mt-1">{backgroundLabel(order.background)}</dd></div>
          <div><dt className="text-stone">Print size</dt><dd className="mt-1">{sizeLabel(order.print_size)}</dd></div>
          <div><dt className="text-stone">Name</dt><dd className="mt-1">{order.customer.full_name}</dd></div>
          <div><dt className="text-stone">Date</dt><dd className="mt-1">{formatDate(order.created_at)}</dd></div>
          <div className="sm:col-span-2">
            <dt className="text-stone">Ship to</dt>
            <dd className="mt-1">{[s.line1, s.line2, s.city, s.postal_code, s.country].filter(Boolean).join(', ')}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-10 flex justify-center gap-4">
        <Link to="/create" className="btn-secondary">Create another portrait</Link>
      </div>
    </div>
  );
}
