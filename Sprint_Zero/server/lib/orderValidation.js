// Validates the POST /api/orders body. Returns { fields } with dot-path keys (empty if valid)
// and the cleaned values for the database row. A `background` field is ignored: there is no
// colour any more, and v2 orders store background null.
const { isValidEmail } = require('./emailRules');

const PRINT_SIZES = ['12x8', '18x12', '24x16'];

const str = (v) => (typeof v === 'string' ? v.trim() : '');

function validateOrder(body) {
  const b = body || {};
  const customer = b.customer || {};
  const shipping = b.shipping || {};
  const fields = {};

  const name = str(customer.full_name);
  if (name.length < 2 || name.length > 100) fields['customer.full_name'] = 'Full name must be 2–100 characters';

  const email = str(customer.email);
  if (!isValidEmail(email)) fields['customer.email'] = 'Enter a valid email address';

  const required = { line1: 'Address line 1', city: 'City', postal_code: 'Postal code', country: 'Country' };
  for (const [key, label] of Object.entries(required)) {
    const value = str(shipping[key]);
    if (!value) fields[`shipping.${key}`] = `${label} is required`;
    else if (value.length > 120) fields[`shipping.${key}`] = `${label} must be at most 120 characters`;
  }
  if (shipping.line2 != null && typeof shipping.line2 !== 'string') fields['shipping.line2'] = 'Address line 2 must be text';
  else if (str(shipping.line2).length > 120) fields['shipping.line2'] = 'Address line 2 must be at most 120 characters';

  if (!PRINT_SIZES.includes(b.print_size)) fields.print_size = 'Choose a print size: 12 x 8, 18 x 12 or 24 x 16 in';

  const clean = {
    print_size: b.print_size,
    background: null,
    customer_name: name,
    customer_email: email,
    ship_line1: str(shipping.line1),
    ship_line2: str(shipping.line2) || null,
    ship_city: str(shipping.city),
    ship_postal_code: str(shipping.postal_code),
    ship_country: str(shipping.country),
  };
  return { fields, clean };
}

module.exports = { validateOrder, PRINT_SIZES };
