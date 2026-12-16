/**
 * Turns pot parameters into the rings the solid is built from, and reports
 * anything about a parameter set that will not work.
 *
 * Pure arithmetic with no dependency on the CAD kernel, like the wallet's
 * layout, so the UI can run it on every keystroke.
 *
 * The pot is a stack of rings. Each ring is a regular polygon lying flat at
 * some height, and each is turned half a side from the ring below. Joining a
 * ring to the next one therefore takes 2n triangles: n standing on the lower
 * ring with their points on the upper, and n hanging from the upper ring with
 * their points on the lower. Rings alternate narrow and wide, so the wall
 * zigzags in and out as it climbs: a circular accordion.
 *
 * z is up and the axis of the pot is the z axis. Radii are to the corners.
 */

import type { PotIssue, PotParams } from './params.ts';

export type Vec3 = [number, number, number];
export type Triangle = [Vec3, Vec3, Vec3];

export interface Ring {
  /** Centre to corner. */
  radius: number;
  z: number;
  /** 1 when the ring is turned half a side. */
  phase: 0 | 1;
}

/** Lean, from upright, of the steepest panel when the pot is pressed as far as the sketch goes. */
const PRESSED_LEAN = 75;
/** Past this the kernel is asked for a wall the printer cannot make at all. */
const MAX_LEAN = 50;
/** The usual limit for printing without support. */
const SAFE_LEAN = 45;
const MIN_LEVEL = 3;
/** Flat left on top of a plate, at least, for it to be worth making. */
const MIN_PLATE_FLAT = 0.4;
/** Slack asked for, over the bare thickness of the panels, before a pot is said to fold flat. */
const FOLD_SLACK = 1.2;
/** A level on its way through flat is drawn no flatter than this share of its height. */
const FLATTEST = 0.04;

export interface PotFacet {
  /** The triangle on the outer surface, counter-clockwise from outside. */
  outer: Triangle;
  /** The same triangle on the inner surface: the outer one moved a skin thickness along its normal. */
  inner: Triangle;
  /** Unit normal of the outer triangle, pointing away from the axis. */
  normal: Vec3;
  /** Which face looks upward, and so which face a plate can stand on. */
  up: 'inside' | 'outside';
}

export interface PotLayout {
  sides: number;
  /** Outer surface: `rings[0]` is on the bed, the last is the top of the pleats. */
  rings: Ring[];
  /**
   * Rings that follow the inner surface, ring for ring. The true inner surface
   * is not made of rings (see pot.ts), so these are close rather than exact.
   * They are for dimensions: the opening and the volume.
   */
  inner: Ring[];
  /**
   * One more ring past each end, the mirror image of the ring inside it. The
   * wall is made a level too long and cut back, so both ends are cut clean.
   */
  below: Ring;
  above: Ring;
  /** z of the top of the pleats, where the rim starts. */
  pleatTop: number;
  /** z of the top of the print. */
  top: number;
  levelHeight: number;
  floor: number;
  /** Thickness of the wall along the fold lines. */
  skin: number;
  /** Height of the plates above the skin. 0 when the wall is all skin. */
  plate: number;
  /** How far a plate's foot stands back from the edges of its triangle. */
  plateInset: number;
  /** Null when there is no rim. `innerRadius` is to the corners. */
  rim: { height: number; innerRadius: number } | null;
  drainRadius: number;
  /** Lean of the steepest panel from upright, in degrees. */
  steepestLean: number;
  /** Height of the whole pot with every level pressed as flat as the sketch goes. */
  pressedHeight: number;
  /** Largest change in the size of any ring on the way there, as a fraction. */
  hoopStretch: number;
  fold: PotFold;
}

/**
 * Folding flat, as opposed to being squashed. A level keeps every one of its
 * lengths if it is turned upside down, so a pot with every other level turned
 * over is a second shape the same triangles fit without strain: the rings lie
 * at two heights, one inside the next, like a collapsible cup. Whether the
 * wall has room to lie there is what this works out. Levels are counted from
 * 0 at the base, and it is the odd ones that turn.
 */
export interface PotFold {
  /** Whether the turned levels have room to lie between their neighbours. */
  nests: boolean;
  /** How far apart one folded level and the next are half way up, flat to flat: one level's worth of flare. */
  room: number;
  /** The most that two levels lying face to face have between them there, with some slack. */
  needed: number;
  /** Height of the whole pot folded, rim included. */
  height: number;
  /** How far a ring has to stretch, as a fraction, to let a level through flat on its way over. */
  snap: number;
}

export interface PotSummary {
  height: number;
  /** Corner to corner at the widest ring. */
  widest: number;
  /** Flat to flat across the narrowest point inside, above the base. */
  opening: number;
  volumeMl: number;
  levelHeight: number;
  steepestLean: number;
  /** How many times stiffer a panel is in bending than a crease. */
  hingeRatio: number;
  pressedHeight: number;
  hoopStretch: number;
  fold: PotFold;
}

export function computePotLayout(p: PotParams, press = 0): { layout: PotLayout; issues: PotIssue[] } {
  const issues: PotIssue[] = [];
  const n = p.sides;
  const levels = p.levels;
  const cosHalf = Math.cos(Math.PI / n);

  const rimHeight = p.rimHeight;
  if ((p.height - rimHeight) / levels < MIN_LEVEL) {
    issues.push({
      level: 'error',
      message: `Each level needs at least ${MIN_LEVEL} mm of height. Raise Height, or lower Levels or Rim height.`,
      keys: ['height', 'levels', 'rimHeight'],
    });
  }
  const levelHeight = Math.max((p.height - rimHeight) / levels, 1);

  // Every other ring is set out from the cone by the pleat depth, or in.
  const pleat = p.start === 1 ? -p.pleatDepth : p.pleatDepth;
  const printed: Ring[] = [];
  for (let k = 0; k <= levels; k++) {
    const z = k * levelHeight;
    printed.push({
      radius: p.baseDiameter / 2 + z * Math.tan(rad(p.flare)) + (k % 2 === 1 ? pleat : 0),
      z,
      phase: (k % 2) as 0 | 1,
    });
  }

  const leans: number[] = [];
  for (let k = 0; k < levels; k++) leans.push(Math.atan(steepestRun(printed[k]!, printed[k + 1]!, cosHalf) / levelHeight));
  const steepest = deg(Math.max(...leans));

  // --- Folding flat -----------------------------------------------------------

  // Folded, the wall is a zigzag between two heights that works its way
  // outward, and each level lies against the next: outside to outside where
  // they join at a narrow ring, inside to inside at a wide one. Half way up,
  // the two are as far apart as one level of flare. What has to fit between
  // them is whatever each carries on the face turned to the other: its skin
  // and any plate on the inside, or any plate on the outside.
  const skinThickness = Math.min(p.crease, p.wall);
  const plateHeight = Math.max(p.wall - skinThickness, 0);
  const faces = (k: number): { inside: number; outside: number } => {
    const a = printed[k]!;
    const b = printed[k + 1]!;
    const across = { inside: 0, outside: 0 };
    // Panels standing on the lower ring, then panels hanging from the upper.
    for (const run of [b.radius - a.radius * cosHalf, b.radius * cosHalf - a.radius]) {
      const slope = Math.hypot(run, levelHeight) / levelHeight;
      const out = run > 0;
      across.inside = Math.max(across.inside, (skinThickness + (out ? plateHeight : 0)) * slope);
      across.outside = Math.max(across.outside, (out ? 0 : plateHeight) * slope);
    }
    return across;
  };
  const room = levelHeight * Math.tan(rad(p.flare)) * cosHalf;
  let needed = 0;
  let snap = 0;
  for (let k = 1; k < levels; k++) {
    const below = faces(k - 1);
    const here = faces(k);
    needed = Math.max(needed, FOLD_SLACK * (k % 2 === 1 ? below.outside + here.outside : below.inside + here.inside));
    if (k % 2 === 1) snap = Math.max(snap, ringStrain(printed[k]!.radius, printed[k + 1]!.radius, cosHalf, levelHeight, 0));
  }
  const folded = foldRings(printed, n, 1);
  const fold: PotFold = {
    nests: room >= needed,
    room,
    needed,
    height: Math.max(...folded.map((ring) => ring.z), folded[levels]!.z + rimHeight),
    snap,
  };

  const flat = pressRings(printed, cosHalf, 1);
  const rings = press > 0 ? pressRings(printed, cosHalf, Math.min(1, press)) : printed;
  const pressedHeight = flat.at(-1)!.z + rimHeight;
  let hoopStretch = 0;
  for (let k = 0; k <= levels; k++) hoopStretch = Math.max(hoopStretch, Math.abs(flat[k]!.radius / printed[k]!.radius - 1));

  if (steepest > MAX_LEAN) {
    issues.push({
      level: 'error',
      message: `The steepest panels lean ${steepest.toFixed(0)}° from upright, more than a printer can build without support. Raise Height, or lower Pleat depth, Flare or Levels.`,
      keys: ['pleatDepth', 'height', 'levels', 'flare'],
    });
  } else if (steepest > SAFE_LEAN + 1e-6) {
    issues.push({
      level: 'warning',
      message: `The steepest panels lean ${steepest.toFixed(0)}° from upright. Past 45° the underside starts to droop, more so in TPU.`,
      keys: ['pleatDepth', 'height', 'levels', 'flare'],
    });
  }

  // --- The inner surface ------------------------------------------------------

  const skin = Math.min(p.crease, p.wall);
  const plate = p.wall - skin < 0.05 ? 0 : p.wall - skin;
  const last = rings.length - 1;
  const mirror = (ring: Ring, about: Ring): Ring => ({ radius: ring.radius, z: 2 * about.z - ring.z, phase: ring.phase });
  const belowOuter = mirror(rings[1]!, rings[0]!);
  const aboveOuter = mirror(rings[last - 1]!, rings[last]!);
  const inner = offsetRings([belowOuter, ...rings, aboveOuter], n, skin);

  let sound = inner.every((ring) => ring.radius > 0);
  for (let k = 0; k < last; k++) sound &&= inner[k + 1]!.z > inner[k]!.z + 0.5;
  if (!sound && press === 0) {
    issues.push({
      level: 'error',
      message: 'The pleats are too sharp for a wall this thick: the inside faces would run into each other. Lower Crease thickness or Pleat depth, or raise Height.',
      keys: ['crease', 'pleatDepth', 'height'],
    });
  }

  const rimInner = rings[last]!.radius - Math.max(skin, p.rimWall / cosHalf);
  const rim = rimHeight > 0 ? { height: rimHeight, innerRadius: rimInner } : null;

  const layout: PotLayout = {
    sides: n,
    rings,
    inner,
    below: belowOuter,
    above: aboveOuter,
    pleatTop: rings[last]!.z,
    top: rings[last]!.z + (rim?.height ?? 0),
    levelHeight,
    floor: p.floor,
    skin,
    plate,
    plateInset: p.creaseWidth / 2,
    rim,
    drainRadius: p.drainHole / 2,
    steepestLean: steepest,
    pressedHeight,
    hoopStretch,
    fold,
  };

  const facets = potFacets(layout);

  // --- What will not work -----------------------------------------------------

  if (levelHeight < p.floor + 1.5) {
    issues.push({
      level: 'error',
      message: 'The floor takes up most of the first level. Lower Floor or Levels, or raise Height.',
      keys: ['floor', 'levels', 'height'],
    });
  }

  const baseClear = inner[0]!.radius * cosHalf;
  if (Math.min(...inner.map((ring) => ring.radius)) * cosHalf < 8) {
    issues.push({
      level: 'error',
      message: 'There is no room left inside. Raise Base diameter.',
      keys: ['baseDiameter'],
    });
  } else if (layout.drainRadius > 0 && layout.drainRadius > baseClear - 3) {
    issues.push({
      level: 'error',
      message: `The drain hole takes up the whole floor. Keep it under ${Math.floor(2 * (baseClear - 3))} mm, or raise Base diameter.`,
      keys: ['drainHole', 'baseDiameter'],
    });
  }

  if (plate > 0 && facets.some((facet) => !plateFits(facet, layout))) {
    issues.push({
      level: 'warning',
      message: 'Some panels are too small to carry a plate and are left as plain skin. Lower Crease width, Sides or Levels to give them room.',
      keys: ['creaseWidth', 'sides', 'levels'],
    });
  }

  return { layout, issues: press === 0 ? issues : [] };
}

export function summarizePot(p: PotParams, layout: PotLayout): PotSummary {
  const n = layout.sides;
  const cosHalf = Math.cos(Math.PI / n);
  const inside = layout.rim ? [...layout.inner.slice(1), { ...layout.inner.at(-1)!, radius: layout.rim.innerRadius }] : layout.inner.slice(1);

  // Volume inside, by the prismatoid rule on each level: exact for these shapes.
  let volume = 0;
  for (let k = 0; k + 1 < layout.inner.length; k++) {
    const a = layout.inner[k]!;
    const b = layout.inner[k + 1]!;
    // The section half way up passes through the middle of every fold line.
    const middle: [number, number][] = [];
    const facets = bandFacets(a, b, n);
    for (let i = 0; i < n; i++) {
      const [p0, p1, q] = facets[2 * i]!;
      middle.push([(p0[0] + q[0]) / 2, (p0[1] + q[1]) / 2], [(p1[0] + q[0]) / 2, (p1[1] + q[1]) / 2]);
    }
    volume += ((b.z - a.z) / 6) * (polygonArea(a.radius, n) + 4 * shoelace(middle) + polygonArea(b.radius, n));
  }
  volume -= layout.floor * polygonArea(layout.inner[0]!.radius, n);
  if (layout.rim) volume += layout.rim.height * polygonArea(layout.rim.innerRadius, n);

  return {
    height: layout.top,
    widest: 2 * Math.max(...layout.rings.map((ring) => ring.radius)),
    opening: 2 * cosHalf * Math.min(...inside.map((ring) => ring.radius)),
    volumeMl: volume / 1000,
    levelHeight: layout.levelHeight,
    steepestLean: layout.steepestLean,
    hingeRatio: (Math.max(p.wall, layout.skin) / layout.skin) ** 3,
    pressedHeight: layout.pressedHeight,
    hoopStretch: layout.hoopStretch,
    fold: layout.fold,
  };
}

// --- Rings and triangles ------------------------------------------------------

export function ringPoint(ring: Ring, sides: number, i: number): Vec3 {
  const angle = ((i + ring.phase / 2) * 2 * Math.PI) / sides;
  return [ring.radius * Math.cos(angle), ring.radius * Math.sin(angle), ring.z];
}

/**
 * The triangles that join one ring to the next, as corners named by ring
 * (0 lower, 1 upper) and position round it. Counter-clockwise from outside.
 * Even entries stand on the lower ring; odd entries hang from the upper.
 */
export function bandCorners(lower: Ring, upper: Ring, sides: number): [[0 | 1, number], [0 | 1, number], [0 | 1, number]][] {
  // The corner of the upper ring that sits over the side from i to i + 1.
  const over = lower.phase === 0 && upper.phase === 1 ? 0 : 1;
  const out: [[0 | 1, number], [0 | 1, number], [0 | 1, number]][] = [];
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    out.push([[0, i], [0, next], [1, (i + over) % sides]]);
    out.push([[0, over === 0 ? next : i], [1, next], [1, i]]);
  }
  return out;
}

export function bandFacets(lower: Ring, upper: Ring, sides: number): Triangle[] {
  const point = ([ring, i]: [0 | 1, number]): Vec3 => ringPoint(ring === 0 ? lower : upper, sides, i);
  return bandCorners(lower, upper, sides).map(([a, b, c]) => [point(a), point(b), point(c)]);
}

/** One level's triangles, each with the same triangle a skin thickness inside it. */
export function bandPanels(lower: Ring, upper: Ring, layout: PotLayout): PotFacet[] {
  return bandFacets(lower, upper, layout.sides).map((outer) => {
    const normal = unitNormal(outer);
    const inner = outer.map((v) => sub(v, scale(normal, layout.skin))) as Triangle;
    // A panel that leans outward shows its inside face to the sky.
    return { outer, inner, normal, up: normal[2] < -1e-6 ? 'inside' : 'outside' };
  });
}

/** Every triangle of the wall, on both surfaces. */
export function potFacets(layout: PotLayout): PotFacet[] {
  const out: PotFacet[] = [];
  for (let k = 0; k + 1 < layout.rings.length; k++) out.push(...bandPanels(layout.rings[k]!, layout.rings[k + 1]!, layout));
  return out;
}

/**
 * The plate that stands on a panel: its foot, set back from the fold lines,
 * and its top, set back again by its own height so that every side slopes at
 * 45°. On the face that looks upward, no side of it then overhangs by more
 * than 45° however the panel leans. Null when the panel is too small.
 */
export function plateOutline(facet: PotFacet, layout: PotLayout): { foot: Triangle; top: Triangle; rise: Vec3 } | null {
  if (!plateFits(facet, layout)) return null;
  const base = facet.up === 'outside' ? facet.outer : facet.inner;
  const sign = facet.up === 'outside' ? 1 : -1;
  const n = unitNormal(base);
  const rise: Vec3 = [sign * n[0], sign * n[1], sign * n[2]];
  const lift = (t: Triangle): Triangle => t.map((v) => add(v, scale(rise, layout.plate))) as Triangle;
  return { foot: inset(base, layout.plateInset), top: lift(inset(base, layout.plateInset + layout.plate)), rise };
}

function plateFits(facet: PotFacet, layout: PotLayout): boolean {
  const base = facet.up === 'outside' ? facet.outer : facet.inner;
  return layout.plate > 0 && inradius(base) >= layout.plateInset + layout.plate + MIN_PLATE_FLAT;
}

// --- Pressing it down ---------------------------------------------------------

/** The larger of the two leans in a level, as a horizontal run. */
function steepestRun(lower: Ring, upper: Ring, cosHalf: number): number {
  // Panels standing on the lower ring run from the middle of its side to a
  // corner of the upper; panels hanging from the upper ring, the reverse.
  return Math.max(Math.abs(upper.radius - lower.radius * cosHalf), Math.abs(upper.radius * cosHalf - lower.radius));
}

/**
 * A sketch of the pot pressed down from the top: every level made shorter by
 * the same share of its travel, and each ring resized in turn so that the
 * fold lines running up the wall keep their length. `press` runs from 0, as
 * printed, to 1, where the steepest panels are nearly flat.
 *
 * Real rings cannot change size without stretching, which is the point: the
 * change this needs is the stretch the material has to give.
 */
function pressRings(rings: Ring[], cosHalf: number, press: number): Ring[] {
  const out: Ring[] = [rings[0]!];
  for (let k = 0; k + 1 < rings.length; k++) {
    const a = rings[k]!;
    const b = rings[k + 1]!;
    const h = b.z - a.z;
    const slant = Math.hypot(steepestRun(a, b, cosHalf), h);
    const pressed = h - press * Math.max(0, h - slant * Math.cos(rad(PRESSED_LEAN)));
    const edge2 = a.radius ** 2 + b.radius ** 2 - 2 * a.radius * b.radius * cosHalf + h ** 2;
    const from = out[k]!;
    const reach = Math.sqrt(Math.max(0, edge2 - pressed ** 2 - from.radius ** 2 * (1 - cosHalf ** 2)));
    const side = b.radius >= a.radius * cosHalf ? 1 : -1;
    out.push({ radius: from.radius * cosHalf + side * reach, z: from.z + pressed, phase: b.phase });
  }
  return out;
}

// --- Folding it flat ----------------------------------------------------------

/**
 * How much two rings have to change size, as a fraction, the wider growing
 * and the narrower shrinking, for the fold lines between them to keep their
 * length when the rings are `to` apart instead of `from`.
 */
function ringStrain(lower: number, upper: number, cosHalf: number, from: number, to: number): number {
  const way = upper >= lower ? 1 : -1;
  const edge2 = (strain: number, h: number) => {
    const a = lower * (1 - way * strain);
    const b = upper * (1 + way * strain);
    return a * a + b * b - 2 * a * b * cosHalf + h * h;
  };
  const want = edge2(0, from);
  if (edge2(0, to) >= want) return 0;
  let low = 0;
  let high = 0.9;
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (edge2(mid, to) < want) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * The rings of the pot on its way to being folded flat. `share` runs from 0,
 * as printed, to 1, where every odd level has been turned over. They go one
 * at a time, the top one first, as they do under a hand. At 0 and at 1 every
 * ring is its own size and every panel its own shape; in between, the two
 * rings of the level that is turning give way to let it through, by as much
 * as keeps its own fold lines their length.
 */
export function foldRings(rings: Ring[], sides: number, share: number): Ring[] {
  const cosHalf = Math.cos(Math.PI / sides);
  const levels = rings.length - 1;
  const turning = Math.floor(levels / 2);
  const done = Math.min(1, Math.max(0, share)) * turning;
  const out = rings.map((ring) => ({ ...ring }));
  for (let k = 0; k < levels; k++) {
    const a = rings[k]!;
    const b = rings[k + 1]!;
    const h = b.z - a.z;
    let stands = 1;
    if (k % 2 === 1) {
      const turn = Math.min(1, Math.max(0, done - (turning - 1 - (k - 1) / 2)));
      stands = 1 - 2 * turn;
      if (turn > 0 && turn < 1) {
        if (Math.abs(stands) < FLATTEST) stands = stands < 0 ? -FLATTEST : FLATTEST;
        const strain = (b.radius >= a.radius ? 1 : -1) * ringStrain(a.radius, b.radius, cosHalf, h, stands * h);
        out[k]!.radius = a.radius * (1 - strain);
        out[k + 1]!.radius = b.radius * (1 + strain);
      }
    }
    out[k + 1]!.z = out[k]!.z + stands * h;
  }
  return out;
}

// --- Offsetting the surface ---------------------------------------------------

/**
 * Rings that follow a surface a given distance inside this one. Takes the
 * rings with one extra at each end and returns one for each ring between them.
 *
 * Six triangles meet at every corner, in four different planes, so no single
 * point is the same distance inside all of them, and a surface made of rings
 * cannot be an exact offset. Each corner is moved to the point that comes
 * closest, in the least-squares sense.
 */
function offsetRings(extended: Ring[], sides: number, distance: number): Ring[] {
  const out: Ring[] = [];
  for (let j = 1; j + 1 < extended.length; j++) {
    const ring = extended[j]!;
    const corner = ringPoint(ring, sides, 0);
    const touching = [...bandFacets(extended[j - 1]!, ring, sides), ...bandFacets(ring, extended[j + 1]!, sides)].filter(
      (triangle) => triangle.some((v) => Math.hypot(v[0] - corner[0], v[1] - corner[1], v[2] - corner[2]) < 1e-9),
    );
    // Minimise the sum of (n·d + distance)² over the move d.
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]] as [Vec3, Vec3, Vec3];
    const rhs: Vec3 = [0, 0, 0];
    for (const triangle of touching) {
      const normal = unitNormal(triangle);
      for (let r = 0; r < 3; r++) {
        rhs[r] = rhs[r]! - distance * normal[r]!;
        for (let c = 0; c < 3; c++) m[r]![c] = m[r]![c]! + normal[r]! * normal[c]!;
      }
    }
    const moved = add(corner, solve3(m, rhs));
    out.push({ radius: Math.hypot(moved[0], moved[1]), z: moved[2], phase: ring.phase });
  }
  return out;
}

// --- Small vector helpers -----------------------------------------------------

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function unitNormal([a, b, c]: Triangle): Vec3 {
  const n = cross(sub(b, a), sub(c, a));
  return scale(n, 1 / Math.hypot(n[0], n[1], n[2]));
}

function sideLengths([a, b, c]: Triangle): Vec3 {
  const len = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // Each length is of the side opposite the corner in the same position.
  return [len(b, c), len(c, a), len(a, b)];
}

function inradius(triangle: Triangle): number {
  const [la, lb, lc] = sideLengths(triangle);
  const s = (la + lb + lc) / 2;
  return Math.sqrt(Math.max(0, ((s - la) * (s - lb) * (s - lc)) / s));
}

/** A triangle with every side moved inward by `distance`: the same shape, shrunk toward its incentre. */
function inset(triangle: Triangle, distance: number): Triangle {
  const [la, lb, lc] = sideLengths(triangle);
  const [a, b, c] = triangle;
  const sum = la + lb + lc;
  const centre = scale(add(add(scale(a, la), scale(b, lb)), scale(c, lc)), 1 / sum);
  const keep = 1 - distance / inradius(triangle);
  return triangle.map((v) => add(centre, scale(sub(v, centre), keep))) as Triangle;
}

function solve3(m: [Vec3, Vec3, Vec3], rhs: Vec3): Vec3 {
  const det = dot(m[0], cross(m[1], m[2]));
  const column = (i: number): [Vec3, Vec3, Vec3] => m.map((row, r) => row.map((v, c) => (c === i ? rhs[r]! : v))) as [Vec3, Vec3, Vec3];
  const of = (k: [Vec3, Vec3, Vec3]) => dot(k[0], cross(k[1], k[2]));
  return [of(column(0)) / det, of(column(1)) / det, of(column(2)) / det];
}

function polygonArea(radius: number, sides: number): number {
  return (sides / 2) * radius * radius * Math.sin((2 * Math.PI) / sides);
}

function shoelace(points: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[(i + 1) % points.length]!;
    area += x0 * y1 - x1 * y0;
  }
  return Math.abs(area) / 2;
}

function rad(d: number): number {
  return (d * Math.PI) / 180;
}

function deg(r: number): number {
  return (r * 180) / Math.PI;
}
