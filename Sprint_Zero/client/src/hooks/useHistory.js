// "My portraits" and "My orders" for the current caller. Polls while a portrait is generating.
import { useEffect, useState } from 'react';
import { useApi } from '@/api/useApi.js';
import { useSession } from '@/auth/SessionProvider.jsx';

const POLL_MS = 3000;

export function useHistory() {
  const api = useApi();
  const { loading } = useSession();
  const [data, setData] = useState(null); // { portraits, guestDays, orders }
  const [error, setError] = useState(null);

  useEffect(() => {
    if (loading) return undefined;
    let active = true;
    let timer = null;
    setData(null);
    setError(null);

    const load = () =>
      Promise.all([api.listPortraits(), api.listOrders()])
        .then(([p, o]) => {
          if (!active) return;
          setData({ portraits: p.portraits, guestDays: p.guest_history_days, orders: o.orders });
          if (p.portraits.some((x) => x.status === 'generating')) timer = setTimeout(load, POLL_MS);
        })
        .catch((err) => active && setError(err));

    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, loading]);

  return { data, error };
}
