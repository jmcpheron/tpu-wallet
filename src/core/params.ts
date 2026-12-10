/**
 * Parameter schema for the bifold wallet.
 *
 * The schema is the single source of truth: the web UI builds its controls from
 * it, the CLI reads defaults from it, and URLs serialise against it. All
 * lengths are millimetres, angles are degrees.
 */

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

  // Card pockets
  pocketsPerSide: number;
  cardGap: number;
  cardExposure: number;
  cardStagger: number;
  cardClearance: number;
  notchWidth: number;
  notchDepth: number;

  // Fold
  closeGap: number;
  printAngle: number;

  // Edges
  cornerRadius: number;
  bottomChamfer: number;
  edgeRadius: number;
}

export type ParamKey = keyof BifoldParams;

export interface ParamDef {
  key: ParamKey;
  label: string;
  group: string;
  unit: 'mm' | '°' | '';
  min: number;
  max: number;
  step: number;
  default: number;
  help: string;
  integer?: boolean;
  /** Hidden behind the "fine tuning" disclosure in the UI. */
  advanced?: boolean;
}

export const PARAM_GROUPS = ['Size', 'Cards', 'Cash', 'Fold', 'Walls', 'Edges'] as const;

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
    key: 'pocketsPerSide', label: 'Card slots per side', group: 'Cards', unit: '',
    min: 0, max: 3, step: 1, default: 2, integer: true,
    help: 'Number of stacked card slots on each half. Every slot adds a wall and a gap to the thickness.',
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
    key: 'cardClearance', label: 'Card side clearance', group: 'Cards', unit: 'mm',
    min: 0.4, max: 4, step: 0.1, default: 1.4, advanced: true,
    help: 'Total side-to-side play around a card in its slot.',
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

  // --- Walls ----------------------------------------------------------------
  {
    key: 'outerWall', label: 'Outer shell', group: 'Walls', unit: 'mm',
    min: 0.4, max: 2.4, step: 0.05, default: 1.2,
    help: 'Thickness of the outside wall. Use a multiple of your line width: 1.2 mm is three 0.4 mm lines.',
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
];

export const DEFAULT_PARAMS: BifoldParams = Object.fromEntries(
  PARAM_DEFS.map((d) => [d.key, d.default]),
) as unknown as BifoldParams;

const DEF_BY_KEY = new Map(PARAM_DEFS.map((d) => [d.key, d]));

export function paramDef(key: ParamKey): ParamDef {
  const def = DEF_BY_KEY.get(key);
  if (!def) throw new Error(`Unknown parameter: ${key}`);
  return def;
}

/**
 * Coerce arbitrary input into a complete, in-range parameter set. Unknown keys
 * are dropped and missing or non-numeric values fall back to defaults, so this
 * is safe to call on URL input.
 */
export function normalizeParams(input: object = {}): BifoldParams {
  const source = input as Record<string, unknown>;
  const out = { ...DEFAULT_PARAMS };
  for (const def of PARAM_DEFS) {
    const raw = source[def.key];
    const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    let v = Math.min(def.max, Math.max(def.min, n));
    if (def.integer) v = Math.round(v);
    out[def.key] = v;
  }
  return out;
}

/** Only the values that differ from the defaults, for compact URLs and files. */
export function diffFromDefaults(params: BifoldParams): Partial<BifoldParams> {
  const out: Partial<BifoldParams> = {};
  for (const def of PARAM_DEFS) {
    if (Math.abs(params[def.key] - def.default) > 1e-9) out[def.key] = params[def.key];
  }
  return out;
}
