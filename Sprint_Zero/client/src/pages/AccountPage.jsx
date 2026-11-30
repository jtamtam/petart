// /account — signed-in customers' portraits and orders.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../api/client.js';
import Alert from '../components/Alert.jsx';
import Spinner from '../components/Spinner.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { backgroundLabel, formatDate, sizeLabel } from '../components/validation.js';

export default function AccountPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [portraits, setPortraits] = useState(null);
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.listPortraits(), api.listOrders()])
      .then(([p, o]) => { if (active) { setPortraits(p.portraits); setOrders(o.orders); } })
      .catch((err) => active && setError(err.message));
    return () => { active = false; };
  }, [api]);

  const open = portraits?.find((p) => p.id === openId);

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-14">
      <h1 className="text-4xl tracking-tight">My portraits</h1>
      {error && <div className="mt-6"><Alert testId="account-error">{error}</Alert></div>}
      {!error && !portraits && <Spinner label="Loading your portraits..." />}

      {portraits && portraits.length === 0 && (
        <div className="card mt-8 p-12 text-center" data-testid="no-portraits">
          <p className="font-serif text-2xl">No portraits yet</p>
          <p className="mt-2 text-stone">Upload a photo of your dog to paint your first one.</p>
          <Link to="/create" className="btn-primary mt-6" data-testid="create-first-portrait">Create your first portrait</Link>
        </div>
      )}

      {portraits && portraits.length > 0 && (
        <div className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5" data-testid="portrait-grid">
          {portraits.map((p) => (
            <button key={p.id} type="button" onClick={() => setOpenId(p.id === openId ? null : p.id)}
              className={`overflow-hidden rounded-lg border-2 text-left transition ${p.id === openId ? 'border-ink' : 'border-transparent hover:border-linen'}`}
              data-testid="account-portrait">
              <img src={p.image_url} alt={`Portrait on ${backgroundLabel(p.background)}`} className="aspect-[2/3] w-full object-cover" />
              <span className="block px-2 py-2 text-xs text-stone">{backgroundLabel(p.background)} · {formatDate(p.created_at)}</span>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div className="card mt-8 flex flex-col gap-6 p-6 sm:flex-row sm:items-center" data-testid="portrait-detail">
          <img src={open.image_url} alt="Selected portrait" className="w-48 rounded-lg" />
          <div className="space-y-4">
            <p className="font-serif text-2xl">{backgroundLabel(open.background)} background</p>
            <p className="text-sm text-stone">Created {formatDate(open.created_at)}</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn-primary" onClick={() => navigate(`/checkout/${open.id}`)} data-testid="order-portrait-button">
                Order this portrait
              </button>
              <a href={open.download_url} download="petart-portrait.png" className="btn-secondary">Download preview</a>
            </div>
          </div>
        </div>
      )}

      <h2 className="mt-20 text-3xl tracking-tight">My orders</h2>
      {orders && orders.length === 0 && <p className="mt-4 text-stone" data-testid="no-orders">No orders yet.</p>}
      {orders && orders.length > 0 && (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="orders-table">
            <thead className="border-b border-linen text-stone">
              <tr><th className="p-4 font-medium">Order</th><th className="p-4 font-medium">Date</th><th className="p-4 font-medium">Size</th><th className="p-4 font-medium">Status</th></tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.order_number} className="border-b border-linen last:border-0">
                  <td className="p-4"><Link to={`/orders/${o.order_number}`} className="btn-link">{o.order_number}</Link></td>
                  <td className="p-4">{formatDate(o.created_at)}</td>
                  <td className="p-4">{sizeLabel(o.print_size)}</td>
                  <td className="p-4"><StatusBadge status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
