// Starts a portrait from one photo: a fresh Turnstile token, POST /api/portraits, then reset the widget.
// Used by "Create my portrait" and by "Try again". Render <Turnstile ref={turnstile} /> on the page.
import { useCallback, useRef, useState } from 'react';
import { useApi } from '@/api/useApi.js';
import { ApiError } from '@/api/client.js';
import { TURNSTILE_FAILED } from '@/lib/messages.js';

export function useStartPortrait() {
  const api = useApi();
  const turnstile = useRef(null);
  const [starting, setStarting] = useState(false);

  // Resolves with { portrait, usage }; throws ApiError (the API's, or turnstile_failed).
  const start = useCallback(
    async (photoId) => {
      setStarting(true);
      try {
        let token;
        try {
          token = await turnstile.current.getToken();
        } catch {
          throw new ApiError(400, { error: 'turnstile_failed', message: TURNSTILE_FAILED });
        }
        return await api.createPortrait({ photo_id: photoId, turnstile_token: token });
      } finally {
        turnstile.current?.reset();
        setStarting(false);
      }
    },
    [api],
  );

  return { turnstile, start, starting };
}
