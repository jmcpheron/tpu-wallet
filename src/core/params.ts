/**
 * Parameter schema for the bifold wallet.
 *
 * The schema is the single source of truth: the web UI builds its controls from
 * it, the CLI reads defaults from it, and URLs serialise against it. All
 * lengths are millimetres, angles are degrees.
 */

import { defineSchema, type ParamDef as SchemaParamDef, type Schema } from './schema.ts';

export interface BifoldParams {
  // Overall size (folded)
  width: number;
  height: number;

  // Wall thicknesses
  outerWall: number;
  linerWall: number;
  pocketWall: number;
  floor: number;
  seam: number;

  // Bill compartment
  billGap: number;
  linerDrop: number;
  hingeFloorGap: number;
  floorTaper: number;

  // Card pockets. Left and right are as you look into the open wallet.
  slotsLeft: number;
  slotsRight: number;
  frontLeft: number;
  frontRight: number;
  outsideSlot: number;
  cardGap: number;
  cardExposure: number;
  cardStagger: number;
  cardClearance: number;
  notchWidth: number;
  notchDepth: number;
  sideReveal: number;
  pushWidth: number;
  pushReveal: number;

  // ID window: the front slot on one side, cut away to show an ID card
  idWindow: number;
  idSide: number;
  idExposure: number;
  idFrame: number;
  idBridge: number;
  idEyeHeight: number;
  idEyeSpacing: number;
  idEyeShift: number;
  idPhotoLeft: number;
  idPhotoBottom: number;
  idPhotoWidth: number;
  idPhotoHeight: number;
  idNameBottom: number;
  idNameHeight: number;
  idNameWidth: number;

  // Fold
  closeGap: number;
  printAngle: number;
  foldWall: number;
  foldReach: number;

  // Printing aids
  brace: number;
  braceWall: number;

  // Edges
  cornerRadius: number;
  bottomChamfer: number;
  edgeRadius: number;
}

export type ParamKey = keyof BifoldParams;
export type ParamDef = SchemaParamDef<BifoldParams>;

export const PARAM_GROUPS = ['Size', 'Cards', 'ID window', 'Cash', 'Fold', 'Walls', 'Edges', 'Printing'] as const;

/** Values of `frontLeft` and `frontRight`: how the front slot on that side opens. */
export const FRONT_SLOT = { top: 0, push: 1, side: 2 } as const;

/** Values of `outsideSlot`. */
export const OUTSIDE_SLOT = { off: 0, left: 1, right: 2, both: 3 } as const;

/** Values of `idWindow`. */
export const ID_WINDOW = { off: 0, full: 1, photoName: 2, photo: 3, mask: 4, cowl: 5 } as const;

const idOn = (p: BifoldParams) => p.idWindow !== ID_WINDOW.off;
const idPhoto = (p: BifoldParams) => p.idWindow >= ID_WINDOW.photoName;
const idMasked = (p: BifoldParams) => p.idWindow >= ID_WINDOW.mask;
const idNamed = (p: BifoldParams) => p.idWindow === ID_WINDOW.photoName;
const foldThinned = (p: BifoldParams) => p.foldWall < Math.max(p.outerWall, p.linerWall) - 1e-9;
const braced = (p: BifoldParams) => p.brace !== 0;
const anyFront = (p: BifoldParams, style: number) =>
  (p.slotsLeft > 0 && p.frontLeft === style) || (p.slotsRight > 0 && p.frontRight === style);
const pushed = (p: BifoldParams) => anyFront(p, FRONT_SLOT.push) || p.outsideSlot !== OUTSIDE_SLOT.off;
const FRONT_OPTIONS = ['Top', 'Push-up', 'Side'] as const;
const FRONT_HELP =
  'How the front slot on this side opens. Top fans out with the others. Push-up covers the card and has a hole to push it up with your thumb. Side opens toward the fold, with the card sliding out sideways.';

export const PARAM_DEFS: readonly ParamDef[] = [
  // --- Size -----------------------------------------------------------------
  {
    key: 'width', label: 'Folded width', group: 'Size', unit: 'mm',
    min: 96, max: 130, step: 0.5, default: 105,
    help: 'Width of the closed wallet, spine to open edge. A card is 85.6 mm, so there is not much room to go smaller.',
  },
  {
    key: 'height', label: 'Height', group: 'Size', unit: 'mm',
    min: 68, max: 100, step: 0.5, default: 80,
    help: 'Height of the wallet. This is also the print height, since it prints standing on its bottom edge. US bills are 66.3 mm tall.',
  },

  // --- Cards ----------------------------------------------------------------
  {
    key: 'slotsLeft', label: 'Slots on the left', group: 'Cards', unit: '',
    min: 0, max: 3, step: 1, default: 2, integer: true,
    help: 'Number of stacked card slots on the left half, as you look into the open wallet. Every slot adds a wall and a gap to the thickness; the fold is sized for the side with more.',
  },
  {
    key: 'slotsRight', label: 'Slots on the right', group: 'Cards', unit: '',
    min: 0, max: 3, step: 1, default: 2, integer: true,
    help: 'Number of stacked card slots on the right half, as you look into the open wallet.',
  },
  {
    key: 'frontLeft', label: 'Left front slot', group: 'Cards', unit: '',
    min: 0, max: 2, step: 1, default: FRONT_SLOT.top, integer: true, options: FRONT_OPTIONS,
    showIf: (p) => p.slotsLeft > 0,
    help: FRONT_HELP,
  },
  {
    key: 'frontRight', label: 'Right front slot', group: 'Cards', unit: '',
    min: 0, max: 2, step: 1, default: FRONT_SLOT.top, integer: true, options: FRONT_OPTIONS,
    showIf: (p) => p.slotsRight > 0,
    help: FRONT_HELP,
  },
  {
    key: 'outsideSlot', label: 'Outside slot', group: 'Cards', unit: '',
    min: 0, max: 3, step: 1, default: OUTSIDE_SLOT.off, integer: true, options: ['Off', 'Left', 'Right', 'Both'],
    help: 'A slot on the outside of the wallet, for a transit or tap card you can use without opening it. It covers the card, with a hole to push it up and out.',
  },
  {
    key: 'cardGap', label: 'Slot gap', group: 'Cards', unit: 'mm',
    min: 0.8, max: 3, step: 0.1, default: 1.0,
    help: 'Printed gap a card slides into. A card is 0.76 mm thick; 1.0 mm grips one card, 1.8 mm takes two.',
  },
  {
    key: 'cardExposure', label: 'Card reveal', group: 'Cards', unit: 'mm',
    min: 4, max: 26, step: 0.5, default: 12,
    help: 'How much of each card sticks out above its slot.',
  },
  {
    key: 'cardStagger', label: 'Slot stagger', group: 'Cards', unit: 'mm',
    min: 0, max: 20, step: 0.5, default: 12,
    help: 'Vertical step between one slot and the slot behind it, so the cards fan out.',
  },
  {
    key: 'notchWidth', label: 'Thumb notch width', group: 'Cards', unit: 'mm',
    min: 0, max: 40, step: 1, default: 22,
    help: 'Width of the scoop in the top of each slot wall. Set the depth to 0 for a straight edge.',
  },
  {
    key: 'notchDepth', label: 'Thumb notch depth', group: 'Cards', unit: 'mm',
    min: 0, max: 14, step: 0.5, default: 6,
    help: 'Depth of the thumb scoop. 0 disables it.',
  },
  {
    key: 'sideReveal', label: 'Side reveal', group: 'Cards', unit: 'mm',
    min: 4, max: 25, step: 0.5, default: 12, showIf: (p) => anyFront(p, FRONT_SLOT.side),
    help: 'How much of the card in a side-opening slot shows toward the fold, for your thumb to slide it out.',
  },
  {
    key: 'pushWidth', label: 'Push hole width', group: 'Cards', unit: 'mm',
    min: 10, max: 30, step: 0.5, default: 18, showIf: pushed,
    help: 'Width of the thumb hole in a push-up or outside slot. Its top comes to a 45° point, so it prints without support.',
  },
  {
    key: 'pushReveal', label: 'Push-up reveal', group: 'Cards', unit: 'mm',
    min: 0, max: 15, step: 0.5, default: 3, showIf: pushed,
    help: 'How much of the card sticks out above a push-up or outside slot. 0 hides it completely.',
  },
  {
    key: 'cardClearance', label: 'Card side clearance', group: 'Cards', unit: 'mm',
    min: 0.4, max: 4, step: 0.1, default: 1.4, advanced: true,
    help: 'Total side-to-side play around a card in its slot.',
  },

  // --- ID window ------------------------------------------------------------
  // The position defaults are measured from the California DMV's published
  // sample of the licence design issued from October 2025. Positions are from
  // the left and bottom edges of the card, held the right way up.
  {
    key: 'idWindow', label: 'Window', group: 'ID window', unit: '',
    min: 0, max: 5, step: 1, default: 0, integer: true,
    options: ['Off', 'Full', 'Photo + name', 'Photo', 'Mask', 'Cowl'],
    help: 'Cuts a window in the front slot on one side. Full shows nearly the whole card. Photo + name hides the address. Photo shows the picture alone. Mask and Cowl cover the photo except for the eyes and the lower face.',
  },
  {
    key: 'idSide', label: 'Side', group: 'ID window', unit: '',
    min: 0, max: 1, step: 1, default: 1, integer: true, options: ['Left', 'Right'], showIf: idOn,
    help: 'Which half carries the ID, as you look into the open wallet.',
  },
  {
    key: 'idExposure', label: 'ID reveal', group: 'ID window', unit: 'mm',
    min: 1, max: 20, step: 0.5, default: 3, showIf: idOn,
    help: 'How much of the ID sticks out above its slot. Less than the other cards, so the wall covers what the window does not show.',
  },
  {
    key: 'idFrame', label: 'Frame width', group: 'ID window', unit: 'mm',
    min: 2.5, max: 12, step: 0.5, default: 4, showIf: (p) => p.idWindow === ID_WINDOW.full,
    help: 'How far the frame of the full window laps over the edges of the card. This lap is what keeps the card in.',
  },
  {
    key: 'idBridge', label: 'Longest bridge', group: 'ID window', unit: 'mm',
    min: 4, max: 60, step: 1, default: 12, showIf: idOn,
    help: 'The widest flat span the printer is asked to bridge across the top of a window. Anything wider gets 45° corners, bars, or an open top instead, so it still prints without supports. Raise it only if your printer bridges TPU well.',
  },
  {
    key: 'idEyeHeight', label: 'Eye line', group: 'ID window', unit: 'mm',
    min: 15, max: 45, step: 0.2, default: 29.2, showIf: idMasked,
    help: 'Height of the eyes in your photo, measured up from the bottom edge of the card.',
  },
  {
    key: 'idEyeSpacing', label: 'Eye spacing', group: 'ID window', unit: 'mm',
    min: 4, max: 12, step: 0.2, default: 7.2, showIf: idMasked,
    help: 'Distance between the centres of the eyes in your photo.',
  },
  {
    key: 'idEyeShift', label: 'Eyes left or right', group: 'ID window', unit: 'mm',
    min: -5, max: 5, step: 0.1, default: 0.5, showIf: idMasked,
    help: 'Moves the mask sideways, for a face that is not centred in the photo. Positive is toward the right.',
  },
  {
    key: 'idPhotoLeft', label: 'Photo left edge', group: 'ID window', unit: 'mm',
    min: 2, max: 30, step: 0.1, default: 5.5, advanced: true, showIf: idPhoto,
    help: 'Left edge of the photo, from the left edge of the card.',
  },
  {
    key: 'idPhotoBottom', label: 'Photo bottom edge', group: 'ID window', unit: 'mm',
    min: 2, max: 30, step: 0.1, default: 10.6, advanced: true, showIf: idPhoto,
    help: 'Bottom edge of the photo, from the bottom edge of the card.',
  },
  {
    key: 'idPhotoWidth', label: 'Photo width', group: 'ID window', unit: 'mm',
    min: 10, max: 40, step: 0.1, default: 25.6, advanced: true, showIf: idPhoto,
    help: 'Width of the photo on the card.',
  },
  {
    key: 'idPhotoHeight', label: 'Photo height', group: 'ID window', unit: 'mm',
    min: 10, max: 45, step: 0.1, default: 33.9, advanced: true, showIf: idPhoto,
    help: 'Height of the photo on the card.',
  },
  {
    key: 'idNameBottom', label: 'Name bottom edge', group: 'ID window', unit: 'mm',
    min: 5, max: 48, step: 0.1, default: 30.4, advanced: true, showIf: idNamed,
    help: 'Bottom of the name lines, from the bottom edge of the card. The address starts just below, so this edge decides what stays hidden.',
  },
  {
    key: 'idNameHeight', label: 'Name height', group: 'ID window', unit: 'mm',
    min: 2, max: 15, step: 0.1, default: 5.3, advanced: true, showIf: idNamed,
    help: 'Height of the name lines.',
  },
  {
    key: 'idNameWidth', label: 'Name width', group: 'ID window', unit: 'mm',
    min: 8, max: 50, step: 0.5, default: 28, advanced: true, showIf: idNamed,
    help: 'Width of the name window, starting just right of the photo.',
  },

  // --- Cash -----------------------------------------------------------------
  {
    key: 'billGap', label: 'Bill gap', group: 'Cash', unit: 'mm',
    min: 1, max: 5, step: 0.1, default: 1.6,
    help: 'Printed gap between the outer shell and the liner. The walls flex, so this is a resting size, not a limit.',
  },
  {
    key: 'linerDrop', label: 'Liner drop', group: 'Cash', unit: 'mm',
    min: 0, max: 20, step: 0.5, default: 4,
    help: 'How far the liner sits below the outer shell, which makes the bill opening easier to find.',
  },
  {
    key: 'hingeFloorGap', label: 'Floor gap at fold', group: 'Cash', unit: 'mm',
    min: 2, max: 35, step: 0.5, default: 12,
    help: 'Distance from the fold, on each half, before the floor starts joining shell and liner. This free stretch is what lets the longer shell bow out when the wallet opens.',
  },
  {
    key: 'floorTaper', label: 'Floor taper', group: 'Cash', unit: 'mm',
    min: 0, max: 15, step: 0.5, default: 5, advanced: true,
    help: 'Length over which the floor thins out toward the fold, spreading the peel stress where the shell bows away.',
  },

  // --- Fold -----------------------------------------------------------------
  {
    key: 'printAngle', label: 'Print angle', group: 'Fold', unit: '°',
    min: 0, max: 60, step: 1, default: 10,
    help: 'How far open the wallet is printed. Small angles give a wallet that rests closed; 0 prints it fully folded with only the closed gap between the halves.',
  },
  {
    key: 'closeGap', label: 'Closed gap', group: 'Fold', unit: 'mm',
    min: 0.6, max: 5, step: 0.1, default: 1.0,
    help: 'Space left between the two inside faces when the wallet is fully closed. Sets the radius of the fold.',
  },
  {
    key: 'foldWall', label: 'Fold thickness', group: 'Fold', unit: 'mm',
    min: 0.4, max: 2.4, step: 0.05, default: 1.2,
    help: 'The thickest the shell and liner are allowed to be round the fold. Raise Outer shell above this for a firmer wallet that still folds easily, or lower this for a softer fold.',
  },
  {
    key: 'foldReach', label: 'Thin stretch', group: 'Fold', unit: 'mm',
    min: 0, max: 30, step: 0.5, default: 8, advanced: true, showIf: foldThinned,
    help: 'How far along each half from the fold the walls stay at the fold thickness before tapering up to full thickness.',
  },

  // --- Walls ----------------------------------------------------------------
  {
    key: 'outerWall', label: 'Outer shell', group: 'Walls', unit: 'mm',
    min: 0.4, max: 2.4, step: 0.05, default: 1.2,
    help: 'Thickness of the outside wall. Use a multiple of your line width: 1.2 mm is three 0.4 mm lines. Past 1.6 mm, set wall loops to 3 in your slicer so it still prints solid. The fold stays at Fold thickness.',
  },
  {
    key: 'linerWall', label: 'Liner', group: 'Walls', unit: 'mm',
    min: 0.4, max: 2, step: 0.05, default: 0.8,
    help: 'Thickness of the wall between cash and cards.',
  },
  {
    key: 'pocketWall', label: 'Slot walls', group: 'Walls', unit: 'mm',
    min: 0.4, max: 2, step: 0.05, default: 0.8,
    help: 'Thickness of each card slot wall.',
  },
  {
    key: 'floor', label: 'Floor', group: 'Walls', unit: 'mm',
    min: 0.4, max: 3, step: 0.1, default: 1.2,
    help: 'Thickness of the bottom of the bill compartment and of each card slot.',
  },
  {
    key: 'seam', label: 'Side seams', group: 'Walls', unit: 'mm',
    min: 0.8, max: 4, step: 0.1, default: 1.2,
    help: 'Width of the solid joins that close the sides of the compartments.',
  },

  // --- Edges ----------------------------------------------------------------
  {
    key: 'cornerRadius', label: 'Top corner radius', group: 'Edges', unit: 'mm',
    min: 0, max: 12, step: 0.5, default: 5,
    help: 'Rounding of the top corners at the open edge.',
  },
  {
    key: 'bottomChamfer', label: 'Bottom chamfer', group: 'Edges', unit: 'mm',
    min: 0, max: 4, step: 0.1, default: 1.0,
    help: 'A 45° bevel on the bottom corners at the open edge. A chamfer rather than a radius, so it prints without support.',
  },
  {
    key: 'edgeRadius', label: 'Edge rounding', group: 'Edges', unit: 'mm',
    min: 0, max: 2.5, step: 0.1, default: 1.5, advanced: true,
    help: 'Rounding of the long vertical edges at the open end, where the wallet meets your hand.',
  },

  // --- Printing -------------------------------------------------------------
  {
    key: 'brace', label: 'Tear-off brace', group: 'Printing', unit: '',
    min: 0, max: 1, step: 1, default: 0, integer: true, options: ['Off', 'On'],
    help: 'A thin web printed across the open edges, joining the two halves into a closed triangle so they cannot sway as the print gets tall. Cut it off afterwards.',
  },
  {
    key: 'braceWall', label: 'Brace thickness', group: 'Printing', unit: 'mm',
    min: 0.4, max: 1.6, step: 0.05, default: 0.8, advanced: true, showIf: braced,
    help: 'Thickness of the brace. Two lines (0.8 mm) lets the slicer run one unbroken wall round the whole print; one line is easier to cut away.',
  },
];

const baseSchema = defineSchema<BifoldParams>(PARAM_DEFS, PARAM_GROUPS);

/**
 * Links made before the halves could differ had one slot count for both. It
 * still sets both, unless the new counts are given too.
 */
function upgrade(input: object): object {
  const source = input as Record<string, unknown>;
  if (!('pocketsPerSide' in source)) return input;
  const { pocketsPerSide, ...rest } = source;
  return { slotsLeft: pocketsPerSide, slotsRight: pocketsPerSide, ...rest };
}

export const BIFOLD_SCHEMA: Schema<BifoldParams> = {
  ...baseSchema,
  normalize: (input = {}) => baseSchema.normalize(upgrade(input)),
};

export const DEFAULT_PARAMS: BifoldParams = BIFOLD_SCHEMA.defaults;

export function paramDef(key: ParamKey): ParamDef {
  return BIFOLD_SCHEMA.def(key);
}

/**
 * Coerce arbitrary input into a complete, in-range parameter set. Unknown keys
 * are dropped and missing or non-numeric values fall back to defaults, so this
 * is safe to call on URL input.
 */
export function normalizeParams(input: object = {}): BifoldParams {
  return BIFOLD_SCHEMA.normalize(input);
}

/** Only the values that differ from the defaults, for compact URLs and files. */
export function diffFromDefaults(params: BifoldParams): Partial<BifoldParams> {
  return BIFOLD_SCHEMA.diff(params);
}
