// /admin — owner-only list of every order, with "Resend email" for failed ones.
import { useEffect, useState } from 'react';
import { useApi } from '../api/client.js';
import Alert from '../components/Alert.jsx';
import Spinner from '../components/Spinner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { backgroundLabel, formatDate, sizeLabel } from '../components/validation.js';

export default function AdminPage() {
  const api = useApi();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState(null); // { status, message }
  const [resending, setResending] = useState(null);
  const [rowErrors, setRowErrors] = useState({});

  useEffect(() => {
    let active = true;
    api.listAdminOrders()
      .then((d) => active && setOrders(d.orders))
      .catch((err) => active && setError({ status: err.status, message: err.message }));
    return () => { active = false; };
  }, [api]);

  async function resend(orderNumber) {
    setResending(orderNumber);
    setRowErrors((r) => ({ ...r, [orderNumber]: '' }));
    try {
      const { order } = await api.resendOrderEmail(orderNumber);
      setOrders((list) => list.map((o) => (o.order_number === orderNumber ? order : o)));
    } catch (err) {
      setRowErrors((r) => ({ ...r, [orderNumber]: err.message }));
    } finally {
      setResending(null);
    }
  }

  if (error?.status === 403) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center" data-testid="not-authorised">
        <h1 className="text-3xl">Not authorised</h1>
        <p className="mt-3 text-stone">This page is only for the PetArt owner.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-14">
      <p className="eyebrow">Admin</p>
      <h1 className="mt-3 text-4xl tracking-tight">All orders</h1>
      {error && <div className="mt-6"><Alert testId="admin-error">{error.message}</Alert></div>}
      {!error && !orders && <Spinner label="Loading orders..." />}
      {orders && orders.length === 0 && <p className="mt-6 text-stone" data-testid="no-admin-orders">No orders yet.</p>}
      {orders && orders.length > 0 && (
        <div className="card mt-8 overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm" data-testid="admin-orders-table">
            <thead className="border-b border-linen text-stone">
              <tr>
                {['Order', 'Date', 'Customer', 'Email', 'Size', 'Color', 'Status', 'Portrait', ''].map((h) => (
                  <th key={h} className="p-4 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const failed = o.status === 'email_failed';
                return (
                  <tr key={o.order_number} data-testid={`admin-row-${o.order_number}`}
                    className={`border-b border-linen align-top last:border-0 ${failed ? 'bg-accent/5' : ''}`}>
                    <td className="p-4 font-medium">{o.order_number}</td>
                    <td className="p-4">{formatDate(o.created_at)}</td>
                    <td className="p-4">{o.customer.full_name}{o.is_guest && <span className="ml-2 text-xs text-stone">(guest)</span>}</td>
                    <td className="p-4">{o.customer.email}</td>
                    <td className="p-4">{sizeLabel(o.print_size)}</td>
                    <td className="p-4">{backgroundLabel(o.background)}</td>
                    <td className="p-4"><StatusBadge status={o.status} raw /></td>
                    <td className="p-4"><a href={o.portrait.image_url} target="_blank" rel="noreferrer" className="btn-link">Full resolution</a></td>
                    <td className="p-4">
                      {failed && (
                        <button type="button" className="btn-secondary px-4 py-2" disabled={resending === o.order_number}
                          onClick={() => resend(o.order_number)} data-testid={`resend-${o.order_number}`}>
                          {resending === o.order_number ? 'Sending...' : 'Resend email'}
                        </button>
                      )}
                      {rowErrors[o.order_number] && <p className="field-error max-w-[200px]">{rowErrors[o.order_number]}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
