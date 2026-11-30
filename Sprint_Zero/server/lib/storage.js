// Private "petart" bucket helpers. Clients only ever get signed URLs.
const { supabase } = require('./supabase');

const BUCKET = 'petart';
const ONE_HOUR = 3600;
const SEVEN_DAYS = 7 * 24 * 3600;

async function put(path, buffer, contentType) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, { contentType, upsert: false });
  if (error) throw error;
}

async function get(path) {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

async function remove(path) {
  await supabase.storage.from(BUCKET).remove([path]);
}

async function signedUrl(path, seconds = ONE_HOUR, downloadName) {
  const options = downloadName ? { download: downloadName } : undefined;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, seconds, options);
  if (error) throw error;
  return data.signedUrl;
}

module.exports = { put, get, remove, signedUrl, ONE_HOUR, SEVEN_DAYS };
