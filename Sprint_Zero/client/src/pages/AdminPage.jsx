// /admin — owner only: today's spend against the cap, and every order with "Resend email".
import { useEffect, useState } from 'react';
import MessageAlert from '@/components/MessageAlert.jsx';
import PageLoading from '@/components/PageLoading.jsx';
import SpendPanel from '@/components/admin/SpendPanel.jsx';
import AdminOrdersTable from '@/components/admin/AdminOrdersTable.jsx';
import { useApi } from '@/api/useApi.js';

export default function AdminPage() {
  const api = useApi();
  const [spend, setSpend] = useState(null);
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null);
  const [resending, setResending] = useState(null);
  const [rowErrors, setRowErrors] = useState({});

  useEffect(() => {
    let active = true;
    Promise.all([api.adminSpend(), api.adminOrders()])
      .then(([s, o]) => {
        if (!active) return;
        setSpend(s.spend);
        setOrders(o.orders);
      })
      .catch((err) => active && setError(err));
    return () => {
      active = false;
    };
  }, [api]);

  async function resend(orderNumber) {
    setResending(orderNumber);
    setRowErrors((r) => ({ ...r, [orderNumber]: '' }));
    try {
      const { order } = await api.adminResendEmail(orderNumber);
      setOrders((list) => list.map((o) => (o.order_number === orderNumber ? order : o)));
    } catch (err) {
      setRowErrors((r) => ({ ...r, [orderNumber]: err.message }));
    } finally {
      setResending(null);
    }
  }

  if (error?.status === 403) {
    return (
      <div className="mx-auto max-w-xl px-6 py-28" data-testid="not-authorised">
        <h1 className="text-4xl font-medium">Not authorised</h1>
        <p className="mt-4 text-muted-foreground">This page is only for the PetArt owner.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
      <h1 className="text-4xl font-medium sm:text-5xl">Admin</h1>
      {error && <MessageAlert message={error.message} className="mt-8" testId="admin-error" />}
      {!error && !orders && <PageLoading label="Loading..." />}
      {spend && <div className="mt-10 max-w-xl"><SpendPanel spend={spend} /></div>}
      {orders && (
        <section className="mt-16">
          <h2 className="text-2xl font-medium">Orders</h2>
          {orders.length === 0 ? (
            <p className="mt-6 text-muted-foreground" data-testid="no-admin-orders">No orders yet.</p>
          ) : (
            <div className="mt-6 overflow-x-auto">
              <AdminOrdersTable orders={orders} resending={resending} rowErrors={rowErrors} onResend={resend} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
