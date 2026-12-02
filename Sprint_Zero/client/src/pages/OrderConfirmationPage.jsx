// /orders/:orderNumber — "Thank you — your order is confirmed", with the order's own copy of the portrait.
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import MessageAlert from '@/components/MessageAlert.jsx';
import PageLoading from '@/components/PageLoading.jsx';
import PortraitFrame from '@/components/PortraitFrame.jsx';
import { useApi } from '@/api/useApi.js';
import { useSession } from '@/auth/SessionProvider.jsx';
import { sizeLabel } from '@/lib/format.js';

export default function OrderConfirmationPage() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const api = useApi();
  const { loading } = useSession();
  const passed = location.state?.order;
  const [order, setOrder] = useState(passed?.order_number === orderNumber ? passed : null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (order || loading) return undefined;
    let active = true;
    api.getOrder(orderNumber)
      .then((d) => active && setOrder(d.order))
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, [order, loading, orderNumber, api]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-28">
        <MessageAlert message={error.message} testId="order-error" />
      </div>
    );
  }
  if (!order) return <PageLoading label="Loading your order..." />;

  return (
    <div className="mx-auto max-w-4xl px-6 py-12 sm:py-16" data-testid="order-confirmation">
      <h1 className="text-4xl font-medium sm:text-5xl">Thank you — your order is confirmed</h1>
      <p className="mt-4 text-lg">
        Order number <span className="font-semibold" data-testid="order-number">{order.order_number}</span>
      </p>
      {/* file_url is the order's own copy of the portrait, exactly as stored. */}
      <PortraitFrame src={order.file_url} className="mt-10" testId="order-portrait" />
      <dl className="mt-8 grid max-w-md grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Size</dt>
        <dd data-testid="order-size">{sizeLabel(order.print_size)}</dd>
      </dl>
      <p className="mt-8 max-w-xl text-muted-foreground">
        The PetArt team will email you at {order.customer.email} about next steps. There's nothing to pay today.
      </p>
      <Button variant="outline" className="mt-10" asChild>
        <Link to="/portraits">My portraits</Link>
      </Button>
    </div>
  );
}
