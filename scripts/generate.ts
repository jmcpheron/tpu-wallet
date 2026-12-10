/**
 * Generate wallet files from the command line, without the web app.
 *
 *   npm run generate                         # the default wallet, as 3MF and STL, into out/
 *   npm run generate -- --preset slim
 *   npm run generate -- --preset all --format 3mf
 *   npm run generate -- width=110 pocketsPerSide=3 --out ~/Desktop
 *
 * key=value pairs override individual parameters; see src/core/params.ts for
 * the full list.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import Module from 'manifold-3d';
import {
  PRESETS,
  buildBifold,
  computeLayout,
  meshOf,
  normalizeParams,
  statsOf,
  summarize,
  toStl,
  toThreeMf,
  type BifoldParams,
} from '../src/core/index.ts';

const { values, positionals } = parseArgs({
  options: {
    preset: { type: 'string', default: 'classic' },
    format: { type: 'string', default: '3mf,stl' },
    out: { type: 'string', default: 'out' },
  },
  allowPositionals: true,
});

const overrides = Object.fromEntries(
  positionals.map((pair) => {
    const [key, value] = pair.split('=');
    if (!key || value === undefined) throw new Error(`Expected key=value, got "${pair}"`);
    return [key, value];
  }),
);
const formats = new Set(values.format.split(',').map((f) => f.trim().toLowerCase()));
const presets = values.preset === 'all' ? PRESETS : PRESETS.filter((p) => p.id === values.preset);
if (presets.length === 0) {
  throw new Error(`Unknown preset "${values.preset}". Choose from: ${PRESETS.map((p) => p.id).join(', ')}, all`);
}

const kernel = await Module();
kernel.setup();
const outDir = resolve(values.out);
mkdirSync(outDir, { recursive: true });

for (const preset of presets) {
  const params: BifoldParams = normalizeParams({ ...preset.params, ...overrides });
  const { layout, issues } = computeLayout(params);
  for (const issue of issues) console.warn(`${preset.id}: ${issue.level}: ${issue.message}`);
  if (issues.some((issue) => issue.level === 'error')) {
    process.exitCode = 1;
    continue;
  }

  const solid = buildBifold(kernel, layout);
  const mesh = meshOf(solid);
  const stats = statsOf(solid);
  solid.delete();

  const custom = Object.keys(overrides).length > 0;
  const stem = `tpu-wallet-${custom ? `${preset.id}-custom` : preset.id}-${params.width}x${params.height}`;
  if (formats.has('3mf')) {
    const extra = Object.fromEntries(Object.entries(params).map(([k, v]) => [`tpu-wallet:${k}`, String(v)]));
    writeFileSync(
      join(outDir, `${stem}.3mf`),
      toThreeMf(mesh, {
        title: `TPU Wallet, bifold (${preset.name})`,
        description: 'Print standing on its bottom edge, as loaded. No supports.',
        extra,
      }),
    );
  }
  if (formats.has('stl')) writeFileSync(join(outDir, `${stem}.stl`), toStl(mesh));

  const s = summarize(params, layout);
  console.log(
    `${stem}: closed ${s.foldedWidth} x ${s.height} x ${s.foldedThickness.toFixed(1)} mm, ` +
      `${stats.triangles} triangles, ${stats.massGrams.toFixed(0)} g of TPU`,
  );
}
console.log(`Wrote to ${outDir}`);
