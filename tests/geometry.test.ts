import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { describe, expect, it } from 'vitest';
import {
  CARD,
  DEFAULT_PARAMS,
  ID_WINDOW,
  PARAM_DEFS,
  PRESETS,
  billPath,
  cardPlacements,
  computeLayout,
  normalizeParams,
  placer,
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

/**
 * Farthest that anything printed over thin air is from something to hold it
 * up, in mm, measured through the plastic of its own layer. For a bridge that
 * is half its span, however thin the bridge is.
 *
 * `worstBridge` cannot see a long bridge in a thin wall, such as the top of a
 * window: it measures the narrow way across. This measures along it. It grows
 * the supported part of each layer outward through that layer only, so a wall
 * standing close by across an air gap does not count as support.
 */
function longestReach(solid: Manifold, height: number): number {
  const layer = 0.4;
  const step = 0.25;
  let worst = 0;
  let below: CrossSection = solid.slice(layer / 2);
  for (let z = layer * 1.5; z < height; z += layer) {
    const here = solid.slice(z);
    const total = here.area();
    const lean = below.offset(layer + 0.02, 'Round');
    let held = here.intersect(lean);
    lean.delete();
    let reach = 0;
    while (total - held.area() > 1e-3 && reach < 45) {
      const grown = held.offset(step, 'Round');
      const next = here.intersect(grown);
      grown.delete();
      held.delete();
      held = next;
      reach += step;
    }
    held.delete();
    worst = Math.max(worst, reach);
    below.delete();
    below = here;
  }
  below.delete();
  return worst;
}

/** The widest thing a parameter set asks the printer to bridge. */
function widestSpan(params: BifoldParams, layout: BifoldLayout): number {
  const gaps = Math.max(params.billGap, layout.pockets.length > 0 ? params.cardGap : 0);
  return layout.id ? Math.max(gaps, params.idBridge) : gaps;
}

/** Whether the wallet is solid at a spot on the ID card's face, inside the front wall. */
function solidOverId(solid: Manifold, layout: BifoldLayout, spots: [number, number][]): boolean[] {
  const id = layout.id!;
  const wall = layout.pockets.at(-1)!.wall;
  const place = placer(layout);
  const probes = spots.map(([cardX, cardZ]): [number, number, number] => {
    const [u, z] = id.toHalf(cardX, cardZ);
    const [x, y] = place(u, (wall[0] + wall[1]) / 2);
    return [x, id.side === 'upper' ? y : -y, z];
  });
  return solid.windingNumber(probes).map((w) => w !== 0);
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
      // ...and nothing hangs farther from support than half the widest bridge allowed.
      expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(widestSpan(params, layout) / 2 + 0.3);
    });
  });

  it.each(PRESETS.map((p) => [p.id, p.params] as const))('%s is sound and holds its cards', async (_id, params) => {
    await withWallet(params, (solid, layout, k) => {
      expectSoundSolid(solid, layout);
      expectCardsFit(solid, layout, k);
    });
  });
});

describe('ID window', () => {
  const styles = Object.entries(ID_WINDOW).filter(([, value]) => value !== ID_WINDOW.off);
  const cases = styles.flatMap(([name, idWindow]) => [0, 1].map((idSide) => [name, idSide === 0 ? 'left' : 'right', { ...DEFAULT_PARAMS, idWindow, idSide }] as const));
  // Points on the default card: middle of the photo, the first name line, the address under it.
  const photoSpot: [number, number] = [18.3, 20];
  const nameSpot: [number, number] = [36, 33];
  const addressSpot: [number, number] = [40, 27.5];

  it.each(cases)('%s on the %s is sound, holds its cards and prints without support', async (_name, _side, params) => {
    await withWallet(params, (solid, layout, k) => {
      expect(computeLayout(params).issues).toEqual([]);
      expectSoundSolid(solid, layout);
      expectCardsFit(solid, layout, k);
      expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(params.idBridge / 2 + 0.3);
    });
  });

  it.each(cases)('%s on the %s keeps the card in: the wall laps its sides and bottom', async (_name, _side, params) => {
    await withWallet(params, (solid, layout) => {
      const edges: [number, number][] = [[1.2, 20], [CARD.length - 1.2, 20], [CARD.length / 2, 1.2], [20, 1.2]];
      expect(solidOverId(solid, layout, edges)).toEqual([true, true, true, true]);
    });
  });

  it('shows the whole face of the card through the full window', async () => {
    await withWallet({ ...DEFAULT_PARAMS, idWindow: ID_WINDOW.full }, (solid, layout) => {
      expect(layout.id!.openTop).toBe(true);
      expect(solidOverId(solid, layout, [photoSpot, nameSpot, addressSpot, [CARD.length / 2, 45]])).toEqual([false, false, false, false]);
    });
  });

  it('closes the top of the full window when the printer is trusted to bridge it', async () => {
    await withWallet({ ...DEFAULT_PARAMS, idWindow: ID_WINDOW.full, idBridge: 60 }, (solid, layout) => {
      expect(layout.id!.openTop).toBe(false);
      // The rail is whole right across, under a thumb notch made shallower to leave it so.
      expect(layout.id!.notchDepth).toBeLessThan(DEFAULT_PARAMS.notchDepth);
      expect(solidOverId(solid, layout, [photoSpot, [CARD.length / 2, 47.8], [20, 47.8]])).toEqual([false, true, true]);
      expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(30.3);
    });
  });

  it('shows photo and name but covers the address', async () => {
    await withWallet({ ...DEFAULT_PARAMS, idWindow: ID_WINDOW.photoName }, (solid, layout) => {
      expect(solidOverId(solid, layout, [photoSpot, nameSpot, addressSpot])).toEqual([false, false, true]);
    });
  });

  it('shows the photo alone', async () => {
    await withWallet({ ...DEFAULT_PARAMS, idWindow: ID_WINDOW.photo }, (solid, layout) => {
      expect(solidOverId(solid, layout, [photoSpot, nameSpot, addressSpot])).toEqual([false, true, true]);
    });
  });

  it.each([['mask', ID_WINDOW.mask], ['cowl', ID_WINDOW.cowl]] as const)('%s leaves the eyes and mouth showing and covers between them', async (_name, idWindow) => {
    await withWallet({ ...DEFAULT_PARAMS, idWindow }, (solid, layout) => {
      const [left, right] = layout.id!.face.eyes;
      const mid: [number, number] = [(left[0] + right[0]) / 2, left[1]];
      const cheek: [number, number] = [left[0] - 4.5, left[1] - 4];
      const mouth: [number, number] = [mid[0], mid[1] - 7];
      expect(solidOverId(solid, layout, [left, right, mouth, mid, cheek, nameSpot, addressSpot])).toEqual([
        false, false, false, true, true, true, true,
      ]);
    });
  });

  it('stands a head in the hair window for the cowl, and not for the mask', async () => {
    const crown = async (idWindow: number) =>
      withWallet({ ...DEFAULT_PARAMS, idWindow }, (solid, layout) => {
        const [left, right] = layout.id!.face.eyes;
        return solidOverId(solid, layout, [[(left[0] + right[0]) / 2, left[1] + 6.5]])[0];
      });
    expect(await crown(ID_WINDOW.cowl)).toBe(true);
    expect(await crown(ID_WINDOW.mask)).toBe(false);
  });

  it('keeps to the bridge limit wherever the photo and eyes are said to be', async () => {
    const random = mulberry32(81105);
    // The thumb notch shares the wall with the windows, so vary that too.
    const also = ['notchWidth', 'notchDepth', 'cardExposure'];
    const keys = PARAM_DEFS.filter((def) => (def.group === 'ID window' && def.key !== 'idWindow') || also.includes(def.key));
    for (let i = 0; i < 24; i++) {
      const raw: Record<string, number> = { idWindow: 1 + (i % 5) };
      for (const def of keys) {
        const steps = Math.round((def.max - def.min) / def.step);
        raw[def.key] = def.min + Math.round(random() * steps) * def.step;
      }
      const params = normalizeParams(raw);
      if (computeLayout(params).issues.some((issue) => issue.level === 'error')) continue;
      await withWallet(params, (solid, layout, k) => {
        try {
          expectSoundSolid(solid, layout);
          expectCardsFit(solid, layout, k);
          expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(params.idBridge / 2 + 0.3);
        } catch (err) {
          throw new Error(`failed for ${JSON.stringify(params)}`, { cause: err });
        }
      });
    }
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
