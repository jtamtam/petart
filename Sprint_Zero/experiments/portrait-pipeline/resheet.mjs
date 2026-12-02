// Re-run the free steps (registration + contact sheet) on heads that were already generated.
// Usage: node resheet.mjs <sheet.jpg> <eyeLine> <dir>...   (each dir holds head.png + landmarks-gpt-5.5.json)
import fs from 'node:fs';
import path from 'node:path';
import { register, measure, contactSheet } from './lib.mjs';
const [out, eyeArg, ...dirs] = process.argv.slice(2);
const pct = (v) => (v * 100).toFixed(0) + '%';
const rows = [];
for (const dir of dirs) {
  const lm = JSON.parse(fs.readFileSync(path.join(dir, 'landmarks-gpt-5.5.json'), 'utf8'));
  const reg = await register(fs.readFileSync(path.join(dir, 'head.png')), lm, { eyeLine: Number(eyeArg) });
  fs.writeFileSync(path.join(dir, 'final.png'), reg.png);
  const f = await measure(reg.png);
  console.log(`${path.basename(dir).padEnd(10)} scale ${reg.scale.toFixed(2)} tilt ${reg.angle.toFixed(1)}deg | ${reg.rule} | lips ${pct(reg.lipAt)} | width ${pct(f.right - f.left)} top ${pct(f.top)} | gap ${reg.bottomGapPx}px`);
  rows.push({ label: `${path.basename(dir).split('-')[0]}\neyes ${pct(Number(eyeArg))}, lips ${pct(reg.lipAt)}\nwidth ${pct(f.right - f.left)}`, png: reg.png });
}
console.log('sheet:', await contactSheet(rows, out));
