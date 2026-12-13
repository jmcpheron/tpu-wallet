/**
 * Builds the pleated pot as a solid, in the pose it is printed in: standing
 * on its base.
 *
 * The wall is a skin of one thickness everywhere. Each triangle of the outer
 * surface is given that thickness inward, along its own normal, as a slab.
 * Where two slabs meet along a fold that is a valley seen from outside, they
 * part on the inside and leave a wedge; that is filled with a fan, and the
 * corners where fans meet with a cap, so the wall is as thick through a fold
 * as it is beside one. The wall is made a level too long at each end and cut
 * back to the bed and to the top, and trimmed to the outer surface.
 *
 * Where the panels are thicker than the creases, each triangle also gets a
 * plate on whichever of its faces looks upward, set back from the fold lines,
 * so the skin is left bare exactly where the wall has to bend.
 *
 * See layout.ts for the rings, and docs/pot.md for why it is this shape.
 */

import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { Arena } from '../arena.ts';
import {
  add,
  bandCorners,
  bandPanels,
  dot,
  plateOutline,
  potFacets,
  ringPoint,
  scale,
  sub,
  type PotFacet,
  type PotLayout,
  type Ring,
  type Vec3,
} from './layout.ts';

/** How far plates reach into the skin, and the wall into the rim, so unions overlap in volume. */
const OVERLAP = 0.05;
/** Margin by which cutters overshoot the part, so no cutter face is flush with it. */
const MARGIN = 1;
/** Steps in the fan that fills a valley fold on the inside. */
const FAN_STEPS = 4;
const DRAIN_SEGMENTS = 48;

export function buildPot(kernel: ManifoldToplevel, layout: PotLayout): Manifold {
  const arena = new Arena();
  try {
    const result = build(kernel, layout, arena);
    arena.release(result);
    return result;
  } catch (err) {
    arena.release();
    throw err;
  }
}

function build(kernel: ManifoldToplevel, lay: PotLayout, arena: Arena): Manifold {
  const { Manifold: M, Mesh64 } = kernel;
  const t = <T extends { delete(): void }>(item: T): T => arena.track(item);
  const n = lay.sides;
  const hull = (points: Vec3[]): Manifold => t(M.hull(points));

  /** Keep the part of a solid between two heights. */
  const between = (solid: Manifold, z0: number, z1: number): Manifold =>
    t(t(solid.trimByPlane([0, 0, 1], z0)).trimByPlane([0, 0, -1], -z1));

  /** A closed solid whose side is the triangles between each ring and the next, capped flat at both ends. */
  const stack = (rings: Ring[]): Manifold => {
    const points: number[] = [];
    const triangles: number[] = [];
    for (const ring of rings) for (let i = 0; i < n; i++) points.push(...ringPoint(ring, n, i));
    const index = (ring: number, i: number) => ring * n + i;
    for (let k = 0; k + 1 < rings.length; k++) {
      for (const corners of bandCorners(rings[k]!, rings[k + 1]!, n)) {
        for (const [ring, i] of corners) triangles.push(index(k + ring, i));
      }
    }
    const last = rings.length - 1;
    const centre = points.length / 3;
    points.push(0, 0, rings[0]!.z, 0, 0, rings[last]!.z);
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      triangles.push(centre, index(0, next), index(0, i));
      triangles.push(centre + 1, index(last, i), index(last, next));
    }
    // Double precision, so these faces are the very ones the slabs are built on.
    const mesh = new Mesh64({ numProp: 3, vertProperties: new Float64Array(points), triVerts: new Uint32Array(triangles) });
    return t(new M(mesh));
  };

  const ringPoints = (ring: Ring): Vec3[] => Array.from({ length: n }, (_, i) => ringPoint(ring, n, i));
  const topRing = lay.rings.at(-1)!;

  // --- The skin ---------------------------------------------------------------

  const extended = [lay.below, ...lay.rings, lay.above];
  const panels: PotFacet[] = [];
  for (let k = 0; k + 1 < extended.length; k++) panels.push(...bandPanels(extended[k]!, extended[k + 1]!, lay));

  const skin: Manifold[] = panels.map((panel) => hull([...panel.outer, ...panel.inner]));
  for (const points of jointFillers(panels, lay.skin)) skin.push(hull(points));

  // Where a pleat is sharper than a right angle, the end of one slab comes out
  // through the face of the next. Keeping only what is inside the outer
  // surface puts that right, whatever the angle.
  const wall = t(t(M.union(skin)).intersect(stack(extended)));
  const parts: Manifold[] = [between(wall, 0, lay.pleatTop + (lay.rim ? OVERLAP : 0))];

  // One level of the outside is the convex hull of its two rings, so the floor
  // is simply the bottom slice of the first.
  parts.push(between(hull([...ringPoints(lay.rings[0]!), ...ringPoints(lay.rings[1]!)]), 0, lay.floor));

  // --- Plates -----------------------------------------------------------------

  if (lay.plate > 0) {
    for (const facet of potFacets(lay)) {
      const plate = plateOutline(facet, lay);
      if (!plate) continue;
      const sunk = plate.foot.map((v) => sub(v, scale(plate.rise, OVERLAP)));
      parts.push(hull([...sunk, ...plate.foot, ...plate.top]));
    }
  }

  // --- Rim --------------------------------------------------------------------

  if (lay.rim) {
    // The top ring carried straight up. Inside, it starts as thin as the skin
    // and thickens by leaning in at 45°, so the step is not an overhang.
    const at = (radius: number, z: number): Ring => ({ radius, z, phase: topRing.phase });
    const start = topRing.radius - lay.skin;
    const lean = Math.min(start - lay.rim.innerRadius, lay.rim.height + MARGIN);
    const bore = [at(start, lay.pleatTop - MARGIN), at(start, lay.pleatTop)];
    if (lean > 1e-6) bore.push(at(start - lean, lay.pleatTop + lean));
    if (lay.pleatTop + lean < lay.top + MARGIN - 1e-6) bore.push(at(start - lean, lay.top + MARGIN));
    const band = hull([...ringPoints(topRing), ...ringPoints(at(topRing.radius, lay.top))]);
    parts.push(t(band.subtract(stack(bore))));
  }

  let pot = t(M.union(parts));
  if (lay.drainRadius > 0) {
    const drill = t(t(M.cylinder(lay.floor + 2 * MARGIN, lay.drainRadius, lay.drainRadius, DRAIN_SEGMENTS)).translate([0, 0, -MARGIN]));
    pot = t(pot.subtract(drill));
  }
  return pot;
}

/**
 * What fills the inside of the folds: for each valley fold a fan of points
 * round the fold line, and for each corner a cap over the ends of the fans
 * that meet there. Each entry is a set of points whose convex hull is one
 * filler.
 *
 * Each filler also takes in a sliver of the slabs it joins, so that it
 * overlaps them in volume instead of only touching them face to face.
 */
function jointFillers(panels: PotFacet[], thickness: number): Vec3[][] {
  interface Side {
    normal: Vec3;
    apex: Vec3;
    centre: Vec3;
  }
  const key = (v: Vec3) => v.map((x) => Math.round(x * 1e5)).join(',');
  const folds = new Map<string, { a: Vec3; b: Vec3; sides: Side[] }>();
  const corners = new Map<string, { at: Vec3; ways: Vec3[]; laps: Vec3[] }>();
  const corner = (at: Vec3) => {
    let entry = corners.get(key(at));
    if (!entry) corners.set(key(at), (entry = { at, ways: [], laps: [] }));
    return entry;
  };
  /** A point and the one under it, a little way into a panel from one of its corners. */
  const lap = (from: Vec3, side: Side): Vec3[] => {
    const inward = add(from, scale(unit(sub(side.centre, from)), OVERLAP));
    return [inward, sub(inward, scale(side.normal, thickness))];
  };

  for (const panel of panels) {
    const [p, q, r] = panel.outer;
    const centre = scale(add(add(p, q), r), 1 / 3);
    for (let i = 0; i < 3; i++) {
      const a = panel.outer[i]!;
      const b = panel.outer[(i + 1) % 3]!;
      const side: Side = { normal: panel.normal, apex: panel.outer[(i + 2) % 3]!, centre };
      const id = [key(a), key(b)].sort().join('|');
      let fold = folds.get(id);
      if (!fold) folds.set(id, (fold = { a, b, sides: [] }));
      fold.sides.push(side);
      corner(a).ways.push(panel.normal);
      corner(a).laps.push(...lap(a, side));
    }
  }

  const fillers: Vec3[][] = [];
  for (const { a, b, sides } of folds.values()) {
    if (sides.length !== 2) continue;
    const [one, two] = sides as [Side, Side];
    // A valley from outside: the far corner of one panel stands proud of the other's plane.
    if (dot(one.normal, sub(two.apex, a)) < 1e-7) continue;
    const fan: Vec3[] = [];
    for (let s = 0; s <= FAN_STEPS; s++) fan.push(unit(add(scale(one.normal, FAN_STEPS - s), scale(two.normal, s))));
    fillers.push([
      a,
      b,
      ...fan.flatMap((way) => [sub(a, scale(way, thickness)), sub(b, scale(way, thickness))]),
      ...sides.flatMap((side) => [...lap(a, side), ...lap(b, side)]),
    ]);
    corner(a).ways.push(...fan);
    corner(b).ways.push(...fan);
  }
  for (const { at, ways, laps } of corners.values()) {
    const mean = unit(ways.reduce((sum, way) => add(sum, way), [0, 0, 0] as Vec3));
    fillers.push([at, ...[...ways, mean].map((way) => sub(at, scale(way, thickness))), ...laps]);
  }
  return fillers;
}

function unit(v: Vec3): Vec3 {
  return scale(v, 1 / Math.hypot(v[0], v[1], v[2]));
}
