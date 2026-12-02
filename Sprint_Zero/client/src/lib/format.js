// Small display helpers shared by several pages.
export const PRINT_SIZES = [
  { value: '12x8', label: '12 x 8 in' },
  { value: '18x12', label: '18 x 12 in' },
  { value: '24x16', label: '24 x 16 in' },
];

// v1 orders keep their old sizes ("8x10"), shown in the same style.
export const sizeLabel = (value) =>
  PRINT_SIZES.find((s) => s.value === value)?.label || `${String(value).replace('x', ' x ')} in`;

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export const formatUsd = (n) => `$${Number(n || 0).toFixed(2)}`;

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim());

// "Expires in 5 days" for guest portraits; null when it never expires.
export function expiresIn(iso) {
  if (!iso) return null;
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return 'Expires today';
  return `Expires in ${days} day${days === 1 ? '' : 's'}`;
}

// "12 minutes ago", for the admin cross-check timestamp.
export function timeAgo(iso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  return `${h} hour${h === 1 ? '' : 's'} ago`;
}
