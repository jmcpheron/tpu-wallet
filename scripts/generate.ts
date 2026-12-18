/**
 * Generate printable files from the command line, without the web app.
 *
 *   npm run generate                         # the default wallet, as 3MF and STL, into out/
 *   npm run generate -- --preset slim
 *   npm run generate -- --preset all --format 3mf
 *   npm run generate -- width=110 slotsLeft=3 slotsRight=1 --out ~/Desktop
 *   npm run generate -- --model pot          # the default pot
 *   npm run generate -- --model pot --preset hex sides=7
 *
 * key=value pairs override individual parameters; see src/core/params.ts and
 * src/core/pot/params.ts for the full lists.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import Module from 'manifold-3d';
import {
  DEFAULT_POT_PRESET_ID,
  DEFAULT_PRESET_ID,
  POT_PRESETS,
  POT_SCHEMA,
  PRESETS,
  buildBifold,
  buildPot,
  computeLayout,
  computePotLayout,
  meshOf,
  normalizeParams,
  statsOf,
  summarize,
  summarizePot,
  toStl,
  toThreeMf,
  type BifoldParams,
} from '../src/core/index.ts';

const { values, positionals } = parseArgs({
  options: {
    model: { type: 'string', default: 'bifold' },
    preset: { type: 'string' },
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
if (values.model !== 'bifold' && values.model !== 'pot') throw new Error(`Unknown model "${values.model}". Choose bifold or pot.`);
const isPot = values.model === 'pot';
const known: readonly { id: string; name: string; params: object }[] = isPot ? POT_PRESETS : PRESETS;
const wanted = values.preset ?? (isPot ? DEFAULT_POT_PRESET_ID : DEFAULT_PRESET_ID);
const presets = wanted === 'all' ? known : known.filter((p) => p.id === wanted);
if (presets.length === 0) {
  throw new Error(`Unknown preset "${wanted}". Choose from: ${known.map((p) => p.id).join(', ')}, all`);
}

const kernel = await Module();
kernel.setup();
const outDir = resolve(values.out);
mkdirSync(outDir, { recursive: true });
const custom = Object.keys(overrides).length > 0;

/** What one model needs to say about one design, so the loop below can treat them alike. */
interface Job {
  params: object;
  issues: { level: string; message: string }[];
  build(): ReturnType<typeof buildBifold>;
  stem: string;
  title: string;
  description: string;
  prefix: string;
  line(): string;
}

function bifoldJob(preset: { id: string; name: string; params: object }): Job {
  const params: BifoldParams = normalizeParams({ ...preset.params, ...overrides });
  const { layout, issues } = computeLayout(params);
  const s = summarize(params, layout);
  return {
    params,
    issues,
    build: () => buildBifold(kernel, layout),
    stem: `tpu-wallet-${custom ? `${preset.id}-custom` : preset.id}-${params.width}x${params.height}`,
    title: `TPU Wallet, bifold (${preset.name})`,
    description: 'Print standing on its bottom edge, as loaded. No supports.',
    prefix: 'tpu-wallet',
    line: () => `closed ${s.foldedWidth} x ${s.height} x ${s.foldedThickness.toFixed(1)} mm`,
  };
}

function potJob(preset: { id: string; name: string; params: object }): Job {
  const params = POT_SCHEMA.normalize({ ...preset.params, ...overrides });
  const { layout, issues } = computePotLayout(params);
  const s = summarizePot(params, layout);
  return {
    params,
    issues,
    build: () => buildPot(kernel, layout),
    stem: `tpu-pot-${custom ? `${preset.id}-custom` : preset.id}-${params.baseDiameter}x${params.height}`,
    title: `TPU Pot, pleated (${preset.name})`,
    description: 'Print standing on its base, as loaded. No supports.',
    prefix: 'tpu-pot',
    line: () => `${s.widest.toFixed(0)} mm across x ${s.height} mm tall, steepest overhang ${s.steepestLean.toFixed(0)} deg`,
  };
}

for (const preset of presets) {
  const job = isPot ? potJob(preset) : bifoldJob(preset);
  for (const issue of job.issues) console.warn(`${preset.id}: ${issue.level}: ${issue.message}`);
  if (job.issues.some((issue) => issue.level === 'error')) {
    process.exitCode = 1;
    continue;
  }

  const solid = job.build();
  const mesh = meshOf(solid);
  const stats = statsOf(solid);
  solid.delete();

  if (formats.has('3mf')) {
    const extra = Object.fromEntries(Object.entries(job.params).map(([k, v]) => [`${job.prefix}:${k}`, String(v)]));
    writeFileSync(join(outDir, `${job.stem}.3mf`), toThreeMf(mesh, { title: job.title, description: job.description, extra }));
  }
  if (formats.has('stl')) writeFileSync(join(outDir, `${job.stem}.stl`), toStl(mesh));

  console.log(`${job.stem}: ${job.line()}, ${stats.triangles} triangles, ${stats.massGrams.toFixed(0)} g of TPU`);
}
console.log(`Wrote to ${outDir}`);
