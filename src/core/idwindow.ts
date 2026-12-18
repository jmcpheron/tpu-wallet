/**
 * The ID window: the front slot on one half, cut away to show an ID card.
 *
 * Like layout.ts this is pure arithmetic. It works in "card coordinates", x
 * from the left edge and z from the bottom edge of the card as you read it,
 * and hands back outlines in the (u, z) frame of the half that carries the ID.
 *
 * The wallet prints standing up, so a window is a hole in a vertical wall and
 * its top edge is printed over air. Every outline made here keeps to one rule:
 * the top of an opening is either open, a 45° slope, or a flat no wider than
 * the bridge the user allows. A window too wide for that gets 45° corners, is
 * split into panes by thin bars, or loses its top rail altogether.
 */

import { ID_WINDOW, type BifoldParams } from './params.ts';

export type Pt = [number, number];

/** An axis-aligned box in card coordinates. */
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface IdLayout {
  /** One of ID_WINDOW. */
  style: number;
  /** The half carrying the ID. Looking into the open wallet, 'upper' is on the right. */
  side: 'upper' | 'lower';
  /** z of the top of the wall in front of the ID. */
  topZ: number;
  /** Outlines cut out of that wall, in the half's (u, z). */
  cuts: Pt[][];
  /** Outlines put back after cutting: the parts of a mask that stand inside a window. */
  adds: Pt[][];
  /** Whether the main window has no top rail. */
  openTop: boolean;
  /**
   * Depth of the thumb notch in this wall, 0 for none. Shallower than on the
   * other slots wherever the full notch would cut the rail above a window.
   */
  notchDepth: number;
  /** Where the things the windows are aimed at sit on the card, for the preview. */
  face: { photo: Rect; name: Rect; eyes: [Pt, Pt] };
  /** The same outlines in card coordinates, for tests and the preview. */
  cardCuts: Pt[][];
  cardAdds: Pt[][];
  /** Card coordinates to the half's (u, z). */
  toHalf(x: number, z: number): Pt;
}

export interface IdIssue {
  level: 'error' | 'warning';
  message: string;
  keys: (keyof BifoldParams)[];
}

/** The least a frame laps over the card's edge, whatever the sliders say. */
export const ID_MIN_LAP = 2.5;
/** Wall left above a closed window. */
const TOP_RAIL = 1.5;
/** Gap between a window and the edge of the photo, so the photo's border stays covered. */
const PHOTO_INSET = 1.2;
/** Width of the bars that split a wide window into panes. */
const MULLION = 1.2;
/** How far the corners of an open-topped window reach in over the card. */
const LIP = 6;

/** Size of a mask eye hole as drawn; scaled down when the eyes are close together. */
const EYE_WIDTH = 4.4;
const EYE_TOP = 1.4;
const EYE_BOTTOM = 1.2;

interface Card {
  length: number;
  height: number;
}

export function computeIdWindow(
  p: BifoldParams,
  card: Card,
  slot: { floorZ: number; cardU0: number } | null,
  notch: { width: number; depth: number } | null,
): { id: IdLayout | null; issues: IdIssue[] } {
  const issues: IdIssue[] = [];
  if (p.idWindow === ID_WINDOW.off) return { id: null, issues };
  if (!slot) {
    issues.push({
      level: 'warning',
      message: `The ID window needs a card slot to sit in. Add a slot on the ${p.idSide === 0 ? 'left' : 'right'}.`,
      keys: ['idWindow', p.idSide === 0 ? 'slotsLeft' : 'slotsRight'],
    });
    return { id: null, issues };
  }

  const style = p.idWindow;
  const side = p.idSide === 0 ? 'lower' : 'upper';
  const top = card.height - p.idExposure;
  const bridge = p.idBridge;

  // Nothing closed may come nearer the card's edges than the minimum lap, or
  // nearer the top of the wall than the rail above it.
  const limit: Rect = { x0: ID_MIN_LAP, z0: ID_MIN_LAP, x1: card.length - ID_MIN_LAP, z1: top - TOP_RAIL };

  const photo: Rect = {
    x0: p.idPhotoLeft,
    z0: p.idPhotoBottom,
    x1: p.idPhotoLeft + p.idPhotoWidth,
    z1: p.idPhotoBottom + p.idPhotoHeight,
  };
  const nameX0 = photo.x1 + PHOTO_INSET;
  const name: Rect = { x0: nameX0, z0: p.idNameBottom, x1: nameX0 + p.idNameWidth, z1: p.idNameBottom + p.idNameHeight };
  const eyeX = (photo.x0 + photo.x1) / 2 + p.idEyeShift;
  const face: IdLayout['face'] = {
    photo,
    name,
    eyes: [[eyeX - p.idEyeSpacing / 2, p.idEyeHeight], [eyeX + p.idEyeSpacing / 2, p.idEyeHeight]],
  };

  const cuts: Pt[][] = [];
  const adds: Pt[][] = [];
  let openTop = false;

  if (style === ID_WINDOW.full) {
    const frame = Math.max(p.idFrame, ID_MIN_LAP);
    const full: Rect = { x0: frame, z0: frame, x1: card.length - frame, z1: top - Math.max(frame, 3) };
    const width = full.x1 - full.x0;
    const closedHeight = full.z1 - full.z0;
    if (closedHeight >= 8 && (width - bridge) / 2 <= closedHeight / 3) {
      cuts.push(...panes(full, bridge));
    } else if (top - full.z0 >= 4) {
      cuts.push(openWindow(full.x0, full.z0, full.x1, top));
      openTop = true;
    } else {
      issues.push({
        level: 'warning',
        message: 'There is no room for a window between the frame and the top of the ID slot.',
        keys: ['idFrame', 'idExposure'],
      });
    }
  } else {
    const window = clip(inset(photo, PHOTO_INSET), limit);
    if (!window || window.x1 - window.x0 < 6 || window.z1 - window.z0 < 6) {
      issues.push({
        level: 'warning',
        message: 'The photo does not fit behind the front wall of the ID slot, so no window is cut.',
        keys: ['idPhotoLeft', 'idPhotoBottom', 'idPhotoWidth', 'idPhotoHeight', 'idExposure'],
      });
    } else if (style === ID_WINDOW.mask || style === ID_WINDOW.cowl) {
      const mask = maskOutlines(window, p, bridge, style === ID_WINDOW.cowl);
      if (mask) {
        cuts.push(...mask.cuts);
        adds.push(...mask.adds);
        face.eyes = mask.eyes;
      } else {
        cuts.push(...panes(window, bridge));
        issues.push({
          level: 'warning',
          message: 'The photo is too small to carry a mask, so the window shows the whole photo.',
          keys: ['idPhotoWidth', 'idPhotoHeight', 'idEyeSpacing'],
        });
      }
    } else {
      cuts.push(...panes(window, bridge));
      if (style === ID_WINDOW.photoName) {
        // Start clear of the photo window, so a bar of wall is left between them.
        const slotBox = clip({ ...name, x0: Math.max(name.x0, window.x1 + MULLION) }, limit);
        if (slotBox && slotBox.x1 - slotBox.x0 >= 4 && slotBox.z1 - slotBox.z0 >= 2) {
          cuts.push(...panes(slotBox, bridge));
        } else {
          issues.push({
            level: 'warning',
            message: 'The name lines do not fit behind the front wall of the ID slot, so only the photo shows.',
            keys: ['idNameBottom', 'idNameHeight', 'idNameWidth', 'idExposure'],
          });
        }
      }
    }
  }

  // The thumb notch is centred on the card. Where a closed window lies under
  // it, stop the notch short, so that the rail above the window stays whole.
  let notchDepth = 0;
  if (notch && !openTop) {
    const from = card.length / 2 - notch.width / 2 - 0.5;
    const to = card.length / 2 + notch.width / 2 + 0.5;
    let highest = -Infinity;
    for (const cut of cuts) {
      const xs = cut.map(([x]) => x);
      if (Math.max(...xs) > from && Math.min(...xs) < to) highest = Math.max(highest, ...cut.map(([, z]) => z));
    }
    notchDepth = Math.min(notch.depth, top - highest - TOP_RAIL);
    if (notchDepth < 1) notchDepth = 0;
  }

  const toHalf = (x: number, z: number): Pt => [
    side === 'upper' ? slot.cardU0 + x : slot.cardU0 + card.length - x,
    slot.floorZ + z,
  ];
  const place = (outline: Pt[]): Pt[] => outline.map(([x, z]) => toHalf(x, z));

  return {
    id: {
      style,
      side,
      topZ: slot.floorZ + top,
      cuts: cuts.map(place),
      adds: adds.map(place),
      openTop,
      notchDepth,
      face,
      cardCuts: cuts,
      cardAdds: adds,
      toHalf,
    },
    issues,
  };
}

/**
 * A closed window over `box`, as one or more panes. Each pane has rounded
 * bottom corners and 45° top corners big enough that the flat left between
 * them is no wider than `bridge`. A box too wide and too short for that is
 * split into panes with thin bars between.
 */
function panes(box: Rect, bridge: number): Pt[][] {
  const width = box.x1 - box.x0;
  const height = box.z1 - box.z0;
  // Keep two thirds of the height upright, or the window stops reading as one.
  const maxCorner = height / 3;
  const count = Math.max(1, Math.ceil((width + MULLION) / (bridge + 2 * maxCorner + MULLION) - 1e-9));
  const paneWidth = (width - (count - 1) * MULLION) / count;
  const corner = Math.min(maxCorner, Math.max((paneWidth - bridge) / 2, Math.min(1, maxCorner)));
  const fillet = Math.min(1.5, paneWidth / 4, height / 4);

  const out: Pt[][] = [];
  for (let i = 0; i < count; i++) {
    const a = box.x0 + i * (paneWidth + MULLION);
    const b = a + paneWidth;
    out.push([
      [a + fillet, box.z0],
      [b - fillet, box.z0],
      ...arc(b - fillet, box.z0 + fillet, fillet, -90, 0),
      [b, box.z0 + fillet],
      [b, box.z1 - corner],
      [b - corner, box.z1],
      [a + corner, box.z1],
      [a, box.z1 - corner],
      [a, box.z0 + fillet],
      ...arc(a + fillet, box.z0 + fillet, fillet, 180, 270),
    ]);
  }
  return out;
}

/**
 * A window with no top rail: it runs out through the top of the wall at `top`.
 * The corners lean in at 45° over the card, which is all that holds its top
 * edge, and all that a printer can build there without a bridge.
 */
function openWindow(x0: number, z0: number, x1: number, top: number): Pt[] {
  const lip = Math.max(0, Math.min(LIP, (x1 - x0) / 4, top - z0 - 2));
  const fillet = Math.min(2, (top - z0 - lip) / 2);
  const above = top + 2;
  return [
    [x0 + fillet, z0],
    [x1 - fillet, z0],
    ...arc(x1 - fillet, z0 + fillet, fillet, -90, 0),
    [x1, z0 + fillet],
    [x1, top - lip],
    [x1 - lip, top],
    [x1 - lip, above],
    [x0 + lip, above],
    [x0 + lip, top],
    [x0, top - lip],
    [x0, z0 + fillet],
    ...arc(x0 + fillet, z0 + fillet, fillet, 180, 270),
  ];
}

/**
 * A mask over the photo: two eye holes, a window for the lower face whose top
 * rises to a point over the nose, and a window for the hair above the brow.
 * With `cowl` a head and two ears stand up into the hair window.
 *
 * Returns null when the photo window is too small to fit the eyes.
 */
function maskOutlines(
  window: Rect,
  p: BifoldParams,
  bridge: number,
  cowl: boolean,
): { cuts: Pt[][]; adds: Pt[][]; eyes: [Pt, Pt] } | null {
  const width = window.x1 - window.x0;
  const height = window.z1 - window.z0;
  if (height < 14) return null;

  // Fit the eyes inside the window, giving up spacing before giving up the mask.
  const widthOf = (s: number) => Math.max(2.4, Math.min(EYE_WIDTH, s - 1.6));
  let spacing = p.idEyeSpacing;
  while (spacing >= 3.6 && spacing + widthOf(spacing) + 2 * 1.4 > width) spacing -= 0.2;
  if (spacing < 3.6) return null;
  const eyeWidth = widthOf(spacing);
  const k = eyeWidth / EYE_WIDTH;
  const reach = spacing / 2 + eyeWidth / 2 + 1.4;
  const centre = (p.idPhotoLeft + p.idPhotoWidth / 2) + p.idEyeShift;
  const cx = clamp(centre, window.x0 + reach, window.x1 - reach);
  const ez = clamp(p.idEyeHeight, window.z0 + 7, window.z1 - 4);

  const cuts: Pt[][] = [];
  const adds: Pt[][] = [];
  const eyes: [Pt, Pt] = [[cx - spacing / 2, ez], [cx + spacing / 2, ez]];

  // Eye holes: a flat sill, and a brow that slopes down toward the nose at 45°.
  for (const outer of [-1, 1] as const) {
    const ex = cx + (outer * spacing) / 2;
    const at = (dx: number, dz: number): Pt => [ex + outer * dx * k, ez + dz * k];
    cuts.push([
      at(-2.2, -0.45),
      at(-1.0, -EYE_BOTTOM),
      at(1.2, -EYE_BOTTOM),
      at(2.2, -0.2),
      at(2.2, 0.6),
      at(1.4, EYE_TOP),
      at(-0.4, EYE_TOP),
    ]);
  }

  // Lower face: straight sides, then 45° up to a short flat under the nose.
  const flat = Math.min(bridge, 4, width / 3);
  const peak = ez - EYE_BOTTOM * k - 1.4;
  if (peak - window.z0 >= 3) {
    const left = Math.max(window.z0 + 0.5, peak - (cx - flat / 2 - window.x0));
    const right = Math.max(window.z0 + 0.5, peak - (window.x1 - cx - flat / 2));
    const fillet = Math.min(1.5, left - window.z0, right - window.z0);
    cuts.push([
      [window.x0 + fillet, window.z0],
      [window.x1 - fillet, window.z0],
      ...arc(window.x1 - fillet, window.z0 + fillet, fillet, -90, 0),
      [window.x1, window.z0 + fillet],
      [window.x1, right],
      [cx + flat / 2, peak],
      [cx - flat / 2, peak],
      [window.x0, left],
      [window.x0, window.z0 + fillet],
      ...arc(window.x0 + fillet, window.z0 + fillet, fillet, 180, 270),
    ]);
  }

  // Hair: the bottom edge is the top of the mask, lowest between the eyes and
  // sweeping up to the sides. The top gets 45° corners like any other window.
  const brow = ez + EYE_TOP * k;
  const corner = Math.max(1, (width - bridge) / 2);
  const sides = brow + 3.0;
  if (window.z1 - corner >= sides + 0.3) {
    cuts.push([
      [window.x0, sides],
      [cx - spacing / 2, brow + 1.6],
      [cx, brow + 1.2],
      [cx + spacing / 2, brow + 1.6],
      [window.x1, sides],
      [window.x1, window.z1 - corner],
      [window.x1 - corner, window.z1],
      [window.x0 + corner, window.z1],
      [window.x0, window.z1 - corner],
    ]);

    if (cowl) {
      const roofAt = (x: number) => Math.min(window.z1, window.z1 - corner + (x - window.x0), window.z1 - corner + (window.x1 - x));
      // Each side of the head either stops well clear of the frame or runs into it.
      const extent = (room: number) => (room >= 6.5 ? Math.min(7.4, room - 2) : room + 0.5);
      const l = extent(cx - window.x0);
      const r = extent(window.x1 - cx);
      const base = brow + 1.0;
      const crown = Math.max(sides + 1.5, window.z1 - 5.7);
      const tipL = Math.min(4.9, l - 1.6);
      const tipR = Math.min(4.9, r - 1.6);
      const tipZL = roofAt(cx - tipL) - 1.2;
      const tipZR = roofAt(cx + tipR) - 1.2;
      if (Math.min(tipZL, tipZR) - crown >= 2 && crown - 2 >= base + 0.5) {
        adds.push([
          [cx - l, base],
          [cx + r, base],
          [cx + r, crown - 2],
          [cx + r - 1.2, crown - 0.2],
          [cx + tipR, tipZR],
          [cx + Math.min(2.6, tipR - 1.8), crown],
          [cx - Math.min(2.6, tipL - 1.8), crown],
          [cx - tipL, tipZL],
          [cx - l + 1.2, crown - 0.2],
          [cx - l, crown - 2],
        ]);
      }
    }
  }

  return { cuts, adds, eyes };
}

function inset(box: Rect, by: number): Rect {
  return { x0: box.x0 + by, z0: box.z0 + by, x1: box.x1 - by, z1: box.z1 - by };
}

function clip(box: Rect, to: Rect): Rect | null {
  const out = {
    x0: Math.max(box.x0, to.x0),
    z0: Math.max(box.z0, to.z0),
    x1: Math.min(box.x1, to.x1),
    z1: Math.min(box.z1, to.z1),
  };
  return out.x1 > out.x0 && out.z1 > out.z0 ? out : null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Points strictly between the ends of an arc, angles in degrees, counter-clockwise. */
function arc(cx: number, cz: number, r: number, from: number, to: number): Pt[] {
  if (r <= 1e-6) return [];
  const pts: Pt[] = [];
  const n = 4;
  for (let i = 1; i < n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return pts;
}
