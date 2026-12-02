// Refreshes server/data/disposable-email-domains.txt from the CC0 list at
// https://github.com/disposable-email-domains/disposable-email-domains
// Run with `npm run update-disposable`, review the diff, and commit it.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const SOURCE = 'https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf';
const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(here, '..', 'data', 'disposable-email-domains.txt');

const res = await fetch(SOURCE, { headers: { 'User-Agent': 'PetArt-disposable-update/1.0' } });
if (!res.ok) {
  console.error(`Download failed: HTTP ${res.status}`);
  process.exit(1);
}

const domains = [...new Set((await res.text())
  .split('\n')
  .map((line) => line.trim().toLowerCase())
  .filter((line) => line && !line.startsWith('#')))]
  .sort();

if (domains.length < 1000) {
  console.error(`Only ${domains.length} domains downloaded, which looks wrong. The file was not changed.`);
  process.exit(1);
}

const header = [
  '# Disposable email domains, one per line. Lines starting with # are ignored.',
  '# Source: https://github.com/disposable-email-domains/disposable-email-domains (CC0 1.0, public domain)',
  `# Downloaded: ${new Date().toISOString().slice(0, 10)} by scripts/update-disposable.mjs`,
];
fs.writeFileSync(target, `${header.join('\n')}\n${domains.join('\n')}\n`);
console.log(`Wrote ${domains.length} domains to data/disposable-email-domains.txt`);
