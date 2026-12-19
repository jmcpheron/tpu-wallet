/**
 * Turns user parameters into the concrete numbers the geometry is built from,
 * and reports anything about a parameter set that will not work.
 *
 * This file is pure arithmetic with no dependency on the CAD kernel, so the UI
 * can validate on every keystroke without waiting for a rebuild.
 *
 * Coordinates used throughout the model, per half of the wallet:
 *
 *   u  along the half, from the fold (u = 0, where the straight wall meets the
 *      hinge arc) to the open edge (u = L)
 *   r  through the thickness, measured from the fold axis: small r is the
 *      inside face that meets the other half, large r is the outside
 *   z  up, along the height of the wallet and the print
 */

import { computeIdWindow, type IdLayout, type Pt } from './idwindow.ts';
import { FRONT_SLOT, OUTSIDE_SLOT, type BifoldParams, type ParamKey } from './params.ts';

/** ISO/IEC 7810 ID-1: credit cards, most ID cards. */
export const CARD = { length: 85.6, height: 53.98, thickness: 0.76 } as const;
/** US Federal Reserve note. */
export const BILL = { length: 155.96, height: 66.29 } as const;

/** Smallest inside radius the fold is allowed to have, whatever the stack-up. */
const MIN_HINGE_RADIUS = 1.5;
/** Floor thickness at the very start of the taper: two 0.2 mm layers. */
const TAPER_MIN_FLOOR = 0.4;
/** Length a wall takes to taper from the fold thickness to its own, per millimetre of difference. */
const FOLD_RAMP = 4;
/** Shortest that taper is allowed to be. */
const FOLD_RAMP_MIN = 2;
/** Air between the brace and the open edges it passes in front of. */
const BRACE_GAP = 1.5;
/** Room above a card in a slot that is closed on top. */
const ROOF_CLEARANCE = 0.5;
/** Wall left under a push hole, which is what keeps the card from falling through it. */
const PUSH_RAIL = 3;
/** Highest the point of a push hole reaches above the slot floor... */
const PUSH_TOP = 30;
/** ...and the least wall it leaves above that point. */
const PUSH_HEAD = 4;
/** Narrowest push hole worth cutting. */
const PUSH_MIN = 6;

export interface Issue {
  level: 'error' | 'warning';
  message: string;
  keys: ParamKey[];
}

/** One half of the wallet. Looking into the open wallet, the upper half is on the right. */
export type Side = 'upper' | 'lower';

/**
 * How a slot opens. Every slot but the front one opens at the top and fans
 * out. The front slot can instead cover its card and have a hole to push it
 * up with (`push`), or open toward the fold (`side`).
 */
export type SlotStyle = 'top' | 'push' | 'side';

export interface PocketLayout {
  /** 1 is the slot against the liner (tallest), N is the front slot. */
  index: number;
  style: SlotStyle;
  /** r-range of the gap the card sits in. */
  gap: readonly [number, number];
  /** r-range of the wall in front of that gap. */
  wall: readonly [number, number];
  /** z of the surface the card rests on. */
  floorZ: number;
  /** z of the top of the wall in front of the card. */
  topZ: number;
  /**
   * u where the wall in front of the card starts. The slot's start for most
   * slots; for one that opens to the side, far enough past the card's end to
   * leave that much of it showing.
   */
  wallStart: number;
  /** A side slot is closed on top. z where its roof starts, just above the card, rising at 45°. */
  roofZ: number | null;
  /** The thumb hole in the wall in front of a push-up slot, in (u, z). */
  hole: Pt[] | null;
}

/** A slot on the outside of the shell, covered but for a push hole. */
export interface OutsideLayout {
  gap: readonly [number, number];
  wall: readonly [number, number];
  floorZ: number;
  topZ: number;
  hole: Pt[] | null;
}

export interface HalfLayout {
  side: Side;
  /** Innermost face of this half. */
  r0: number;
  /** Outermost face: the outside of the shell, or of the outside slot's wall. */
  rOut: number;
  pockets: PocketLayout[];
  outside: OutsideLayout | null;
  /** Rounding of the long vertical edges of the innermost and outermost faces. */
  edgeRadiusInner: number;
  edgeRadiusOuter: number;
}

/**
 * The walls round the fold, which can be thinner than along the halves. The
 * shell's outside face and the liner's inside face stay where they are; it is
 * the two faces of the bill gap that move apart.
 */
export interface FoldLayout {
  /** Inside face of the shell round the fold. Equal to `outer[0]` when the shell is not thinned. */
  shellInner: number;
  /** Outside face of the liner round the fold. Equal to `liner[1]` when the liner is not thinned. */
  linerOuter: number;
  /** u on each half where the walls stop being thin. */
  thinEnd: number;
  /** u where the shell, and the liner, are back to full thickness. */
  shellFull: number;
  linerFull: number;
}

/**
 * A web across the open edges, there only to hold the two halves together
 * while printing. It joins the end of each shell and nothing else.
 */
export interface BraceLayout {
  wall: number;
  /** r, on each half, of the centre of the tab that joins the brace to the shell. */
  tabR: number;
  /** u where that tab starts, inside the end of the shell. */
  tabStart: number;
  /** Air between the web and the nearest point of the open edges. */
  gap: number;
  /** Top of the brace: where the shell's open edge starts to round over. */
  top: number;
}

export interface BifoldLayout {
  /** Half of the print opening angle, radians. Each half tilts this far from the centreline. */
  halfAngle: number;

  height: number;
  /** Height of the liner. */
  linerHeight: number;
  /** Length of the straight part of each half, fold tangent to open edge. */
  length: number;

  /** Innermost face of either half: that of the half with more slots. */
  r0: number;
  /** The two halves, which can differ in their slots. */
  halves: { upper: HalfLayout; lower: HalfLayout };
  /** Liner, inside and outside face. */
  liner: readonly [number, number];
  /** Outer shell, inside and outside face. The outside face is the hinge's outer radius. */
  outer: readonly [number, number];

  /** u where the slot walls start (fold side). */
  pocketStart: number;
  /** u-range of the opening a card occupies. */
  cardSpan: readonly [number, number];

  floor: number;
  seam: number;
  /** u where the bill compartment floor starts, and where it reaches full thickness. */
  floorStart: number;
  floorFull: number;
  floorStartThickness: number;

  notch: { width: number; depth: number } | null;

  /** The ID window in the front slot of one half, if there is one. */
  id: IdLayout | null;

  fold: FoldLayout;
  /** Only ever present in the print pose. */
  brace: BraceLayout | null;

  cornerRadius: number;
  pocketCornerRadius: number;
  chamfer: number;
  /** Rounding of the shell's open edge. Each half's outermost face has its own, in `halves`. */
  edgeRadiusOuter: number;
}

export interface BifoldSummary {
  foldedWidth: number;
  foldedThickness: number;
  height: number;
  /** Length of the wallet laid open, measured along the liner. */
  openLength: number;
  /** How much longer the shell is than the liner across the fold. */
  shellSlack: number;
  billDepth: number;
  billLength: number;
  cardCapacity: number;
  /** Bed space the print takes: along the wallet, and across the open V. */
  printLength: number;
  printDepth: number;
}

export function computeLayout(p: BifoldParams): { layout: BifoldLayout; issues: Issue[] } {
  const issues: Issue[] = [];
  const counts: Record<Side, number> = { upper: p.slotsRight, lower: p.slotsLeft };
  const n = Math.max(counts.upper, counts.lower);
  const outsideOn: Record<Side, boolean> = {
    upper: p.outsideSlot === OUTSIDE_SLOT.right || p.outsideSlot === OUTSIDE_SLOT.both,
    lower: p.outsideSlot === OUTSIDE_SLOT.left || p.outsideSlot === OUTSIDE_SLOT.both,
  };
  const anySlot = n > 0 || p.outsideSlot !== OUTSIDE_SLOT.off;

  // The fold is shared, so its radius is set by the deeper stack. The other
  // half's slots fill in from the liner, and its inside face sits further back.
  const stack = n * (p.cardGap + p.pocketWall);
  const linerInner = Math.max(p.closeGap / 2 + stack, MIN_HINGE_RADIUS);

  const linerOuter = linerInner + p.linerWall;
  const outerInner = linerOuter + p.billGap;
  const outerOuter = outerInner + p.outerWall;

  const length = p.width - outerOuter;
  const height = p.height;
  const linerHeight = height - p.linerDrop;

  const cardEnd = length - p.seam;
  const cardStart = cardEnd - (CARD.length + p.cardClearance);
  const pocketStart = cardStart - p.seam;

  if (anySlot && pocketStart < 1) {
    const need = outerOuter + 1 + 2 * p.seam + CARD.length + p.cardClearance;
    issues.push({
      level: 'error',
      message: `Too narrow for a card slot. This stack-up needs a folded width of at least ${ceilTo(need, 0.5)} mm.`,
      keys: ['width'],
    });
  }
  if (length < 30) {
    issues.push({ level: 'error', message: 'Folded width is too small for the fold radius.', keys: ['width'] });
  }
  if (linerHeight < 20) {
    issues.push({ level: 'error', message: 'Liner drop leaves almost no liner.', keys: ['linerDrop', 'height'] });
  }

  // An ID window takes the front slot of its side, which then opens at the top.
  const idSide: Side | null = p.idWindow !== 0 ? (p.idSide === 0 ? 'lower' : 'upper') : null;
  const frontStyle = (side: Side): SlotStyle => {
    const value = side === 'upper' ? p.frontRight : p.frontLeft;
    const style: SlotStyle = value === FRONT_SLOT.push ? 'push' : value === FRONT_SLOT.side ? 'side' : 'top';
    if (style !== 'top' && side === idSide && counts[side] > 0) {
      issues.push({
        level: 'warning',
        message: `The ID window takes the front slot on the ${sideName(side)}, so that slot opens at the top.`,
        keys: [side === 'upper' ? 'frontRight' : 'frontLeft', 'idWindow', 'idSide'],
      });
      return 'top';
    }
    return style;
  };

  const cardMid = (cardStart + cardEnd) / 2;
  const half = (side: Side): HalfLayout => {
    const count = counts[side];
    const front = frontStyle(side);
    // Stack up the layers from the liner inward, so that every shared face is
    // the same floating point number wherever it is used.
    const pockets: PocketLayout[] = [];
    let r = linerInner;
    for (let i = 1; i <= count; i++) {
      const gapOuter = r;
      const gapInner = gapOuter - p.cardGap;
      const wallInner = gapInner - p.pocketWall;
      const floorZ = p.floor + (count - i) * p.cardStagger;
      const style = i === count ? front : 'top';
      const pocket: PocketLayout = {
        index: i,
        style,
        gap: [gapInner, gapOuter],
        wall: [wallInner, gapInner],
        floorZ,
        topZ: floorZ + CARD.height - p.cardExposure,
        wallStart: pocketStart,
        roofZ: null,
        hole: null,
      };
      if (style === 'push') {
        pocket.topZ = floorZ + CARD.height - p.pushReveal;
        pocket.hole = pushHole(cardMid, floorZ, pocket.topZ, p.pushWidth);
      } else if (style === 'side') {
        pocket.roofZ = floorZ + CARD.height + ROOF_CLEARANCE;
        // The roof rises at 45° across the gap, then is as thick as a floor.
        pocket.topZ = pocket.roofZ + p.cardGap + p.floor;
        pocket.wallStart = cardStart + p.sideReveal;
      }
      pockets.push(pocket);
      r = wallInner;
    }

    let outside: OutsideLayout | null = null;
    if (outsideOn[side]) {
      const topZ = p.floor + CARD.height - p.pushReveal;
      outside = {
        gap: [outerOuter, outerOuter + p.cardGap],
        wall: [outerOuter + p.cardGap, outerOuter + p.cardGap + p.pocketWall],
        floorZ: p.floor,
        topZ,
        hole: pushHole(cardMid, p.floor, topZ, p.pushWidth),
      };
    }
    return {
      side,
      r0: r,
      rOut: outside ? outside.wall[1] : outerOuter,
      pockets,
      outside,
      edgeRadiusInner: Math.min(p.edgeRadius, (count > 0 ? p.pocketWall : p.linerWall) + 0.5),
      edgeRadiusOuter: Math.min(p.edgeRadius, (outside ? p.pocketWall : p.outerWall) + 0.5),
    };
  };
  const halves = { upper: half('upper'), lower: half('lower') };
  const r0 = Math.min(halves.upper.r0, halves.lower.r0);

  for (const h of [halves.upper, halves.lower]) {
    const where = counts.upper === counts.lower ? '' : ` on the ${sideName(h.side)}`;
    const frontKey: ParamKey = h.side === 'upper' ? 'frontRight' : 'frontLeft';
    for (const pocket of h.pockets) {
      if (pocket.topZ <= linerHeight) continue;
      const over = round1(pocket.topZ - linerHeight);
      issues.push(
        pocket.style === 'side'
          ? {
              level: 'error',
              message: `The side-opening slot${where} is ${over} mm taller than the liner. Add height, or reduce the liner drop.`,
              keys: ['height', 'linerDrop', frontKey],
            }
          : {
              level: 'error',
              message: `The back card slot${where} is ${over} mm taller than the liner. Add height, or reduce the stagger or liner drop.`,
              keys: ['height', 'cardStagger', 'linerDrop', 'cardExposure'],
            },
      );
      break;
    }
    // A covered front slot hides more of the card behind it than a fanned one does.
    const front = h.pockets.at(-1);
    const behind = h.pockets.at(-2);
    if (front && behind && front.style !== 'top') {
      const shows = behind.floorZ + CARD.height - front.topZ;
      if (shows < 5) {
        issues.push({
          level: 'warning',
          message: `The card behind the ${front.style === 'side' ? 'side-opening' : 'push-up'} slot on the ${sideName(h.side)} shows only ${round1(Math.max(0, shows))} mm above it. Raise the slot stagger.`,
          keys: ['cardStagger', frontKey],
        });
      }
    }
  }
  const tallest = [halves.upper.pockets[0], halves.lower.pockets[0]].filter((x) => x !== undefined).sort((a, b) => b.floorZ - a.floorZ)[0];
  if (tallest && tallest.floorZ + CARD.height > height + 0.05) {
    issues.push({
      level: 'warning',
      message: `Cards in the back slot will stand ${round1(tallest.floorZ + CARD.height - height)} mm above the top of the wallet.`,
      keys: ['height', 'cardStagger'],
    });
  }
  const billDepth = linerHeight - p.floor;
  if (billDepth < BILL.height) {
    issues.push({
      level: 'warning',
      message: `US bills are ${BILL.height} mm tall and will stand ${round1(BILL.height - billDepth)} mm above the liner.`,
      keys: ['height', 'linerDrop'],
    });
  }

  // Bill compartment floor. Keep at least a little full-thickness floor at the
  // open edge, whatever the sliders say.
  const floorStart = Math.min(p.hingeFloorGap, Math.max(0, cardEnd - 12));
  const floorFull = Math.min(floorStart + p.floorTaper, cardEnd - 6);
  const floorStartThickness = Math.min(TAPER_MIN_FLOOR, p.floor);

  // The fold's mid-gap arc plus the two straights is what a bill has to fit in.
  const billLength = 2 * cardEnd + Math.PI * (linerOuter + p.billGap / 2);
  if (billLength < BILL.length) {
    issues.push({
      level: 'warning',
      message: `US bills are ${round1(BILL.length)} mm long; the bill compartment is ${round1(billLength)} mm.`,
      keys: ['width'],
    });
  }

  let notch: BifoldLayout['notch'] = null;
  if (n > 0 && p.notchDepth > 0 && p.notchWidth >= 4) {
    const width = Math.min(p.notchWidth, CARD.length - 20);
    const slotDepth = CARD.height - p.cardExposure;
    const depth = Math.min(p.notchDepth, width / 2, Math.max(0, slotDepth - 20));
    if (depth > 0.2) notch = { width, depth };
  }

  const front = idSide ? halves[idSide].pockets.at(-1) : undefined;
  const idWindow = computeIdWindow(
    p,
    CARD,
    front ? { floorZ: front.floorZ, cardU0: (cardStart + cardEnd) / 2 - CARD.length / 2 } : null,
    notch,
  );
  issues.push(...idWindow.issues);
  if (idWindow.id && idWindow.id.topZ > linerHeight) {
    issues.push({
      level: 'error',
      message: `The ID slot is ${round1(idWindow.id.topZ - linerHeight)} mm taller than the liner. Add height, or show more of the ID above its slot.`,
      keys: ['idExposure', 'height', 'linerDrop'],
    });
  }

  const cornerRadius = Math.max(0, Math.min(p.cornerRadius, linerHeight / 3, length / 4));
  const edgeRadiusOuter = Math.min(p.edgeRadius, p.outerWall + 0.5);

  // Round the fold neither wall is thicker than `foldWall`. Faces that do not
  // move keep the very numbers they have along the halves.
  const shellThinning = Math.max(0, p.outerWall - p.foldWall);
  const linerThinning = Math.max(0, p.linerWall - p.foldWall);
  const thinEnd = Math.min(p.foldReach, length / 3);
  const taperEnd = (thinning: number) => (thinning > 0 ? thinEnd + Math.max(FOLD_RAMP_MIN, FOLD_RAMP * thinning) : thinEnd);
  const fold: FoldLayout = {
    shellInner: shellThinning > 0 ? outerOuter - p.foldWall : outerInner,
    linerOuter: linerThinning > 0 ? linerInner + p.foldWall : linerOuter,
    thinEnd,
    shellFull: taperEnd(shellThinning),
    linerFull: taperEnd(linerThinning),
  };

  const brace: BraceLayout | null =
    p.brace !== 0
      ? {
          wall: p.braceWall,
          // Centred in the shell's thickness, or flush with its outside if the brace is the thicker.
          tabR: outerOuter - Math.max(p.braceWall, p.outerWall) / 2,
          // Deep enough to be inside the shell whatever the edge rounding took off.
          tabStart: length - (edgeRadiusOuter + 0.3),
          gap: BRACE_GAP,
          top: height - cornerRadius,
        }
      : null;

  const layout: BifoldLayout = {
    halfAngle: (p.printAngle * Math.PI) / 360,
    height,
    linerHeight,
    length,
    r0,
    halves,
    liner: [linerInner, linerOuter],
    outer: [outerInner, outerOuter],
    pocketStart,
    cardSpan: [cardStart, cardEnd],
    floor: p.floor,
    seam: p.seam,
    floorStart,
    floorFull,
    floorStartThickness,
    notch,
    id: idWindow.id,
    fold,
    brace,
    cornerRadius,
    pocketCornerRadius: Math.min(cornerRadius, 3),
    chamfer: Math.min(p.bottomChamfer, length / 4),
    // Rounding much past the wall thickness would start eating the seam behind it.
    edgeRadiusOuter,
  };
  return { layout, issues };
}

/**
 * Where a point of the upper half sits on the print bed: the half's straight
 * (u, r) frame tilted by the half angle about the fold axis. The lower half is
 * the mirror image in y.
 */
export function placer(layout: BifoldLayout): (u: number, r: number) => [number, number] {
  const ca = Math.cos(layout.halfAngle);
  const sa = Math.sin(layout.halfAngle);
  return (u, r) => [u * ca - r * sa, u * sa + r * ca];
}

/**
 * Centreline of the brace on the bed, upper half only: from inside the end of
 * the shell, straight out past the open edge, to the corner where it turns to
 * cross to the other half. The lower half is the mirror image.
 */
export function braceLine(layout: BifoldLayout, brace: BraceLayout): [[number, number], [number, number]] {
  const place = placer(layout);
  const ca = Math.cos(layout.halfAngle);
  const sa = Math.sin(layout.halfAngle);
  // The inside corner of the open edge is what sticks out farthest.
  const webX = Math.max(place(layout.length, layout.r0)[0], place(layout.length, layout.outer[1])[0]) + brace.gap + brace.wall / 2;
  const cornerU = (webX + brace.tabR * sa) / ca;
  return [place(brace.tabStart, brace.tabR), [webX, cornerU * sa + brace.tabR * ca]];
}

export function summarize(p: BifoldParams, layout: BifoldLayout): BifoldSummary {
  const sweep = Math.PI - 2 * layout.halfAngle;
  const linerMid = (layout.liner[0] + layout.fold.linerOuter) / 2;
  const outerMid = (layout.fold.shellInner + layout.outer[1]) / 2;
  const cardEnd = layout.cardSpan[1];
  const place = placer(layout);
  const { upper, lower } = layout.halves;
  const outerCorner = place(layout.length, layout.outer[1]);
  const innerCorner = place(layout.length, layout.r0);
  // The far corners of the brace, if there is one, are rounded to half its thickness.
  const braceCorner = layout.brace ? braceLine(layout, layout.brace)[1].map((v) => v + layout.brace!.wall / 2) : [0, 0];
  // How far a half reaches from the centreline: the rounded corner of its outermost face, or the brace.
  const reach = (h: HalfLayout) => {
    const round = h.edgeRadiusOuter > 0.05 ? h.edgeRadiusOuter : 0;
    return Math.max(place(layout.length - round, h.rOut - round)[1] + round, braceCorner[1]!);
  };
  const slots = upper.pockets.length + lower.pockets.length + (upper.outside ? 1 : 0) + (lower.outside ? 1 : 0);
  return {
    printLength: layout.outer[1] + Math.max(outerCorner[0], innerCorner[0], braceCorner[0]!),
    printDepth: reach(upper) + reach(lower),
    foldedWidth: p.width,
    foldedThickness: upper.rOut + lower.rOut,
    height: layout.height,
    openLength: 2 * layout.length + sweep * linerMid,
    shellSlack: sweep * (outerMid - linerMid),
    billDepth: layout.linerHeight - layout.floor,
    billLength: 2 * cardEnd + Math.PI * (layout.liner[1] + p.billGap / 2),
    cardCapacity: slots * Math.max(1, Math.floor(p.cardGap / (CARD.thickness + 0.1))),
  };
}

/**
 * A thumb hole through the wall in front of a covered card, centred on u = uc:
 * round at the bottom, straight up the sides, and closed at the top by two 45°
 * slopes meeting in a point, so nothing over it is printed over air. Null if
 * the wall is too short to take one.
 */
function pushHole(uc: number, floorZ: number, topZ: number, width: number): Pt[] | null {
  const z0 = floorZ + PUSH_RAIL;
  const apex = Math.min(floorZ + PUSH_TOP, topZ - PUSH_HEAD);
  const w = Math.min(width, apex - z0);
  if (w < PUSH_MIN) return null;
  const radius = w / 2;
  const centre = z0 + radius;
  const shoulder = apex - radius;
  const pts: Pt[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (Math.PI * i) / steps;
    pts.push([uc + radius * Math.cos(a), centre + radius * Math.sin(a)]);
  }
  if (shoulder > centre + 1e-6) pts.push([uc + radius, shoulder]);
  pts.push([uc, apex]);
  if (shoulder > centre + 1e-6) pts.push([uc - radius, shoulder]);
  return pts;
}

function sideName(side: Side): string {
  return side === 'upper' ? 'right' : 'left';
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function ceilTo(v: number, step: number): number {
  return Math.ceil(v / step - 1e-9) * step;
}
