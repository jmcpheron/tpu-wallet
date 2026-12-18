import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { describe, expect, it } from 'vitest';
import {
  CARD,
  DEFAULT_PARAMS,
  FRONT_SLOT,
  ID_WINDOW,
  OUTSIDE_SLOT,
  PARAM_DEFS,
  PRESETS,
  billPath,
  braceLine,
  buildBifold,
  cardPlacements,
  computeLayout,
  normalizeParams,
  placer,
  summarize,
  type BifoldLayout,
  type BifoldParams,
} from '../src/core/index.ts';
import { loadKernel, mulberry32, withWallet } from './kernel.ts';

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
  // Mirror images, unless one half has an outside slot the other does not.
  const { upper, lower } = layout.halves;
  if (upper.rOut === lower.rOut) expect(box.min[1]).toBeCloseTo(-box.max[1], 6);
  // The half with the outside slot reaches further, unless the brace is what reaches furthest on both.
  else expect((box.max[1] + box.min[1]) * Math.sign(upper.rOut - lower.rOut)).toBeGreaterThanOrEqual(-1e-6);
}

/** Whether a parameter set has any card slot at all. */
function hasSlots(layout: BifoldLayout): boolean {
  const { upper, lower } = layout.halves;
  return upper.pockets.length + lower.pockets.length > 0 || upper.outside !== null || lower.outside !== null;
}

/** Every slot takes a card without touching plastic, and the card has a floor under it. */
function expectCardsFit(solid: Manifold, layout: BifoldLayout, k: ManifoldToplevel) {
  const resting = cardSolids(k, layout);
  const pushedDown = cardSolids(k, layout, -0.5);
  try {
    const { upper, lower } = layout.halves;
    const slots = upper.pockets.length + lower.pockets.length + (upper.outside ? 1 : 0) + (lower.outside ? 1 : 0);
    expect(resting.length).toBe(slots);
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
  const gaps = Math.max(params.billGap, hasSlots(layout) ? params.cardGap : 0);
  return layout.id ? Math.max(gaps, params.idBridge) : gaps;
}

/** Whether the wallet is solid at a spot on the ID card's face, inside the front wall. */
function solidOverId(solid: Manifold, layout: BifoldLayout, spots: [number, number][]): boolean[] {
  const id = layout.id!;
  const wall = layout.halves[id.side].pockets.at(-1)!.wall;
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
      const widestGap = Math.max(params.billGap, hasSlots(layout) ? params.cardGap : 0);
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

/** Whether the wallet is solid at points given in the upper half's own (u, r) frame. */
function solidAt(solid: Manifold, layout: BifoldLayout, spots: [number, number, number][]): boolean[] {
  const place = placer(layout);
  return solid.windingNumber(spots.map(([u, r, z]): [number, number, number] => [...place(u, r), z])).map((w) => w !== 0);
}

/** Holes in the outline of one layer. */
function holesAt(solid: Manifold, z: number): number {
  const section = solid.slice(z);
  const polygons = section.toPolygons();
  section.delete();
  const area = (poly: ArrayLike<ArrayLike<number>>) => {
    let sum = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      sum += a[0]! * b[1]! - b[0]! * a[1]!;
    }
    return sum / 2;
  };
  return polygons.filter((poly) => area(poly) < 0).length;
}

describe('fold thickness', () => {
  const thick: BifoldParams = { ...DEFAULT_PARAMS, outerWall: 2, linerWall: 1.2, foldWall: 0.8, width: 107 };

  it('changes nothing until a wall is thicker than the fold', async () => {
    const volume = (params: BifoldParams) => withWallet(params, (solid) => solid.volume());
    const base = await volume(DEFAULT_PARAMS);
    expect(await volume({ ...DEFAULT_PARAMS, foldWall: 2.4, foldReach: 20 })).toBeCloseTo(base, 6);
    expect(await volume({ ...DEFAULT_PARAMS, foldWall: 1.2, foldReach: 0 })).toBeCloseTo(base, 6);
    expect(await volume({ ...DEFAULT_PARAMS, foldWall: 0.8 })).toBeLessThan(base - 50);
  });

  it('is sound, holds its cards, leaves the bill path clear and prints without support', async () => {
    await withWallet(thick, (solid, layout, k) => {
      expectSoundSolid(solid, layout);
      expectCardsFit(solid, layout, k);
      expect(solid.genus()).toBe(1 - 2);
      const path = billPath(layout);
      expect(solid.windingNumber(path.points.map(([x, y]): [number, number, number] => [x, y, 30])).every((w) => w === 0)).toBe(true);
      expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(widestSpan(thick, layout) / 2 + 0.3);
    });
  });

  it('thins both walls round the fold, from the bill gap side', async () => {
    await withWallet(thick, (solid, layout) => {
      const { fold, outer, liner } = layout;
      expect(outer[1] - fold.shellInner).toBeCloseTo(0.8, 9);
      expect(fold.linerOuter - liner[0]).toBeCloseTo(0.8, 9);
      const z = 30;
      // On the centreline of the fold, where r is simply -x.
      const across = [outer[1] - 0.1, fold.shellInner + 0.1, fold.shellInner - 0.1, fold.linerOuter + 0.1, fold.linerOuter - 0.1, liner[0] + 0.1];
      expect(solid.windingNumber(across.map((r): [number, number, number] => [-r, 0, z])).map((w) => w !== 0)).toEqual([
        true, true, false, false, true, true,
      ]);
      // The same along the thin stretch of a half...
      const u = fold.thinEnd / 2;
      expect(solidAt(solid, layout, across.map((r): [number, number, number] => [u, r, z]))).toEqual([true, true, false, false, true, true]);
      // ...and past the taper both walls are whole again.
      const past = Math.max(fold.shellFull, fold.linerFull) + 1;
      expect(solidAt(solid, layout, [[past, outer[0] + 0.1, z], [past, outer[0] - 0.1, z], [past, liner[1] + 0.1, z], [past, liner[1] - 0.1, z]])).toEqual([
        true, false, false, true,
      ]);
    });
  });

  it('tapers back to full thickness rather than stepping', async () => {
    await withWallet(thick, (solid, layout) => {
      const { fold, outer } = layout;
      const mid = (fold.thinEnd + fold.shellFull) / 2;
      const halfway = (outer[0] + fold.shellInner) / 2;
      expect(solidAt(solid, layout, [[mid, halfway + 0.1, 30], [mid, halfway - 0.1, 30]])).toEqual([true, false]);
    });
  });

  it('still joins the floor to both walls where they are thin', async () => {
    const params = { ...thick, hingeFloorGap: 2, floorTaper: 0, foldReach: 14 };
    await withWallet(params, (solid, layout) => {
      expectSoundSolid(solid, layout);
      const { fold } = layout;
      expect(layout.floorStart).toBeLessThan(fold.thinEnd);
      const u = (layout.floorStart + fold.thinEnd) / 2;
      const z = layout.floor / 2;
      expect(solidAt(solid, layout, [[u, fold.shellInner - 0.02, z], [u, fold.linerOuter + 0.02, z], [u, (fold.shellInner + fold.linerOuter) / 2, z]])).toEqual([
        true, true, true,
      ]);
      // Above the floor the widened gap is open.
      expect(solidAt(solid, layout, [[u, fold.shellInner - 0.02, layout.floor + 1]])).toEqual([false]);
    });
  });

  it('opens flat with the thin walls meeting at the fold line', async () => {
    const k = await loadKernel();
    const { layout } = computeLayout(thick);
    const flat = buildBifold(k, { ...layout, halfAngle: Math.PI / 2 });
    try {
      expect(flat.status()).toBe('NoError');
      const pieces = flat.decompose();
      expect(pieces.length).toBe(1);
      pieces.forEach((p) => p.delete());
    } finally {
      flat.delete();
    }
  });
});

describe('tear-off brace', () => {
  const braced: BifoldParams = { ...DEFAULT_PARAMS, brace: 1 };

  it('is left out unless asked for', () => {
    expect(computeLayout(DEFAULT_PARAMS).layout.brace).toBeNull();
  });

  it.each([
    ['default', braced],
    ['printed fully folded', { ...braced, printAngle: 0 }],
    ['printed wide open', { ...braced, printAngle: 60 }],
    ['one line thick', { ...braced, braceWall: 0.4 }],
    ['thicker than a thin shell', { ...braced, outerWall: 0.4, braceWall: 1.6 }],
    ['with square edges', { ...braced, cornerRadius: 0, edgeRadius: 0, bottomChamfer: 0 }],
    ['on a thick shell', { ...braced, outerWall: 2.4, width: 107 }],
  ] as const)('%s: is sound, holds its cards and prints without support', async (_name, params) => {
    await withWallet(params, (solid, layout, k) => {
      expectSoundSolid(solid, layout);
      expectCardsFit(solid, layout, k);
      expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(widestSpan(params, layout) / 2 + 0.3);
    });
  });

  it('closes the open V into a loop, at every height up to where the corners round over', async () => {
    const open = await withWallet(DEFAULT_PARAMS, (solid, layout) => [5, 40, 70, layout.height - 2].map((z) => holesAt(solid, z)));
    await withWallet(braced, (solid, layout) => {
      const top = layout.brace!.top;
      expect(top).toBeCloseTo(layout.height - layout.cornerRadius, 9);
      expect([5, 40, 70].map((z) => holesAt(solid, z))).toEqual(open.slice(0, 3).map((n) => n + 1));
      expect(holesAt(solid, layout.height - 2)).toBe(open[3]);
      // One more loop through the solid than the wallet has without it.
      expect(solid.genus()).toBe(1 - 2 + 1);
      const [, corner] = braceLine(layout, layout.brace!);
      expect(solid.windingNumber([[corner[0], 0, 0.5], [corner[0], 0, top - 0.5], [corner[0], 0, top + 0.5]])).toEqual([1, 1, 0]);
    });
  });

  it('touches nothing but the end of each shell', async () => {
    await withWallet(braced, (solid, layout) => {
      const brace = layout.brace!;
      const beyond = layout.length + 0.5;
      const z = 30;
      // Across the open edge, half a millimetre out: air everywhere except the tab.
      const rs: number[] = [];
      for (let r = layout.r0 + 0.2; r < layout.outer[1]; r += 0.4) rs.push(r);
      const solidHere = solidAt(solid, layout, rs.map((r): [number, number, number] => [beyond, r, z]));
      rs.forEach((r, i) => {
        const distance = Math.abs(r - brace.tabR);
        if (distance < brace.wall / 2 - 0.05) expect(solidHere[i], `r = ${r}`).toBe(true);
        if (distance > brace.wall / 2 + 0.05) expect(solidHere[i], `r = ${r}`).toBe(false);
      });
      expect(solidHere.filter(Boolean).length).toBeGreaterThan(0);
      // The web stands clear of the corner that sticks out farthest.
      const [, corner] = braceLine(layout, brace);
      const nearest = placer(layout)(layout.length, layout.r0)[0];
      expect(corner[0] - brace.wall / 2 - nearest).toBeGreaterThanOrEqual(brace.gap - 1e-9);
    });
  });

  it('is counted in the bed space the print needs', async () => {
    await withWallet(braced, (solid, layout) => {
      const box = solid.boundingBox();
      const summary = summarize(braced, layout);
      expect(box.max[0] - box.min[0]).toBeCloseTo(summary.printLength, 6);
      expect(box.max[1] - box.min[1]).toBeCloseTo(summary.printDepth, 6);
    });
  });
});

describe('slots that differ between the halves', () => {
  const uneven: BifoldParams = { ...DEFAULT_PARAMS, slotsLeft: 2, slotsRight: 1 };
  const fronts = [['push-up', FRONT_SLOT.push], ['side-opening', FRONT_SLOT.side]] as const;
  const cases: [string, BifoldParams][] = [
    ['two left, one right', uneven],
    ['none left, three right', { ...DEFAULT_PARAMS, slotsLeft: 0, slotsRight: 3, cardStagger: 9, cardExposure: 10, height: 84, width: 106 }],
    ...fronts.flatMap(([name, style]): [string, BifoldParams][] => [
      [`${name} front on the left`, { ...DEFAULT_PARAMS, frontLeft: style }],
      [`${name} front on the right, alone`, { ...uneven, frontRight: style }],
      [`${name} fronts on both sides, braced`, { ...DEFAULT_PARAMS, frontLeft: style, frontRight: style, brace: 1 }],
    ]),
    ['push-up left, side-opening right', { ...DEFAULT_PARAMS, frontLeft: FRONT_SLOT.push, frontRight: FRONT_SLOT.side }],
    ['outside slot on the left', { ...DEFAULT_PARAMS, outsideSlot: OUTSIDE_SLOT.left }],
    ['outside slots on both sides, braced', { ...DEFAULT_PARAMS, outsideSlot: OUTSIDE_SLOT.both, brace: 1 }],
    ['outside slot on a half with no slots inside', { ...DEFAULT_PARAMS, slotsRight: 0, outsideSlot: OUTSIDE_SLOT.right }],
    ['side slot beside an ID window', { ...DEFAULT_PARAMS, idWindow: ID_WINDOW.full, idSide: 1, frontLeft: FRONT_SLOT.side }],
  ];

  it.each(cases)('%s: is sound, holds its cards and prints without support', async (_name, params) => {
    expect(computeLayout(params).issues).toEqual([]);
    await withWallet(params, (solid, layout, k) => {
      expectSoundSolid(solid, layout);
      expectCardsFit(solid, layout, k);
      expect(worstBridge(solid, layout.height)).toBeLessThanOrEqual(Math.max(params.billGap, params.cardGap) / 2 + 0.15);
      expect(longestReach(solid, layout.height)).toBeLessThanOrEqual(widestSpan(params, layout) / 2 + 0.3);
    });
  });

  it('sizes the fold for the deeper half, so both inside faces stand clear of each other', async () => {
    await withWallet({ ...uneven, printAngle: 0 }, (solid, layout) => {
      const { upper, lower } = layout.halves;
      expect(lower.r0).toBeCloseTo(DEFAULT_PARAMS.closeGap / 2, 9);
      expect(upper.r0 - lower.r0).toBeCloseTo(DEFAULT_PARAMS.cardGap + DEFAULT_PARAMS.pocketWall, 9);
      // Air between the inside faces, and the right half's face where its layout puts it.
      const u = 50;
      expect(solidAt(solid, layout, [[u, upper.r0 + 0.1, 30], [u, upper.r0 - 0.1, 30], [u, 0, 30]])).toEqual([true, false, false]);
      expect(solid.windingNumber([[u, -(lower.r0 + 0.1), 30], [u, -(lower.r0 - 0.1), 30]]).map((w) => w !== 0)).toEqual([true, false]);
    });
  });

  it('cuts a push hole through the front wall, closed at the top by a 45° point', async () => {
    const params = { ...DEFAULT_PARAMS, frontRight: FRONT_SLOT.push };
    await withWallet(params, (solid, layout, k) => {
      const front = layout.halves.upper.pockets.at(-1)!;
      const hole = front.hole!;
      expect(hole).not.toBeNull();
      const uc = (layout.cardSpan[0] + layout.cardSpan[1]) / 2;
      const zs = hole.map(([, z]) => z);
      const top = Math.max(...zs);
      const bottom = Math.min(...zs);
      const r = (front.wall[0] + front.wall[1]) / 2;
      expect(solidAt(solid, layout, [[uc, r, (top + bottom) / 2], [uc, r, bottom - 1], [uc, r, top + 1]])).toEqual([false, true, true]);
      // The wall covers the card but for the reveal, and the card comes out the top.
      expect(front.floorZ + CARD.height - front.topZ).toBeCloseTo(params.pushReveal, 9);
      const lifted = cardPlacements(layout).filter((c) => c.side === 'upper' && c.slot === front.index);
      for (const card of lifted) {
        const box = k.Manifold.cube(card.size, true);
        const placed = box.rotate([0, 0, deg(card.angle)]).translate([card.center[0], card.center[1], card.center[2] + 20]);
        expect(overlapVolume(solid, placed)).toBeLessThan(1e-6);
        box.delete();
        placed.delete();
      }
      // One more loop through the solid, for the hole.
      expect(solid.genus()).toBe(1 - 2 + 1);
    });
  });

  it('opens a side slot toward the fold and closes it on top', async () => {
    const params = { ...DEFAULT_PARAMS, frontRight: FRONT_SLOT.side };
    await withWallet(params, (solid, layout, k) => {
      const front = layout.halves.upper.pockets.at(-1)!;
      const slid = -(layout.cardSpan[0] - 0.5);
      const placed = (shift: number, dz: number, slot: number) => {
        const card = cardPlacements(layout, shift).find((c) => c.side === 'upper' && c.slot === slot)!;
        const box = k.Manifold.cube(card.size, true);
        const turned = box.rotate([0, 0, deg(card.angle)]);
        const out = turned.translate([card.center[0], card.center[1], card.center[2] + dz]);
        box.delete();
        turned.delete();
        return out;
      };
      const volume = (shift: number, dz: number, slot: number) => {
        const card = placed(shift, dz, slot);
        const v = overlapVolume(solid, card);
        card.delete();
        return v;
      };
      // Slides out sideways, all the way to the fold...
      expect(volume(slid, 0, front.index)).toBeLessThan(1e-6);
      // ...where a slot that opens at the top is closed by its seam...
      expect(volume(slid, 0, 1)).toBeGreaterThan(1);
      // ...and cannot come out the top.
      expect(volume(0, 2, front.index)).toBeGreaterThan(0.01);
      expect(volume(0, 20, 1)).toBeLessThan(1e-6);
      // The wall starts past the card's end, leaving the reveal showing.
      expect(front.wallStart - layout.cardSpan[0]).toBeCloseTo(params.sideReveal, 9);
      // No new loop through the solid: the slot is open at one end only.
      expect(solid.genus()).toBe(1 - 2);
    });
  });

  it('adds an outside slot to the thickness of its half only', async () => {
    const params = { ...DEFAULT_PARAMS, outsideSlot: OUTSIDE_SLOT.right, printAngle: 0 };
    await withWallet(params, (solid, layout) => {
      const { upper, lower } = layout.halves;
      const box = solid.boundingBox();
      expect(upper.rOut - lower.rOut).toBeCloseTo(params.cardGap + params.pocketWall, 9);
      expect(box.max[1]).toBeCloseTo(upper.rOut, 6);
      expect(box.min[1]).toBeCloseTo(-lower.rOut, 6);
      expect(box.max[1] - box.min[1]).toBeCloseTo(summarize(params, layout).foldedThickness, 6);
    });
  });

  it('keeps the brace off an outside slot', async () => {
    const params = { ...DEFAULT_PARAMS, outsideSlot: OUTSIDE_SLOT.both, brace: 1 };
    await withWallet(params, (solid, layout) => {
      const out = layout.halves.upper.outside!;
      const rs: number[] = [];
      for (let r = layout.outer[1] + 0.2; r < out.wall[1]; r += 0.3) rs.push(r);
      expect(solidAt(solid, layout, rs.map((r): [number, number, number] => [layout.length + 0.5, r, 30])).some(Boolean)).toBe(false);
      // Measured to the outside slot's rounded corners, which the mesh draws as a polygon.
      const box = solid.boundingBox();
      expect(box.max[1] - box.min[1]).toBeCloseTo(summarize(params, layout).printDepth, 2);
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
