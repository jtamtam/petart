// Hook: the API functions bound to the current session's token.
import { useMemo } from 'react';
import { useSession } from '@/auth/SessionProvider.jsx';
import { createApi } from './client.js';

export function useApi() {
  const { accessToken } = useSession();
  return useMemo(() => createApi(accessToken), [accessToken]);
}
