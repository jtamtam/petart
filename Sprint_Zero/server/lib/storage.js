// Private "petart" bucket helpers. Clients only ever get signed URLs.
// Paths: photos/<id>.jpg, heads/<portrait id>.png, orders/<order number>.png (v1: uploads/, portraits/).
const { supabase } = require('./supabase');

const BUCKET = 'petart';
const ONE_HOUR = 3600;
const SEVEN_DAYS = 7 * 24 * 3600;

async function put(path, buffer, contentType, { upsert = false } = {}) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, { contentType, upsert });
  if (error) throw error;
}

async function get(path) {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

// Removes one path or a list of paths (in batches of 100). Never throws.
async function remove(paths) {
  const list = (Array.isArray(paths) ? paths : [paths]).filter(Boolean);
  for (let i = 0; i < list.length; i += 100) {
    const { error } = await supabase.storage.from(BUCKET).remove(list.slice(i, i + 100));
    if (error) console.error('Could not remove storage files:', error.message);
  }
}

async function signedUrl(path, seconds = ONE_HOUR, downloadName) {
  const options = downloadName ? { download: downloadName } : undefined;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, seconds, options);
  if (error) throw error;
  return data.signedUrl;
}

module.exports = { put, get, remove, signedUrl, ONE_HOUR, SEVEN_DAYS };
