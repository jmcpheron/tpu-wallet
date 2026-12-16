/**
 * Development aid: build a model and write cross-section images, so the
 * layer-by-layer shape can be checked without a slicer.
 *
 *   npx tsx scripts/inspect.ts [outDir] [key=value ...]
 *   npx tsx scripts/inspect.ts [outDir] model=pot [key=value ...]
 *
 * The pot also gets profile.png, an upright section through its axis, and
 * folded.png, the same section of the pot folded flat (`fold=0.5` for half way).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Module, { type Manifold } from 'manifold-3d';
import { Resvg } from '@resvg/resvg-js';
import { buildBifold } from '../src/core/bifold.ts';
import { computeLayout } from '../src/core/layout.ts';
import { normalizeParams } from '../src/core/params.ts';
import { POT_SCHEMA, buildPot, computePotLayout, foldPot, type PotLayout } from '../src/core/pot/index.ts';

const [outDir = 'out/inspect', ...pairs] = process.argv.slice(2);
const given = Object.fromEntries(pairs.map((p) => p.split('=')));
const isPot = given.model === 'pot';

const kernel = await Module();
kernel.setup();

const t0 = performance.now();
let solid: Manifold;
let pot: PotLayout | null = null;
if (isPot) {
  const { layout, issues } = computePotLayout(POT_SCHEMA.normalize(given));
  for (const issue of issues) console.log(`${issue.level}: ${issue.message}`);
  solid = buildPot(kernel, layout);
  pot = layout;
} else {
  const { layout, issues } = computeLayout(normalizeParams(given));
  for (const issue of issues) console.log(`${issue.level}: ${issue.message}`);
  solid = buildBifold(kernel, layout);
}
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
const heights = isPot
  ? Array.from({ length: 10 }, (_, i) => +(0.2 + (i * (box.max[2] - 0.6)) / 9).toFixed(1))
  : [0.2, 0.8, 3, 8, 20, 40, 50, 60, 72, 78];
const pad = 3;
const scale = 14;

/** Draw the section of a solid at z = 0 of its own frame, shifted up by `z`. */
function draw(from: Manifold, z: number, name: string, label: string): void {
  const frame = from.boundingBox();
  const w = frame.max[0] - frame.min[0] + 2 * pad;
  const h = frame.max[1] - frame.min[1] + 2 * pad;
  const section = from.slice(z);
  const polys = section.toPolygons();
  const d = polys
    .map((poly) => 'M' + poly.map(([x, y]) => `${(x - frame.min[0] + pad).toFixed(3)},${(frame.max[1] - y + pad).toFixed(3)}`).join('L') + 'Z')
    .join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * scale}" height="${h * scale}">
<rect width="100%" height="100%" fill="#fff"/>
<path d="${d}" fill="#1d6fb8" fill-rule="evenodd" stroke="#0b2c4a" stroke-width="0.04"/>
<text x="1" y="2.4" font-size="2" font-family="sans-serif" fill="#333">${label} · ${polys.length} loops · ${section.area().toFixed(0)} mm²</text>
</svg>`;
  writeFileSync(join(outDir, name), new Resvg(svg).render().asPng());
  section.delete();
}

for (const z of heights) {
  if (z >= box.max[2]) continue;
  draw(solid, z, `slice-${String(z).padStart(4, '0')}.png`, `z = ${z} mm`);
}
if (pot) {
  // Stand the axis along y, so that a flat slice is an upright section.
  const lying = solid.rotate([-90, 0, 0]);
  draw(lying, 0, 'profile.png', 'section through the axis');
  lying.delete();

  const share = Number(given.fold ?? 1);
  const { nests, room, needed } = pot.fold;
  const folded = foldPot(kernel, pot, share);
  const lyingFolded = folded.rotate([-90, 0, 0]);
  draw(lyingFolded, 0, 'folded.png', `folded ${Math.round(share * 100)}% · ${nests ? 'nests' : 'does not nest'}: ${room.toFixed(2)} of ${needed.toFixed(2)} mm`);
  lyingFolded.delete();
  folded.delete();
}
console.log(`wrote slices to ${outDir}`);
