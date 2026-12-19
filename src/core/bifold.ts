/**
 * Builds the bifold wallet as a solid, in the pose it is printed in.
 *
 * The wallet prints standing on its bottom edge, folded almost shut, so every
 * wall is vertical and every compartment is a gap that opens upward. Seen from
 * above it is a narrow V: two straight halves joined by a hinge of two
 * concentric arcs (shell outside, liner inside). Round the fold, and for a
 * short stretch either side, those two walls can be thinner than they are
 * along the halves.
 *
 * Each half is a stack of layers through its thickness, and every layer is a
 * flat sheet whose outline is drawn in the (u, z) plane and then given a
 * thickness in r (see layout.ts for the axes):
 *
 *   slot wall N | card gap N | ... | slot wall 1 | card gap 1 | liner | bill gap | shell
 *
 * Walls are solid outlines. A gap is filled only where it has to be closed:
 * its floor and its side seams, which is the wall's outline minus the cavity.
 * A slot that opens to the side is closed on top instead, by a roof that
 * rises at 45° off the wall in front of it.
 *
 * The shell, liner and bill gap are the same on both halves; the slots, and an
 * outside slot, need not be. Each half is built from its own layout, and the
 * lower one is then mirrored into place.
 *
 * Everything on a half is modelled in its own straight (u, r, z) frame, where
 * shared faces are the same floating point numbers, and only then moved into
 * the tilted print pose. The hinge arcs are generated from the same placement
 * function, so the surfaces they share with the halves match exactly.
 */

import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { Arena } from './arena.ts';
import { braceLine, placer, type BifoldLayout, type BraceLayout, type HalfLayout, type PocketLayout } from './layout.ts';

type Pt = [number, number];

/** How far gap fillers reach into the walls either side, so unions overlap in volume. */
const OVERLAP = 0.05;
/** Angular resolution of the hinge arcs, and of fillets, in degrees. */
const HINGE_STEP = 3;
const FILLET_STEP = 7.5;
/** Segments per full circle for offset corners and edge rounding. */
const ROUND_SEGMENTS = 48;
/** Margin by which cutters overshoot the part, so no cutter face is flush with it. */
const MARGIN = 1;

export function buildBifold(kernel: ManifoldToplevel, layout: BifoldLayout): Manifold {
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

function build(kernel: ManifoldToplevel, lay: BifoldLayout, arena: Arena): Manifold {
  const { CrossSection: CS, Manifold: M } = kernel;
  const t = <T extends { delete(): void }>(item: T): T => arena.track(item);

  const shape = (pts: Pt[]): CrossSection => t(new CS([pts]));
  const box = (u0: number, z0: number, u1: number, z1: number): CrossSection =>
    shape([[u0, z0], [u1, z0], [u1, z1], [u0, z1]]);

  /** Give a (u, z) outline a thickness from ra to rb, as a solid in (u, r, z). */
  const sheet = (outline: CrossSection, ra: number, rb: number): Manifold => {
    const thickness = rb - ra;
    const solid = t(outline.extrude(thickness));
    // Extrusion runs along +z from the (x, y) = (u, z) drawing. Turn it a
    // quarter turn about u so the thickness lies along r, writing the two face
    // positions exactly rather than computing them.
    return t(solid.warp((v) => {
      const z = v[1];
      v[1] = v[2] < thickness / 2 ? rb : ra;
      v[2] = z;
    }));
  };

  const H = lay.height;
  const HL = lay.linerHeight;
  const L = lay.length;
  const tall = H + 10;

  // --- One half, in its own straight frame ----------------------------------

  // Everything the two halves have in common.
  const parts: Manifold[] = [];

  /**
   * A wall that is thin from the fold to `thinEnd` and tapers to full thickness
   * by `fullFrom`. One face stays put at `keep`; the other is at `thin` near
   * the fold and at `full` along the rest of the half.
   *
   * The thin wall runs the whole length as one plain sheet, so the faces the
   * hinge arcs join on to are written exactly. What makes it thicker is a
   * second piece laid against it.
   */
  const foldedWall = (outline: CrossSection, keep: number, full: number, thin: number, fullFrom: number): Manifold[] => {
    if (thin === full) return [sheet(outline, Math.min(keep, full), Math.max(keep, full))];
    const dir = Math.sign(keep - full);
    const lapped = thin + dir * OVERLAP;
    const slab = sheet(outline, Math.min(full, lapped), Math.max(full, lapped));
    // The taper, drawn in (u, r) and run on a little past both of its ends.
    const slope = (fullFrom - lay.fold.thinEnd) / (full - thin);
    const from: Pt = [lay.fold.thinEnd + dir * MARGIN * slope, thin + dir * MARGIN];
    const region = shape(ccw([
      [fullFrom, full - dir * MARGIN],
      [L + MARGIN, full - dir * MARGIN],
      [L + MARGIN, from[1]],
      from,
      [fullFrom, full],
    ]));
    const prism = t(t(region.extrude(H + 2 * MARGIN)).translate([0, 0, -MARGIN]));
    return [sheet(outline, Math.min(keep, thin), Math.max(keep, thin)), t(slab.intersect(prism))];
  };

  const shellOutline = shape(silhouette(0, L, H, lay.cornerRadius, 0, lay.chamfer));
  parts.push(...foldedWall(shellOutline, lay.outer[1], lay.outer[0], lay.fold.shellInner, lay.fold.shellFull));

  const linerOutline = shape(silhouette(0, L, HL, lay.cornerRadius, 0, lay.chamfer));
  parts.push(...foldedWall(linerOutline, lay.liner[0], lay.liner[1], lay.fold.linerOuter, lay.fold.linerFull));

  // The floor and seam of the bill gap reach to the walls wherever they are
  // thinned, and are simply buried in them where they are not.
  parts.push(sheet(billFrame(lay, linerOutline, shape, box, t), lay.fold.linerOuter - OVERLAP, lay.fold.shellInner + OVERLAP));

  const [cardStart, cardEnd] = lay.cardSpan;
  const slotWall = (top: number, notchDepth = lay.notch?.depth ?? 0): CrossSection => {
    const wall = shape(silhouette(lay.pocketStart, L, top, lay.pocketCornerRadius, lay.pocketCornerRadius, lay.chamfer));
    if (!lay.notch || notchDepth <= 0) return wall;
    const notch = shape(notchCutter((cardStart + cardEnd) / 2, top, lay.notch.width, notchDepth));
    return t(wall.subtract(notch));
  };

  /** What closes the gap behind a slot wall: its floor and its two side seams. */
  const gapFiller = (outline: CrossSection, pocket: Pick<PocketLayout, 'floorZ' | 'gap'>): Manifold => {
    let filler = t(outline.subtract(box(cardStart, pocket.floorZ, cardEnd, tall)));
    // A raised slot would otherwise sit on a solid block. Leave it hollow under
    // the slot floor instead; the roof is a bridge only as wide as the card gap.
    const hollowTop = pocket.floorZ - lay.floor;
    if (hollowTop - lay.floor >= 1) {
      filler = t(filler.subtract(box(cardStart, lay.floor, cardEnd, hollowTop)));
    }
    return sheet(filler, pocket.gap[0] - OVERLAP, pocket.gap[1] + OVERLAP);
  };

  const holeIn = (outline: CrossSection, hole: Pt[] | null): CrossSection =>
    hole ? t(outline.subtract(shape(ccw(hole)))) : outline;

  /**
   * A solid drawn in (r, z) and run along the half from u0 to u1. The ends are
   * written exactly, as `sheet` writes its faces.
   */
  const run = (outline: CrossSection, u0: number, u1: number): Manifold => {
    const length = u1 - u0;
    // Kernel (x, y, z) to (u, r, z) is a cyclic turn of the axes, so the solid keeps its orientation.
    return t(t(outline.extrude(length)).warp((v) => {
      const [r, z, along] = [v[0], v[1], v[2]];
      v[0] = along < length / 2 ? u0 : u1;
      v[1] = r;
      v[2] = z;
    }));
  };

  /** The walls and fillers of one slot on a half. */
  const slot = (h: HalfLayout, pocket: PocketLayout, i: number): Manifold[] => {
    const wallSheet = (outline: CrossSection) => sheet(outline, pocket.wall[0], pocket.wall[1]);

    if (lay.id && lay.id.side === h.side && i === h.pockets.length - 1) {
      // The ID's wall has its own height. Windows are cut from it, and then
      // anything that stands inside a window (the head of a cowl) is put back.
      let idWall = slotWall(lay.id.topZ, lay.id.notchDepth);
      if (lay.id.cuts.length > 0) idWall = t(idWall.subtract(t(CS.union(lay.id.cuts.map((c) => shape(ccw(c)))))));
      if (lay.id.adds.length > 0) idWall = t(idWall.add(t(CS.union(lay.id.adds.map((a) => shape(ccw(a)))))));
      // Every window lies over the card, so the gap is closed as for any other
      // slot, but only as high as both the walls it joins.
      const behind = h.pockets[i - 1]?.topZ ?? HL;
      return [wallSheet(idWall), gapFiller(slotWall(Math.min(lay.id.topZ, behind)), pocket)];
    }

    if (pocket.style === 'push') {
      const wall = slotWall(pocket.topZ, 0);
      return [wallSheet(holeIn(wall, pocket.hole)), gapFiller(wall, pocket)];
    }

    if (pocket.style === 'side') {
      // Open toward the fold: the wall starts past the card's end, and the gap
      // has a floor, a seam at the open edge and a roof, and nothing else.
      const rc = lay.pocketCornerRadius;
      const wall = shape(silhouette(pocket.wallStart, L, pocket.topZ, rc, rc, lay.chamfer));
      const roofZ = pocket.roofZ!;
      const [gi, go] = pocket.gap;
      const rise = go - gi;
      const cavity = box(pocket.wallStart - MARGIN, pocket.floorZ, cardEnd, roofZ + rise);
      const filler = sheet(t(wall.subtract(cavity)), gi - OVERLAP, go + OVERLAP);
      // The roof rises at 45° off the wall in front, so it needs nothing
      // behind it to bridge to, and the wall behind can be the shorter.
      const wedge = shape(ccw([
        [gi - OVERLAP, roofZ - OVERLAP],
        [go + OVERLAP, roofZ + rise + OVERLAP],
        [go + OVERLAP, roofZ + rise + 0.5],
        [gi - OVERLAP, roofZ + rise + 0.5],
      ]));
      // Kept within the wall's outline, which is rounded at its top corners.
      const roof = t(run(wedge, pocket.wallStart, cardEnd + OVERLAP).intersect(sheet(wall, gi - 2 * OVERLAP, go + 2 * OVERLAP)));
      return [wallSheet(wall), filler, roof];
    }

    const wall = slotWall(pocket.topZ);
    return [wallSheet(wall), gapFiller(wall, pocket)];
  };

  /** A slot on the outside of the shell, covered but for its push hole. */
  const outsideSlot = (h: HalfLayout): Manifold[] => {
    const out = h.outside!;
    const rc = lay.pocketCornerRadius;
    const wall = shape(silhouette(lay.pocketStart, L, out.topZ, rc, rc, lay.chamfer));
    return [sheet(holeIn(wall, out.hole), out.wall[0], out.wall[1]), gapFiller(wall, out)];
  };

  /**
   * Round the long vertical edges of the innermost and outermost faces. These
   * cut in the (u, r) plane, which is already the kernel's xy.
   */
  const edgeCut = (h: HalfLayout): Manifold | null => {
    const cutters: CrossSection[] = [];
    if (h.edgeRadiusOuter > 0.05) {
      cutters.push(edgeCutter(L, h.rOut, 1, 1, h.edgeRadiusOuter));
      if (h.outside) cutters.push(edgeCutter(lay.pocketStart, h.rOut, -1, 1, h.edgeRadiusOuter));
    }
    const front = h.pockets.at(-1);
    if (h.edgeRadiusInner > 0.05) {
      cutters.push(edgeCutter(L, h.r0, 1, -1, h.edgeRadiusInner));
      if (front) cutters.push(edgeCutter(front.wallStart, h.r0, -1, -1, h.edgeRadiusInner));
    }
    if (cutters.length === 0) return null;
    return t(t(t(CS.union(cutters)).extrude(H + 2 * MARGIN)).translate([0, 0, -MARGIN]));
  };

  // --- Into the print pose --------------------------------------------------

  const place = placer(lay);

  /** A finished half in the print pose, on the upper side of the fold. */
  const posed = (h: HalfLayout): Manifold => {
    const own = h.pockets.flatMap((pocket, i) => slot(h, pocket, i));
    if (h.outside) own.push(...outsideSlot(h));
    let half = t(M.union([...parts, ...own]));
    const cut = edgeCut(h);
    if (cut) half = t(half.subtract(cut));
    return t(half.warp((v) => {
      // Points on the fold line must land exactly where the hinge arcs end.
      const u = Math.abs(v[0]) < 1e-9 ? 0 : v[0];
      const [x, y] = place(u, v[1]);
      v[0] = x;
      v[1] = y;
    }));
  };

  // When the halves are the same, the lower is simply the mirror image of the upper.
  const upper = posed(lay.halves.upper);
  const lower = t((sameHalves(lay) ? upper : posed(lay.halves.lower)).mirror([0, 1, 0]));

  const solids = [upper, lower];
  if (lay.halfAngle < Math.PI / 2 - 1e-6) {
    const hingeBand = (rIn: number, rOut: number, height: number): Manifold =>
      t(shape(hingeOutline(lay.halfAngle, rIn, rOut, place)).extrude(height));
    solids.push(hingeBand(lay.fold.shellInner, lay.outer[1], H));
    solids.push(hingeBand(lay.liner[0], lay.fold.linerOuter, HL));
    if (lay.brace) solids.push(t(braceOutline(lay.brace).extrude(lay.brace.top)));
  }

  return M.union(solids);

  /**
   * The brace as drawn on the bed: a short tab out of the end of each shell,
   * and a straight web between the two tabs, standing clear of the open edges.
   */
  function braceOutline(brace: BraceLayout): CrossSection {
    const [start, corner] = braceLine(lay, brace);
    const line: Pt[] = [start, corner, [corner[0], -corner[1]], [start[0], -start[1]]];
    const half = brace.wall / 2;
    const pieces: CrossSection[] = [];
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = line[i]!;
      const [bx, by] = line[i + 1]!;
      const len = Math.hypot(bx - ax, by - ay);
      const nx = (-(by - ay) / len) * half;
      const ny = ((bx - ax) / len) * half;
      pieces.push(shape(ccw([[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]])));
    }
    // Round the two corners, so the web and the tabs meet at full thickness.
    for (const [x, y] of [line[1]!, line[2]!]) pieces.push(t(t(CS.circle(half, 16)).translate([x, y])));
    return t(CS.union(pieces));
  }

  function edgeCutter(u: number, r: number, su: 1 | -1, sr: 1 | -1, radius: number): CrossSection {
    const cu = u - su * radius;
    const cr = r - sr * radius;
    const square = shape(ccw([[cu, cr], [u + su * MARGIN, cr], [u + su * MARGIN, r + sr * MARGIN], [cu, r + sr * MARGIN]]));
    const disc = t(t(CS.circle(radius, ROUND_SEGMENTS)).translate([cu, cr]));
    return t(square.subtract(disc));
  }
}

/** Whether the two halves are built alike, so one can be the mirror of the other. */
function sameHalves(lay: BifoldLayout): boolean {
  if (lay.id) return false;
  const { upper, lower } = lay.halves;
  const strip = (h: HalfLayout) => JSON.stringify({ ...h, side: undefined });
  return strip(upper) === strip(lower);
}

/**
 * What fills the bill gap: a floor and a seam at the open edge, following the
 * liner's outline at constant thickness, with no floor near the fold.
 */
function billFrame(
  lay: BifoldLayout,
  linerOutline: CrossSection,
  shape: (pts: Pt[]) => CrossSection,
  box: (u0: number, z0: number, u1: number, z1: number) => CrossSection,
  t: <T extends { delete(): void }>(item: T) => T,
): CrossSection {
  const L = lay.length;
  const HL = lay.linerHeight;
  const tall = lay.height + 10;
  const rc = lay.cornerRadius;

  // The cavity is the liner outline shrunk by the seam width. To leave it open
  // at the top and toward the fold, shrink an outline that runs on past both.
  // Its bottom edge is shifted so that, after shrinking, the floor comes out at
  // the floor thickness rather than the seam width.
  const bottom = lay.floor - lay.seam;
  const open: Pt[] = [[-10, bottom]];
  if (lay.chamfer > 0 && bottom < lay.chamfer) {
    open.push([L - lay.chamfer + bottom, bottom], [L, lay.chamfer]);
  } else {
    open.push([L, bottom]);
  }
  if (rc > 0) {
    open.push([L, HL - rc], ...arc(L - rc, HL - rc, rc, 0, 90, FILLET_STEP), [L - rc, HL], [L - rc, tall]);
  } else {
    open.push([L, tall]);
  }
  open.push([-10, tall]);
  let cavity = t(shape(open).offset(-lay.seam, 'Round', 2, ROUND_SEGMENTS));

  // Thin the floor toward the fold.
  if (lay.floorFull > lay.floorStart) {
    const thin = lay.floorStartThickness;
    cavity = t(cavity.add(shape([
      [lay.floorStart - MARGIN, thin],
      [lay.floorStart, thin],
      [lay.floorFull, lay.floor],
      [lay.floorFull, lay.floor + 0.5],
      [lay.floorStart - MARGIN, lay.floor + 0.5],
    ])));
  }

  const beyondFold = box(lay.floorStart, -MARGIN, L + MARGIN, tall);
  return t(t(linerOutline.intersect(beyondFold)).subtract(cavity));
}

/**
 * Outline of a sheet in (u, z): a rectangle from u0 to u1 and 0 to top, with a
 * 45° chamfer at the bottom of the open edge and optional rounded top corners.
 * Counter-clockwise.
 */
function silhouette(u0: number, u1: number, top: number, rFar: number, rNear: number, chamfer: number): Pt[] {
  const pts: Pt[] = [[u0, 0]];
  if (chamfer > 0) pts.push([u1 - chamfer, 0], [u1, chamfer]);
  else pts.push([u1, 0]);

  if (rFar > 0) pts.push([u1, top - rFar], ...arc(u1 - rFar, top - rFar, rFar, 0, 90, FILLET_STEP), [u1 - rFar, top]);
  else pts.push([u1, top]);

  if (rNear > 0) pts.push([u0 + rNear, top], ...arc(u0 + rNear, top - rNear, rNear, 90, 180, FILLET_STEP), [u0, top - rNear]);
  else pts.push([u0, top]);
  return pts;
}

/**
 * A thumb scoop cut down into a wall's top edge at z = top, centred on u = uc.
 * A circular dip blended into the edge with small fillets, so the lips are not
 * sharp. `width` is the full opening at the edge.
 */
function notchCutter(uc: number, top: number, width: number, depth: number): Pt[] {
  const half = width / 2;
  const fillet = Math.min(3, depth / 2);
  // Dip radius such that the fillets land `half` either side of centre.
  const rho = ((half * half) / depth + depth - 2 * fillet) / 2;
  const dipZ = top - depth + rho;
  const filletZ = top - fillet;
  const phi = deg(Math.atan2(dipZ - filletZ, half));

  return [
    [uc - half, top + MARGIN],
    [uc - half, top],
    ...arc(uc - half, filletZ, fillet, 90, phi, FILLET_STEP),
    ...arc(uc, dipZ, rho, 180 + phi, 360 - phi, FILLET_STEP, true),
    ...arc(uc + half, filletZ, fillet, 180 - phi, 90, FILLET_STEP),
    [uc + half, top],
    [uc + half, top + MARGIN],
  ];
}

/**
 * Outline of one hinge wall on the bed: an arc of constant thickness from the
 * end of the upper half round to the end of the lower half. The end points come
 * from `place`, and the lower half is a mirror of the upper, so both ends
 * coincide exactly with the straight walls they join.
 */
function hingeOutline(halfAngle: number, rIn: number, rOut: number, place: (u: number, r: number) => Pt): Pt[] {
  const start = 90 + deg(halfAngle);
  const edge = (r: number): Pt[] => {
    const upper: Pt[] = [place(0, r), ...arc(0, 0, r, start, 180, HINGE_STEP)];
    const lower = upper.map(([x, y]): Pt => [x, -y]).reverse();
    return [...upper, [-r, 0], ...lower];
  };
  return [...edge(rOut), ...edge(rIn).reverse()];
}

/**
 * Points along a circular arc from one angle to another (degrees), stepping in
 * whichever direction the angles run. End points are left out unless asked for,
 * so callers can write those exactly.
 */
function arc(cx: number, cy: number, r: number, from: number, to: number, step: number, inclusive = false): Pt[] {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / step - 1e-9));
  const pts: Pt[] = [];
  for (let i = inclusive ? 0 : 1; i <= (inclusive ? n : n - 1); i++) {
    const a = rad(from + ((to - from) * i) / n);
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

function ccw(pts: Pt[]): Pt[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    area += x0 * y1 - x1 * y0;
  }
  return area < 0 ? [...pts].reverse() : pts;
}

function rad(d: number): number {
  return (d * Math.PI) / 180;
}

function deg(r: number): number {
  return (r * 180) / Math.PI;
}
