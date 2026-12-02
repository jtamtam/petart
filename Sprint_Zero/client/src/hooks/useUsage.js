// GET /api/usage for the current caller, reloaded when the session changes.
import { useCallback, useEffect, useState } from 'react';
import { useApi } from '@/api/useApi.js';
import { useSession } from '@/auth/SessionProvider.jsx';

export function useUsage() {
  const api = useApi();
  const { loading } = useSession();
  const [usage, setUsage] = useState(null);

  const refresh = useCallback(() => {
    api.usage().then((d) => setUsage(d.usage)).catch(() => setUsage(null));
  }, [api]);

  useEffect(() => {
    if (!loading) refresh();
  }, [loading, refresh]);

  return [usage, refresh, setUsage];
}
