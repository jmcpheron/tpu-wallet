import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { describe, expect, it } from 'vitest';
import {
  CARD,
  DEFAULT_PARAMS,
  PARAM_DEFS,
  PRESETS,
  billPath,
  cardPlacements,
  computeLayout,
  normalizeParams,
  summarize,
  type BifoldLayout,
  type BifoldParams,
} from '../src/core/index.ts';
import { mulberry32, withWallet } from './kernel.ts';

const deg = (r: number) => (r * 180) / Math.PI;

/** A card-sized box for each slot, optionally nudged vertically. */
function cardSolids(k: ManifoldToplevel, layout: BifoldLayout, dz = 0): Manifold[] {
  return cardPlacements(layout).map((c) => {
    const box = k.Manifold.cube(c.size, true);
    const turned = box.rotate([0, 0, deg(c.angle)]);
    const placed = turned.translate([c.center[0], c.center[1], c.center[2] + dz]);
    box.delete();
    turned.delete();
    return placed;
  });
}

function overlapVolume(a: Manifold, b: Manifold): number {
  const both = a.intersect(b);
  const v = both.volume();
  both.delete();
  return v;
}

/** Basic health of the solid: watertight, one piece, the right size. */
function expectSoundSolid(solid: Manifold, layout: BifoldLayout) {
  expect(solid.status()).toBe('NoError');
  expect(solid.isEmpty()).toBe(false);
  expect(solid.volume()).toBeGreaterThan(1000);
  const pieces = solid.decompose();
  expect(pieces.length).toBe(1);
  pieces.forEach((p) => p.delete());

  const box = solid.boundingBox();
  expect(box.min[2]).toBeCloseTo(0, 6);
  expect(box.max[2]).toBeCloseTo(layout.height, 6);
  expect(box.min[0]).toBeCloseTo(-layout.outer[1], 6);
  expect(box.min[1]).toBeCloseTo(-box.max[1], 6);
}

/** Every slot takes a card without touching plastic, and the card has a floor under it. */
function expectCardsFit(solid: Manifold, layout: BifoldLayout, k: ManifoldToplevel) {
  const resting = cardSolids(k, layout);
  const pushedDown = cardSolids(k, layout, -0.5);
  try {
    expect(resting.length).toBe(layout.pockets.length * 2);
    resting.forEach((card, i) => expect(overlapVolume(solid, card), `card ${i} collides`).toBeLessThan(1e-6));
    pushedDown.forEach((card, i) => expect(overlapVolume(solid, card), `card ${i} has no floor`).toBeGreaterThan(1));
  } finally {
    [...resting, ...pushedDown].forEach((c) => c.delete());
  }
}

/**
 * Largest half-width of anything printed over thin air, in mm.
 *
 * Compares each layer with the one below. Whatever is not above the lower
 * layer, allowing for a 45° lean, is unsupported; that region is then eroded
 * until it vanishes, which gives half the widest span the printer has to
 * bridge.
 */
function worstBridge(solid: Manifold, height: number): number {
  const layer = 0.4;
  let worst = 0;
  let below: CrossSection = solid.slice(layer / 2);
  for (let z = layer * 1.5; z < height; z += layer) {
    const here = solid.slice(z);
    const supported = below.offset(layer + 0.02, 'Round');
    const hanging = here.subtract(supported);
    let depth = 0;
    let rest = hanging;
    while (!rest.isEmpty() && rest.area() > 1e-4 && depth < 5) {
      depth += 0.1;
      const next = hanging.offset(-depth, 'Round');
      if (rest !== hanging) rest.delete();
      rest = next;
    }
    if (rest !== hanging) rest.delete();
    worst = Math.max(worst, depth);
    hanging.delete();
    supported.delete();
    below.delete();
    below = here;
  }
  below.delete();
  return worst;
}

describe('default wallet', () => {
  it('is one watertight solid of the right size', async () => {
    await withWallet(DEFAULT_PARAMS, (solid, layout) => expectSoundSolid(solid, layout));
  });

  it('has the topology of the design: one loop round the open fold, one sealed hollow per raised slot', async () => {
    await withWallet(DEFAULT_PARAMS, (solid) => {
      // Shell and liner are joined at both open edges but not across the fold,
      // so the bill gap there is a hole right through: genus 1. The hollows
      // under the two raised back slots are closed voids, each a separate
      // surface that the kernel counts as genus -1.
      expect(solid.genus()).toBe(1 - 2);
    });
  });

  it('holds a card in every slot', async () => {
    await withWallet(DEFAULT_PARAMS, expectCardsFit);
  });

  it('leaves the path of a folded bill clear', async () => {
    await withWallet(DEFAULT_PARAMS, (solid, layout) => {
      const path = billPath(layout);
      const probes: [number, number, number][] = [];
      for (const [x, y] of path.points) {
        for (const z of [path.z0 + 0.2, (path.z0 + path.z1) / 2, path.z1]) probes.push([x, y, z]);
      }
      expect(solid.windingNumber(probes).every((w) => w === 0)).toBe(true);
      // ...and the bill is standing on the floor at the open ends, not falling through.
      const [x, y] = path.points[0]!;
      expect(solid.windingNumber([[x, y, path.z0 - 0.2]])).toEqual([1]);
    });
  });

  it('measures what was asked for when printed fully folded', async () => {
    const params = { ...DEFAULT_PARAMS, printAngle: 0 };
    await withWallet(params, (solid, layout) => {
      const box = solid.boundingBox();
      const summary = summarize(params, layout);
      expect(box.max[0] - box.min[0]).toBeCloseTo(params.width, 6);
      expect(box.max[1] - box.min[1]).toBeCloseTo(summary.foldedThickness, 6);
      expect(box.max[2] - box.min[2]).toBeCloseTo(params.height, 6);
    });
  });

  it('keeps the two halves apart so they do not fuse on the bed', async () => {
    await withWallet({ ...DEFAULT_PARAMS, printAngle: 0 }, (solid, layout) => {
      // Midway along the halves, on the centreline, there is nothing but air.
      const probes: [number, number, number][] = [10, 40, 80].map((x) => [x, 0, layout.height / 2]);
      expect(solid.windingNumber(probes)).toEqual([0, 0, 0]);
      const section = solid.slice(layout.height / 2);
      const gap = section.bounds();
      section.delete();
      expect(gap.max[1]).toBeCloseTo(layout.outer[1], 6);
    });
  });
});

describe('printability', () => {
  it.each(PRESETS.map((p) => [p.id, p.params] as const))('%s prints without support', async (_id, params) => {
    await withWallet(params, (solid, layout) => {
      // The only things printed over air are the roofs of the hollows under
      // raised slots and the seams rounding the top corners, and both span
      // nothing wider than the gap they sit in.
      const widestGap = Math.max(params.billGap, layout.pockets.length > 0 ? params.cardGap : 0);
      expect(worstBridge(solid, layout.height)).toBeLessThanOrEqual(widestGap / 2 + 0.15);
    });
  });

  it.each(PRESETS.map((p) => [p.id, p.params] as const))('%s is sound and holds its cards', async (_id, params) => {
    await withWallet(params, (solid, layout, k) => {
      expectSoundSolid(solid, layout);
      expectCardsFit(solid, layout, k);
    });
  });
});

describe('parameter sweep', () => {
  it('builds a sound wallet for any accepted parameter set', async () => {
    const random = mulberry32(20261210);
    let built = 0;
    for (let i = 0; i < 60; i++) {
      const raw: Record<string, number> = {};
      for (const def of PARAM_DEFS) {
        const steps = Math.round((def.max - def.min) / def.step);
        raw[def.key] = def.min + Math.round(random() * steps) * def.step;
      }
      // Bias toward buildable sizes; fully random sets are mostly rejected as too narrow.
      raw.width = 104 + Math.round(random() * 52) * 0.5;
      const params: BifoldParams = normalizeParams(raw);
      if (computeLayout(params).issues.some((issue) => issue.level === 'error')) continue;

      await withWallet(params, (solid, layout, k) => {
        try {
          expectSoundSolid(solid, layout);
          expectCardsFit(solid, layout, k);
        } catch (err) {
          throw new Error(`failed for ${JSON.stringify(params)}`, { cause: err });
        }
      });
      built++;
    }
    expect(built).toBeGreaterThan(20);
  });
});

describe('card geometry constants', () => {
  it('match ISO/IEC 7810 ID-1', () => {
    expect(CARD).toEqual({ length: 85.6, height: 53.98, thickness: 0.76 });
  });
});
