/**
 * Development aid: build a wallet and write cross-section images, so the
 * layer-by-layer shape can be checked without a slicer.
 *
 *   npx tsx scripts/inspect.ts [outDir] [key=value ...]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Module from 'manifold-3d';
import { Resvg } from '@resvg/resvg-js';
import { buildBifold } from '../src/core/bifold.ts';
import { computeLayout } from '../src/core/layout.ts';
import { normalizeParams } from '../src/core/params.ts';

const [outDir = 'out/inspect', ...pairs] = process.argv.slice(2);
const params = normalizeParams(Object.fromEntries(pairs.map((p) => p.split('='))));
const { layout, issues } = computeLayout(params);
for (const issue of issues) console.log(`${issue.level}: ${issue.message}`);

const kernel = await Module();
kernel.setup();

const t0 = performance.now();
const solid = buildBifold(kernel, layout);
const ms = performance.now() - t0;

const box = solid.boundingBox();
const pieces = solid.decompose();
console.log(JSON.stringify({
  ms: Math.round(ms),
  status: solid.status(),
  triangles: solid.numTri(),
  genus: solid.genus(),
  pieces: pieces.length,
  volumeCm3: +(solid.volume() / 1000).toFixed(2),
  min: box.min.map((v) => +v.toFixed(2)),
  max: box.max.map((v) => +v.toFixed(2)),
}));

mkdirSync(outDir, { recursive: true });
const heights = [0.2, 0.8, 3, 8, 20, 40, 50, 60, 72, 78];
const pad = 3;
const scale = 14;
const w = box.max[0] - box.min[0] + 2 * pad;
const h = box.max[1] - box.min[1] + 2 * pad;

for (const z of heights) {
  if (z >= box.max[2]) continue;
  const section = solid.slice(z);
  const polys = section.toPolygons();
  const d = polys
    .map((poly) => 'M' + poly.map(([x, y]) => `${(x - box.min[0] + pad).toFixed(3)},${(box.max[1] - y + pad).toFixed(3)}`).join('L') + 'Z')
    .join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * scale}" height="${h * scale}">
<rect width="100%" height="100%" fill="#fff"/>
<path d="${d}" fill="#1d6fb8" fill-rule="evenodd" stroke="#0b2c4a" stroke-width="0.04"/>
<text x="1" y="2.4" font-size="2" font-family="sans-serif" fill="#333">z = ${z} mm · ${polys.length} loops · ${section.area().toFixed(0)} mm²</text>
</svg>`;
  writeFileSync(join(outDir, `slice-${String(z).padStart(4, '0')}.png`), new Resvg(svg).render().asPng());
  section.delete();
}
console.log(`wrote slices to ${outDir}`);
