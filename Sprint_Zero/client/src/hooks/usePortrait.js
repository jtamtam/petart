// Loads one portrait and polls it every 3 seconds while it's generating. Stops on unmount.
// A network blip or server error while polling just tries again on the next tick.
import { useEffect, useState } from 'react';
import { useApi } from '@/api/useApi.js';
import { useSession } from '@/auth/SessionProvider.jsx';

const POLL_MS = 3000;

export function usePortrait(id) {
  const api = useApi();
  const { loading } = useSession();
  const [portrait, setPortrait] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (loading) return undefined;
    let active = true;
    let timer = null;
    let seen = false;
    setPortrait(null);
    setError(null);

    const load = () =>
      api
        .getPortrait(id)
        .then(({ portrait: next }) => {
          if (!active) return;
          seen = true;
          setPortrait(next);
          if (next.status === 'generating') timer = setTimeout(load, POLL_MS);
        })
        .catch((err) => {
          if (!active) return;
          const temporary = err.status === 0 || err.status >= 500;
          if (seen && temporary) timer = setTimeout(load, POLL_MS);
          else setError(err);
        });

    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, api, loading]);

  return { portrait, error };
}
