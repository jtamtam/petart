// The checkout form's values, client-side checks (mirroring the API) and request body.
// Keys are the API's dot paths, so server `fields` errors map straight onto inputs.
import { isEmail } from '@/lib/format.js';

export const EMPTY_FORM = {
  'customer.full_name': '',
  'customer.email': '',
  'shipping.line1': '',
  'shipping.line2': '',
  'shipping.city': '',
  'shipping.postal_code': '',
  'shipping.country': '',
  print_size: '12x8',
};

const REQUIRED = {
  'shipping.line1': 'Address line 1',
  'shipping.city': 'City',
  'shipping.postal_code': 'Postal code',
  'shipping.country': 'Country',
};

export function validate(v) {
  const e = {};
  const name = v['customer.full_name'].trim();
  if (!name) e['customer.full_name'] = 'Full name is required';
  else if (name.length < 2 || name.length > 100) e['customer.full_name'] = 'Full name must be 2 to 100 characters';
  if (!isEmail(v['customer.email'])) e['customer.email'] = 'Enter a valid email address';
  for (const [key, label] of Object.entries(REQUIRED)) {
    if (!v[key].trim()) e[key] = `${label} is required`;
    else if (v[key].length > 120) e[key] = `${label} must be at most 120 characters`;
  }
  if (v['shipping.line2'].length > 120) e['shipping.line2'] = 'Address line 2 must be at most 120 characters';
  return e;
}

export const toPayload = (portraitId, v) => ({
  portrait_id: portraitId,
  print_size: v.print_size,
  customer: { full_name: v['customer.full_name'].trim(), email: v['customer.email'].trim() },
  shipping: {
    line1: v['shipping.line1'].trim(),
    line2: v['shipping.line2'].trim(),
    city: v['shipping.city'].trim(),
    postal_code: v['shipping.postal_code'].trim(),
    country: v['shipping.country'].trim(),
  },
});
