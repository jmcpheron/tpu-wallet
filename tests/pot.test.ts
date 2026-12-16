import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POT_PARAMS,
  POT_PARAM_DEFS,
  POT_PRESETS,
  POT_SCHEMA,
  add,
  buildPot,
  computePotLayout,
  foldPot,
  foldRings,
  potFacets,
  scale,
  sub,
  summarizePot,
  type PotFacet,
  type PotLayout,
  type PotParams,
  type Vec3,
} from '../src/core/index.ts';
import { loadKernel, mulberry32 } from './kernel.ts';

/** Build a pot, hand it to `use`, and free it afterwards. `press` builds the pressed-down sketch instead. */
async function withPot<T>(
  params: PotParams,
  use: (solid: Manifold, layout: PotLayout, kernel: ManifoldToplevel) => T,
  press = 0,
): Promise<T> {
  const k = await loadKernel();
  const { layout, issues } = computePotLayout(params, press);
  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length > 0) throw new Error(`invalid parameters: ${errors.map((e) => e.message).join('; ')}`);
  const solid = buildPot(k, layout);
  try {
    return use(solid, layout, k);
  } finally {
    solid.delete();
  }
}

/** Basic health of the solid: watertight, one piece, the right size. */
function expectSoundPot(solid: Manifold, layout: PotLayout) {
  expect(solid.status()).toBe('NoError');
  expect(solid.isEmpty()).toBe(false);
  const pieces = solid.decompose();
  expect(pieces.length).toBe(1);
  pieces.forEach((p) => p.delete());
  // The drain is the only way through it.
  expect(solid.genus()).toBe(layout.drainRadius > 0 ? 1 : 0);

  const box = solid.boundingBox();
  expect(box.min[2]).toBeCloseTo(0, 5);
  expect(box.max[2]).toBeCloseTo(layout.top, 4);
  const widest = Math.max(...layout.rings.map((ring) => ring.radius));
  // Nothing reaches outside the outer surface, plates included.
  expect(Math.hypot(box.max[0], box.max[1])).toBeLessThan(widest * Math.SQRT2 + 1e-3);
  expect(box.max[0]).toBeLessThanOrEqual(widest + 1e-3);
}

/**
 * How far anything in a layer hangs out past what the layer below can carry,
 * in mm. A layer is carried as far as it leans by no more than `lean` degrees
 * from upright; whatever lies beyond that is eroded until it is gone, and the
 * depth that takes is the answer. Zero means the pot prints without support.
 */
function worstOverhang(solid: Manifold, height: number, lean: number): number {
  const layer = 0.2;
  const reach = layer * Math.tan((lean * Math.PI) / 180) + 0.02;
  let worst = 0;
  let below: CrossSection = solid.slice(layer / 2);
  for (let z = layer * 1.5; z < height; z += layer) {
    const here = solid.slice(z);
    const carried = below.offset(reach, 'Round');
    const hanging = here.subtract(carried);
    let depth = 0;
    let rest = hanging;
    while (!rest.isEmpty() && rest.area() > 1e-4 && depth < 3) {
      depth += 0.05;
      const next = hanging.offset(-depth, 'Round');
      if (rest !== hanging) rest.delete();
      rest = next;
    }
    if (rest !== hanging) rest.delete();
    worst = Math.max(worst, depth);
    hanging.delete();
    carried.delete();
    below.delete();
    below = here;
  }
  below.delete();
  return worst;
}

function solidAt(solid: Manifold, spots: Vec3[]): boolean[] {
  return solid.windingNumber(spots).map((w) => w !== 0);
}

const centroid = ([a, b, c]: [Vec3, Vec3, Vec3]): Vec3 => scale(add(add(a, b), c), 1 / 3);
/** A point on the outer face of a panel moved along its normal: positive is outward. */
const off = (facet: PotFacet, from: Vec3, distance: number): Vec3 => add(from, scale(facet.normal, distance));

describe('pot schema', () => {
  it('has a definition for every parameter, with its default in range', () => {
    expect(POT_PARAM_DEFS.map((d) => d.key).sort()).toEqual(Object.keys(DEFAULT_POT_PARAMS).sort());
    for (const def of POT_PARAM_DEFS) {
      expect(def.default).toBeGreaterThanOrEqual(def.min);
      expect(def.default).toBeLessThanOrEqual(def.max);
    }
  });

  it('normalises untrusted input', () => {
    const p = POT_SCHEMA.normalize({ sides: '7.6', height: 9999, nonsense: 3, wall: 'thick' });
    expect(p.sides).toBe(8);
    expect(p.height).toBe(POT_SCHEMA.def('height').max);
    expect(p.wall).toBe(DEFAULT_POT_PARAMS.wall);
    expect('nonsense' in p).toBe(false);
  });

  it('accepts every preset without complaint', () => {
    for (const preset of POT_PRESETS) {
      expect(POT_SCHEMA.normalize(preset.params), preset.id).toEqual(preset.params);
      expect(computePotLayout(preset.params).issues, preset.id).toEqual([]);
    }
  });
});

describe('pot layout', () => {
  it('alternates narrow and wide rings, each turned half a side from the last', () => {
    const { layout } = computePotLayout(DEFAULT_POT_PARAMS);
    expect(layout.rings.length).toBe(DEFAULT_POT_PARAMS.levels + 1);
    expect(layout.rings[0]!.z).toBe(0);
    expect(layout.rings[0]!.radius).toBe(DEFAULT_POT_PARAMS.baseDiameter / 2);
    layout.rings.forEach((ring, k) => expect(ring.phase).toBe(k % 2));
    for (let k = 1; k < layout.rings.length; k++) {
      const wider = layout.rings[k]!.radius > layout.rings[k - 1]!.radius;
      expect(wider).toBe(k % 2 === 1);
    }
    expect(layout.top).toBeCloseTo(DEFAULT_POT_PARAMS.height, 9);
  });

  it('puts each plate on the face of its panel that looks upward', () => {
    const { layout } = computePotLayout(DEFAULT_POT_PARAMS);
    for (const facet of potFacets(layout)) {
      expect(facet.up).toBe(facet.normal[2] < 0 ? 'inside' : 'outside');
      // The inner face is the outer one, a skin thickness in.
      const step = sub(facet.outer[0], facet.inner[0]);
      expect(step[0] * facet.normal[0] + step[1] * facet.normal[1] + step[2] * facet.normal[2]).toBeCloseTo(layout.skin, 9);
      expect(Math.hypot(...step)).toBeCloseTo(layout.skin, 9);
    }
  });

  it('reports the lean of the steepest panel, and refuses one no printer can build', () => {
    const { layout, issues } = computePotLayout(DEFAULT_POT_PARAMS);
    const leans = potFacets(layout).map((f) => (Math.asin(Math.abs(f.normal[2])) * 180) / Math.PI);
    expect(layout.steepestLean).toBeCloseTo(Math.max(...leans), 6);
    expect(layout.steepestLean).toBeLessThan(45);
    expect(issues).toEqual([]);

    const warned = computePotLayout({ ...DEFAULT_POT_PARAMS, pleatDepth: 8 });
    expect(warned.layout.steepestLean).toBeGreaterThan(45);
    expect(warned.issues.map((i) => i.level)).toEqual(['warning']);

    const refused = computePotLayout({ ...DEFAULT_POT_PARAMS, pleatDepth: 14 });
    expect(refused.issues.some((i) => i.level === 'error' && i.keys.includes('pleatDepth'))).toBe(true);
  });

  it('says how much softer a crease is than a panel: thickness cubed', () => {
    const { layout } = computePotLayout(DEFAULT_POT_PARAMS);
    expect(summarizePot(DEFAULT_POT_PARAMS, layout).hingeRatio).toBeCloseTo((1.0 / 0.5) ** 3, 9);
    const plain = { ...DEFAULT_POT_PARAMS, wall: 0.6, crease: 0.9 };
    const flat = computePotLayout(plain).layout;
    // A crease thicker than the panel is capped at the panel: one plain skin.
    expect(flat.skin).toBe(0.6);
    expect(flat.plate).toBe(0);
    expect(summarizePot(plain, flat).hingeRatio).toBe(1);
  });

  it('keeps the fold lines their length as the pot is pressed down', () => {
    const edge = (layout: PotLayout, k: number) => {
      const a = layout.rings[k]!;
      const b = layout.rings[k + 1]!;
      return Math.hypot(a.radius - b.radius * Math.cos(Math.PI / layout.sides), b.radius * Math.sin(Math.PI / layout.sides), b.z - a.z);
    };
    const printed = computePotLayout(DEFAULT_POT_PARAMS).layout;
    for (const press of [0.3, 0.7, 1]) {
      const pressed = computePotLayout(DEFAULT_POT_PARAMS, press).layout;
      expect(pressed.top).toBeLessThan(printed.top);
      for (let k = 0; k < DEFAULT_POT_PARAMS.levels; k++) expect(edge(pressed, k)).toBeCloseTo(edge(printed, k), 9);
    }
    const flat = computePotLayout(DEFAULT_POT_PARAMS, 1).layout;
    expect(flat.top).toBeCloseTo(printed.pressedHeight, 9);
    // Pressing it flat asks the rings to change size: that is the stretch.
    expect(printed.hoopStretch).toBeGreaterThan(0.02);
    expect(printed.hoopStretch).toBeLessThan(0.5);
  });
});

describe('folding flat', () => {
  const flat = POT_PRESETS.find((preset) => preset.id === 'flat')!.params;
  /** Length of the fold lines that run up one level, wherever its two rings have got to. */
  const edge = (rings: PotLayout['rings'], sides: number, k: number) => {
    const a = rings[k]!;
    const b = rings[k + 1]!;
    return Math.hypot(a.radius - b.radius * Math.cos(Math.PI / sides), b.radius * Math.sin(Math.PI / sides), b.z - a.z);
  };

  it('turns the first fold inward when asked, so the odd rings are the narrow ones', () => {
    const out = computePotLayout({ ...DEFAULT_POT_PARAMS, start: 0 }).layout.rings;
    const inward = computePotLayout({ ...DEFAULT_POT_PARAMS, start: 1 }).layout.rings;
    for (let k = 0; k < out.length; k++) {
      const depth = k % 2 === 1 ? DEFAULT_POT_PARAMS.pleatDepth : 0;
      expect(out[k]!.radius - inward[k]!.radius).toBeCloseTo(2 * depth, 9);
    }
  });

  it('says a straight pot cannot fold flat and a flared one can', () => {
    const straight = computePotLayout(DEFAULT_POT_PARAMS).layout.fold;
    expect(straight.nests).toBe(false);
    expect(straight.room).toBeLessThan(straight.needed);
    // With no flare at all the folded levels would lie exactly on top of each other.
    expect(computePotLayout({ ...DEFAULT_POT_PARAMS, flare: 0 }).layout.fold.room).toBe(0);

    const { layout, issues } = computePotLayout(flat);
    expect(issues).toEqual([]);
    expect(layout.fold.nests).toBe(true);
    expect(layout.steepestLean).toBeLessThanOrEqual(45);
    // Thicker panels need more room than there is.
    expect(computePotLayout({ ...flat, wall: 1.6 }).layout.fold.nests).toBe(false);
  });

  it('folds to the height of one level without changing a single length', () => {
    const layout = computePotLayout(flat).layout;
    const folded = foldRings(layout.rings, layout.sides, 1);
    for (let k = 0; k < layout.rings.length; k++) {
      expect(folded[k]!.radius).toBeCloseTo(layout.rings[k]!.radius, 12);
      expect(folded[k]!.z).toBeCloseTo(k % 2 === 1 ? layout.levelHeight : 0, 9);
    }
    for (let k = 0; k < flat.levels; k++) expect(edge(folded, layout.sides, k)).toBeCloseTo(edge(layout.rings, layout.sides, k), 9);
    expect(layout.fold.height).toBeCloseTo(layout.levelHeight, 9);
    expect(foldRings(layout.rings, layout.sides, 0)).toEqual(layout.rings);
  });

  it('turns the levels over one at a time from the top, the rings giving way to let each through', () => {
    const layout = computePotLayout(flat).layout;
    const h = layout.levelHeight;
    let last = layout.pleatTop;
    for (const share of [0.1, 0.25, 0.5, 0.6, 0.9]) {
      const rings = foldRings(layout.rings, layout.sides, share);
      // At most one level is part way over, and every level above it has gone.
      const stands = rings.slice(1).map((ring, k) => (ring.z - rings[k]!.z) / h);
      const moving = stands.flatMap((s, k) => (Math.abs(Math.abs(s) - 1) > 1e-9 ? [k] : []));
      expect(moving.length).toBeLessThanOrEqual(1);
      // The fold lines of the level that is turning keep their length: that is what sizes its rings.
      for (const k of moving) expect(edge(rings, layout.sides, k)).toBeCloseTo(edge(layout.rings, layout.sides, k), 6);
      const firstTurned = stands.findIndex((s) => s < 1 - 1e-9);
      for (let k = firstTurned + 2; k < stands.length; k += 2) expect(stands[k]).toBeCloseTo(-1, 9);
      expect(rings.at(-1)!.z).toBeLessThan(last);
      last = rings.at(-1)!.z;
      let stretch = 0;
      rings.forEach((ring, k) => (stretch = Math.max(stretch, Math.abs(ring.radius / layout.rings[k]!.radius - 1))));
      expect(stretch).toBeLessThanOrEqual(layout.fold.snap + 1e-9);
    }
    expect(layout.fold.snap).toBeGreaterThan(0.01);
    expect(layout.fold.snap).toBeLessThan(0.1);
  });

  it('builds the folded pot as one piece, the levels beside each other and not through each other', async () => {
    const kept = async (params: PotParams) =>
      withPot(params, (solid, layout, kernel) => {
        const folded = foldPot(kernel, layout, 1);
        try {
          expect(folded.status()).toBe('NoError');
          const pieces = folded.decompose();
          expect(pieces.length).toBe(1);
          pieces.forEach((p) => p.delete());
          const box = folded.boundingBox();
          expect(box.min[2]).toBeCloseTo(0, 5);
          expect(box.max[2]).toBeLessThan(layout.fold.height + 2 * params.wall);
          // Where two walls are drawn through each other the solid has less in it than the print.
          return folded.volume() / solid.volume();
        } finally {
          folded.delete();
        }
      });
    expect(await kept(flat)).toBeGreaterThan(0.9);
    // Fold a pot that has no room for it and a good deal of the wall lands on itself.
    expect(await kept(DEFAULT_POT_PARAMS)).toBeLessThan(0.87);
  });

  it('builds every stage of the fold', async () => {
    await withPot(flat, (_solid, layout, kernel) => {
      for (const share of [0.05, 0.3, 0.5, 0.75]) {
        const folded = foldPot(kernel, layout, share);
        try {
          expect(folded.status()).toBe('NoError');
          expect(folded.isEmpty()).toBe(false);
          const pieces = folded.decompose();
          expect(pieces.length).toBe(1);
          pieces.forEach((p) => p.delete());
        } finally {
          folded.delete();
        }
      }
    });
  });
});

describe('pot solid', () => {
  for (const preset of POT_PRESETS) {
    it(`${preset.id}: is one watertight solid of the right size that prints without support`, async () => {
      await withPot(preset.params, (solid, layout) => {
        expectSoundPot(solid, layout);
        expect(worstOverhang(solid, layout.top, Math.max(45, layout.steepestLean))).toBeLessThanOrEqual(0.05);
      });
    });
  }

  it('is a panel thick in the middle of each triangle, with the extra on the upward face', async () => {
    await withPot(DEFAULT_POT_PARAMS, (solid, layout) => {
      const { skin, plate } = layout;
      expect(plate).toBeCloseTo(0.5, 9);
      for (const facet of potFacets(layout)) {
        const c = centroid(facet.outer);
        const [outAir, outPlastic, inPlastic, inAir] =
          facet.up === 'outside'
            ? [plate + 0.08, plate - 0.08, -(skin - 0.08), -(skin + 0.08)]
            : [0.08, -0.08, -(skin + plate - 0.08), -(skin + plate + 0.08)];
        expect(solidAt(solid, [off(facet, c, outAir), off(facet, c, outPlastic), off(facet, c, inPlastic), off(facet, c, inAir)])).toEqual([
          false,
          true,
          true,
          false,
        ]);
      }
    });
  });

  it('is bare skin along the fold lines', async () => {
    await withPot(DEFAULT_POT_PARAMS, (solid, layout) => {
      const { skin } = layout;
      for (const facet of potFacets(layout)) {
        const c = centroid(facet.outer);
        for (let i = 0; i < 3; i++) {
          // Half way across the crease strip, in from the middle of each side.
          const a = facet.outer[i]!;
          const b = facet.outer[(i + 1) % 3]!;
          const mid = scale(add(a, b), 0.5);
          const toward = sub(c, mid);
          const spot = add(mid, scale(toward, layout.plateInset / 2 / Math.hypot(...toward)));
          const plateSide = facet.up === 'outside' ? 0.08 : -(skin + 0.08);
          const [inSkin, pastSkin] = solidAt(solid, [off(facet, spot, -skin / 2), off(facet, spot, plateSide)]);
          expect(inSkin).toBe(true);
          // On the inside a neighbouring panel can lap over the strip where the fold is a ridge; outside nothing can.
          if (facet.up === 'outside') expect(pastSkin).toBe(false);
        }
      }
    });
  });

  it('is as thick through a valley fold as beside it', async () => {
    await withPot({ ...DEFAULT_POT_PARAMS, wall: 0.8, crease: 0.8, drainHole: 0 }, (solid, layout) => {
      // Corners of a narrow ring are valleys from outside. Straight in from one,
      // the wall is a skin thick, give or take the facets of the fan.
      const ring = layout.rings[2]!;
      const corner: Vec3 = [ring.radius, 0, ring.z];
      expect(solidAt(solid, [[ring.radius - 0.9 * layout.skin, 0, ring.z], [ring.radius - 1.25 * layout.skin, 0, ring.z], add(corner, [0.05, 0, 0])])).toEqual([
        true,
        false,
        false,
      ]);
    });
  });

  it('has a floor, a drain through it, and a rim as thick as asked', async () => {
    await withPot(DEFAULT_POT_PARAMS, (solid, layout) => {
      const cosHalf = Math.cos(Math.PI / layout.sides);
      expect(solidAt(solid, [[10, 0, layout.floor - 0.1], [10, 0, layout.floor + 0.1], [0, 0, layout.floor / 2]])).toEqual([true, false, false]);
      // Across a flat of the top ring, near the top of the rim.
      const top = layout.rings.at(-1)!;
      const angle = ((0.5 + top.phase / 2) * 2 * Math.PI) / layout.sides;
      const at = (inFromFlat: number): Vec3 => {
        const r = top.radius * cosHalf - inFromFlat;
        return [r * Math.cos(angle), r * Math.sin(angle), layout.top - 0.3];
      };
      expect(solidAt(solid, [at(-0.05), at(0.05), at(DEFAULT_POT_PARAMS.rimWall - 0.05), at(DEFAULT_POT_PARAMS.rimWall + 0.05)])).toEqual([false, true, true, false]);
    });
    await withPot({ ...DEFAULT_POT_PARAMS, drainHole: 0, rimHeight: 0 }, (solid, layout) => {
      expectSoundPot(solid, layout);
      expect(layout.rim).toBeNull();
      expect(solidAt(solid, [[0, 0, layout.floor / 2]])).toEqual([true]);
    });
  });

  it('builds the pressed-down sketch as one piece, at the height the layout gives', async () => {
    for (const preset of POT_PRESETS) {
      for (const press of [0.5, 1]) {
        await withPot(preset.params, (solid, layout) => expectSoundPot(solid, layout), press);
      }
    }
  });
});

describe('pot parameter sweep', () => {
  it('builds a sound, printable pot for any accepted parameter set', async () => {
    const random = mulberry32(20261213);
    let built = 0;
    for (let attempt = 0; attempt < 200 && built < 24; attempt++) {
      const raw: Record<string, number> = {};
      for (const def of POT_PARAM_DEFS) raw[def.key] = def.min + random() * (def.max - def.min);
      const params = POT_SCHEMA.normalize(raw);
      const { issues } = computePotLayout(params);
      if (issues.some((i) => i.level === 'error')) continue;
      built++;
      await withPot(params, (solid, layout) => {
        expectSoundPot(solid, layout);
        expect(worstOverhang(solid, layout.top, Math.max(45, layout.steepestLean)), JSON.stringify(params)).toBeLessThanOrEqual(0.05);
      });
    }
    expect(built).toBe(24);
  }, 240_000);
});
