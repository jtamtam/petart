// Turns database rows into the exact response shapes in docs/api-contract.md.
// user_id and guest_id are never included, and nothing a model wrote is ever returned.
const { supabase } = require('./supabase');
const storage = require('./storage');
const { scopeToCaller, GUEST_DAYS } = require('./auth');
const { photoTipFor } = require('./photoTips');
const { stepOf } = require('./portraitJob');

const iso = (t) => new Date(t).toISOString();

async function photo(row) {
  return {
    id: row.id,
    image_url: await storage.signedUrl(row.storage_path),
    width: row.width,
    height: row.height,
    status: 'accepted',
    created_at: iso(row.created_at),
  };
}

// For a list of v2 portrait rows: which photos the caller can still load, and which are ordered.
async function portraitFacts(rows, caller) {
  const photoIds = [...new Set(rows.map((r) => r.photo_id).filter(Boolean))];
  const portraitIds = rows.map((r) => r.id);
  const [photos, orders] = await Promise.all([
    photoIds.length ? scopeToCaller(supabase.from('photos').select('id').in('id', photoIds), caller) : { data: [] },
    portraitIds.length ? supabase.from('orders').select('portrait_id').in('portrait_id', portraitIds) : { data: [] },
  ]);
  if (photos.error) throw new Error(photos.error.message);
  if (orders.error) throw new Error(orders.error.message);
  return {
    availablePhotos: new Set(photos.data.map((p) => p.id)),
    orderedPortraits: new Set(orders.data.map((o) => o.portrait_id)),
  };
}

// photo_tip is worked out here, at read time, from the generator's metadata (lib/photoTips.js).
async function portrait(row, caller, facts) {
  const f = facts || await portraitFacts([row], caller);
  const ready = row.status === 'ready' && Boolean(row.head_path);
  const ordered = f.orderedPortraits.has(row.id);
  const expires = caller.type === 'guest' && !ordered
    ? iso(new Date(row.created_at).getTime() + GUEST_DAYS * 86400 * 1000)
    : null;
  return {
    id: row.id,
    status: row.status,
    image_url: ready ? await storage.signedUrl(row.head_path) : null,
    width: ready ? row.width : null,
    height: ready ? row.height : null,
    photo_id: row.photo_id,
    photo_available: f.availablePhotos.has(row.photo_id),
    ordered,
    failure: row.status === 'failed' ? 'generation_failed' : null,
    photo_tip: ready ? photoTipFor(row.metadata) : null,
    step: row.status === 'generating' ? stepOf(row.id) : null,
    created_at: iso(row.created_at),
    expires_at: expires,
  };
}

async function portraits(rows, caller) {
  const facts = await portraitFacts(rows, caller);
  return Promise.all(rows.map((row) => portrait(row, caller, facts)));
}

// `row` is an orders row with its portrait joined as row.portraits (see ORDER_SELECT).
// v2 orders link their own copy of the portrait; v1 orders link the v1 painted image.
// There is no colour: a stored `background` (v1, and test orders of 2026-12-01) is not returned.
async function order(row, { admin = false } = {}) {
  const filePath = row.file_path || (row.portraits && row.portraits.storage_path);
  const shaped = {
    order_number: row.order_number,
    status: row.status,
    print_size: row.print_size,
    portrait_id: row.portrait_id,
    file_url: filePath ? await storage.signedUrl(filePath) : null,
    customer: { full_name: row.customer_name, email: row.customer_email },
    shipping: {
      line1: row.ship_line1,
      line2: row.ship_line2 || '',
      city: row.ship_city,
      postal_code: row.ship_postal_code,
      country: row.ship_country,
    },
  };
  if (admin) shaped.is_guest = !row.user_id;
  shaped.created_at = iso(row.created_at);
  return shaped;
}

module.exports = { photo, portrait, portraits, order };
