// Every call to the PetArt API goes through this file.
// Signed in: sends "Authorization: Bearer <token>". Guest: sends "X-Guest-Id".
import { useMemo } from 'react';
import { useSession } from '../auth/SessionProvider.jsx';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const GUEST_KEY = 'petart_guest_id';

// Created once per browser and kept forever, so guest uploads stay reachable.
export function getGuestId() {
  let id = localStorage.getItem(GUEST_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(GUEST_KEY, id);
  }
  return id;
}

// Error carrying the server's { error, message, field(s), retry_after_seconds }.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || 'Something went wrong. Please try again.');
    this.status = status;
    this.code = body?.error || 'unknown_error';
    this.fields = body?.fields || null;
    this.field = body?.field || null;
  }
}

async function request(token, path, { method = 'GET', json, formData } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  else headers['X-Guest-Id'] = getGuestId();

  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (formData) {
    body = formData; // the browser sets the multipart boundary itself
  }

  let res;
  try {
    // No timeout on purpose: portrait generation can take ~90 seconds.
    res = await fetch(`${API_URL}${path}`, { method, headers, body });
  } catch {
    throw new ApiError(0, { error: 'network_error', message: "We couldn't reach PetArt. Check your connection and try again." });
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// Raw helper for the session provider (which can't use the hook below).
export const fetchMe = (token) => request(token, '/api/me');

// Hook: API functions bound to the current session token.
export function useApi() {
  const { accessToken } = useSession();
  return useMemo(() => {
    const call = (path, opts) => request(accessToken, path, opts);
    return {
      createUpload: (file) => {
        const fd = new FormData();
        fd.append('photo', file);
        return call('/api/uploads', { method: 'POST', formData: fd });
      },
      getUpload: (id) => call(`/api/uploads/${encodeURIComponent(id)}`),
      createPortrait: (uploadId, background) =>
        call(`/api/uploads/${encodeURIComponent(uploadId)}/portraits`, { method: 'POST', json: { background } }),
      listPortraits: () => call('/api/portraits'),
      getPortrait: (id) => call(`/api/portraits/${encodeURIComponent(id)}`),
      createOrder: (payload) => call('/api/orders', { method: 'POST', json: payload }),
      listOrders: () => call('/api/orders'),
      getOrder: (orderNumber) => call(`/api/orders/${encodeURIComponent(orderNumber)}`),
      listAdminOrders: () => call('/api/admin/orders'),
      resendOrderEmail: (orderNumber) =>
        call(`/api/admin/orders/${encodeURIComponent(orderNumber)}/resend-email`, { method: 'POST' }),
    };
  }, [accessToken]);
}
