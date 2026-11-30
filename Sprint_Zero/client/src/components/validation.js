// Client-side checks that mirror the API's rules. The server stays authoritative.
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v).trim());

export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BYTES = 15 * 1024 * 1024;
export const MIN_SIDE = 512;

export const BACKGROUNDS = [
  { value: 'black', label: 'Black', swatch: '#141414' },
  { value: 'white', label: 'White', swatch: '#f7f5f0' },
  { value: 'red', label: 'Red', swatch: '#8e1c1c' },
  { value: 'green', label: 'Green', swatch: '#1f4a32' },
  { value: 'blue', label: 'Blue', swatch: '#1e3561' },
];

export const PRINT_SIZES = [
  { value: '8x10', label: '8x10"' },
  { value: '12x16', label: '12x16"' },
  { value: '18x24', label: '18x24"' },
];

export const backgroundLabel = (v) => BACKGROUNDS.find((b) => b.value === v)?.label || v;
export const sizeLabel = (v) => PRINT_SIZES.find((s) => s.value === v)?.label || v;
export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

// Resolves the image's shortest side, or null if the browser can't decode it.
export function shortestSide(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve(Math.min(img.naturalWidth, img.naturalHeight)); URL.revokeObjectURL(url); };
    img.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
    img.src = url;
  });
}
