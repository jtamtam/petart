// Free analysis of existing heads: inter-pupil distance, muzzle length, and the shape of the
// cutout's bottom edge (is there a flat drawn cut, which shows as "jaw cut" on a flat colour?).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const dirs = process.argv.slice(2);
for (const dir of dirs) {
  const lm = JSON.parse(fs.readFileSync(path.join(dir, 'landmarks-gpt-5.5.json'), 'utf8'));
  const png = fs.readFileSync(path.join(dir, 'head.png'));
  const { data, info } = await sharp(png).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, on = (x, y) => data[y * W + x] > 128;
  // width of the head on each row, near the bottom
  const rowWidth = (y) => { let l = W, r = -1; for (let x = 0; x < W; x++) if (on(x, y)) { if (x < l) l = x; r = x; } return r < 0 ? 0 : r - l; };
  // how much of the bottom 12 rows is opaque (a flat drawn cut => high, a natural overflow => the head continues so also high; a floating head => 0)
  let bottomRows = []; for (let k = 1; k <= 12; k++) bottomRows.push((rowWidth(H - k) / W * 100).toFixed(0));
  // Does the silhouette reach the very bottom row at all?
  const touchesBottom = rowWidth(H - 1) > 0;
  const ipd = Math.hypot(lm.right_pupil.x - lm.left_pupil.x, lm.right_pupil.y - lm.left_pupil.y);
  const eyeY = (lm.left_pupil.y + lm.right_pupil.y) / 2;
  const name = path.basename(dir);
  console.log(`${name.padEnd(14)} IPD ${(ipd / W * 100).toFixed(1)}% of width | eye->nose ${((lm.nose_centre.y - eyeY) / ipd).toFixed(2)}xIPD | eye->lip ${((lm.lip_line_centre.y - eyeY) / ipd).toFixed(2)}xIPD | bottom-row widths(%): ${bottomRows.join(' ')} ${touchesBottom ? '' : '(FLOATS)'}`);
}
