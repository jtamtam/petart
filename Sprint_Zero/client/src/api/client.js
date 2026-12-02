// Every call to the PetArt API goes through this file.
// Every request sends X-Guest-Id; signed-in requests also send "Authorization: Bearer <token>".
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const GUEST_KEY = 'petart_guest_id';

// The browser's guest id (a UUID v4), made once and kept until log-out.
export function getGuestId() {
  let id = localStorage.getItem(GUEST_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(GUEST_KEY, id);
  }
  return id;
}

// After log-out the browser starts over as a new guest.
export function resetGuestId() {
  const id = crypto.randomUUID();
  localStorage.setItem(GUEST_KEY, id);
  return id;
}

const ERROR_KEYS = ['reason', 'tip', 'tier', 'limit', 'retry_after_seconds', 'fields', 'field'];

// Carries the server's error body: { error, message } plus any optional keys.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || 'Something went wrong. Please try again.');
    this.status = status;
    this.error = body?.error || 'unknown_error';
    for (const key of ERROR_KEYS) this[key] = body?.[key] ?? null;
  }
}

const NETWORK_ERROR = { error: 'network_error', message: "We couldn't reach PetArt. Check your connection and try again." };

async function send(token, path, { method = 'GET', json, formData } = {}) {
  const headers = { 'X-Guest-Id': getGuestId() };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (formData) {
    body = formData; // the browser sets the multipart boundary itself
  }
  try {
    return await fetch(`${API_URL}${path}`, { method, headers, body });
  } catch {
    throw new ApiError(0, NETWORK_ERROR);
  }
}

async function request(token, path, options) {
  const res = await send(token, path, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// Fetches the PNG with our headers, then saves it under the server's file name.
async function download(token, path, fallbackName) {
  const res = await send(token, path);
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  const blob = await res.blob();
  const match = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') || '');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = match ? match[1] : fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const enc = encodeURIComponent;

// All API functions, bound to one access token (null for guests).
export function createApi(token) {
  const call = (path, options) => request(token, path, options);
  return {
    signup: (email, password) => call('/api/auth/signup', { method: 'POST', json: { email, password } }),
    me: () => call('/api/me'),
    claim: () => call('/api/me/claim', { method: 'POST' }),
    usage: () => call('/api/usage'),

    uploadPhoto: (file) => {
      const formData = new FormData();
      formData.append('photo', file);
      return call('/api/photos', { method: 'POST', formData });
    },
    getPhoto: (id) => call(`/api/photos/${enc(id)}`),

    createPortrait: ({ photo_id, turnstile_token }) =>
      call('/api/portraits', { method: 'POST', json: { photo_id, turnstile_token } }),
    listPortraits: () => call('/api/portraits'),
    getPortrait: (id) => call(`/api/portraits/${enc(id)}`),
    downloadPortrait: (id) => download(token, `/api/portraits/${enc(id)}/download`, 'petart-portrait.png'),

    createOrder: (payload) => call('/api/orders', { method: 'POST', json: payload }),
    listOrders: () => call('/api/orders'),
    getOrder: (orderNumber) => call(`/api/orders/${enc(orderNumber)}`),

    adminOrders: () => call('/api/admin/orders'),
    adminResendEmail: (orderNumber) => call(`/api/admin/orders/${enc(orderNumber)}/resend-email`, { method: 'POST' }),
    adminSpend: () => call('/api/admin/spend'),
  };
}
