// Turns database rows into the exact response shapes in docs/api-contract.md.
// user_id and guest_id are never included.
const storage = require('./storage');

const MAX_PORTRAITS = 4; // 1 portrait + 3 regenerations
const iso = (t) => new Date(t).toISOString();
const regenerationsLeft = (count) => Math.max(0, Math.min(3, MAX_PORTRAITS - count));

async function portrait(row) {
  const [image_url, download_url] = await Promise.all([
    storage.signedUrl(row.storage_path),
    storage.signedUrl(row.storage_path, storage.ONE_HOUR, 'petart-portrait.png'),
  ]);
  return {
    id: row.id,
    upload_id: row.upload_id,
    background: row.background,
    image_url,
    download_url,
    width: row.width,
    height: row.height,
    prompt_version: row.prompt_version,
    created_at: iso(row.created_at),
  };
}

async function upload(row, portraitRows) {
  const c = row.dog_check || {};
  return {
    id: row.id,
    image_url: await storage.signedUrl(row.storage_path),
    dog_check: {
      is_dog: c.is_dog,
      dog_count: c.dog_count,
      is_real_photo: c.is_real_photo,
      confidence: c.confidence,
      breed_guess: c.breed_guess,
    },
    regenerations_left: regenerationsLeft(portraitRows.length),
    portraits: await Promise.all(portraitRows.map(portrait)),
    created_at: iso(row.created_at),
  };
}

// `row` is an orders row with its portrait joined as row.portraits ({ id, storage_path }).
async function order(row, { admin = false } = {}) {
  const shaped = {
    order_number: row.order_number,
    status: row.status,
    print_size: row.print_size,
    background: row.background,
    portrait: {
      id: row.portrait_id,
      image_url: await storage.signedUrl(row.portraits.storage_path),
    },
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

module.exports = { portrait, upload, order, regenerationsLeft, MAX_PORTRAITS };
