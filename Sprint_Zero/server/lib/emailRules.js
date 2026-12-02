// Email rules: format, disposable domains, and Gmail alias normalisation.
// normalizeEmail mirrors the SQL function public.normalize_email (migrations/002_v2.sql).
const fs = require('fs');
const path = require('path');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const isValidEmail = (email) => typeof email === 'string' && email.length <= 254 && EMAIL.test(email);

let disposable = null; // loaded on first use
function disposableDomains() {
  if (!disposable) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'data', 'disposable-email-domains.txt'), 'utf8');
    disposable = new Set(text.split('\n').map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#')));
  }
  return disposable;
}

// True if the domain or any parent domain is on the list (x.mailinator.com counts).
function isDisposable(email) {
  const domain = String(email || '').trim().toLowerCase().split('@').pop();
  if (!domain) return false;
  const labels = domain.split('.');
  const list = disposableDomains();
  for (let i = 0; i < labels.length - 1; i++) {
    if (list.has(labels.slice(i).join('.'))) return true;
  }
  return false;
}

// Lowercase; for gmail.com and googlemail.com also drop dots and anything from "+" in the
// local part, and map googlemail.com to gmail.com.
function normalizeEmail(email) {
  const lower = String(email || '').trim().toLowerCase();
  const [local, domain = ''] = lower.split('@');
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return `${local.split('+')[0].replace(/\./g, '')}@gmail.com`;
  }
  return lower;
}

module.exports = { isValidEmail, isDisposable, normalizeEmail };
