import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import { buildBifold, computeLayout, type BifoldLayout, type BifoldParams } from '../src/core/index.ts';

let kernel: Promise<ManifoldToplevel> | undefined;

export function loadKernel(): Promise<ManifoldToplevel> {
  kernel ??= Module().then((k) => {
    k.setup();
    return k;
  });
  return kernel;
}

/** Build a wallet, hand it to `use`, and free it afterwards. */
export async function withWallet<T>(
  params: BifoldParams,
  use: (solid: Manifold, layout: BifoldLayout, kernel: ManifoldToplevel) => T,
): Promise<T> {
  const k = await loadKernel();
  const { layout, issues } = computeLayout(params);
  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length > 0) throw new Error(`invalid parameters: ${errors.map((e) => e.message).join('; ')}`);
  const solid = buildBifold(k, layout);
  try {
    return use(solid, layout, k);
  } finally {
    solid.delete();
  }
}

/** Small deterministic PRNG, so the random sweeps are reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
