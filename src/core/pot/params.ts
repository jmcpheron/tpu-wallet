/**
 * Parameter schema for the pleated pot: a small planter whose wall is a
 * circular accordion of triangles. See docs/pot.md.
 */

import { defineSchema, type ParamDef, type SchemaIssue } from '../schema.ts';

export interface PotParams {
  // Size
  baseDiameter: number;
  height: number;
  flare: number;

  // Pleats
  sides: number;
  levels: number;
  pleatDepth: number;
  start: number;

  // Walls
  wall: number;
  crease: number;
  creaseWidth: number;
  floor: number;

  // Rim and base
  rimHeight: number;
  rimWall: number;
  drainHole: number;
}

export type PotParamKey = keyof PotParams;
export type PotParamDef = ParamDef<PotParams>;
export type PotIssue = SchemaIssue<PotParams>;

export const POT_PARAM_GROUPS = ['Size', 'Pleats', 'Walls', 'Rim and base'] as const;

const plated = (p: PotParams) => p.crease < p.wall - 1e-9;
const rimmed = (p: PotParams) => p.rimHeight > 0;

export const POT_PARAM_DEFS: readonly PotParamDef[] = [
  // --- Size -----------------------------------------------------------------
  {
    key: 'baseDiameter', label: 'Base diameter', group: 'Size', unit: 'mm',
    min: 30, max: 140, step: 1, default: 60,
    help: 'Corner to corner across the base. A 2 inch nursery pot is about 50 mm across.',
  },
  {
    key: 'height', label: 'Height', group: 'Size', unit: 'mm',
    min: 20, max: 160, step: 1, default: 54,
    help: 'Overall height as printed, rim included. Divided evenly among the levels.',
  },
  {
    key: 'flare', label: 'Flare', group: 'Size', unit: '°',
    min: 0, max: 30, step: 0.5, default: 4,
    help: 'How much the pot widens toward the top. It adds to the lean of every level that goes outward and takes from every level that comes back in. A pot can only fold flat if it flares: each pair of levels has to step out far enough to tuck down beside the pair below.',
  },

  // --- Pleats ---------------------------------------------------------------
  {
    key: 'sides', label: 'Sides', group: 'Pleats', unit: '',
    min: 5, max: 16, step: 1, default: 8, integer: true,
    help: 'Each ring is a polygon with this many sides, and each ring is turned half a side from the one below, which is what makes the wall out of triangles. More sides is rounder and stiffer to press.',
  },
  {
    key: 'levels', label: 'Levels', group: 'Pleats', unit: '',
    min: 2, max: 12, step: 1, default: 5, integer: true,
    help: 'Number of bands of triangles. The wall goes one way on the first, back on the second, and so on.',
  },
  {
    key: 'pleatDepth', label: 'Pleat depth', group: 'Pleats', unit: 'mm',
    min: 0, max: 20, step: 0.5, default: 6,
    help: 'How much farther out the wide rings are than the narrow ones. Deeper pleats press down more easily and lean harder: watch the steepest overhang.',
  },
  {
    key: 'start', label: 'First fold', group: 'Pleats', unit: '',
    min: 0, max: 1, step: 1, default: 0, integer: true, options: ['Out', 'In'],
    help: 'Which way the wall goes as it leaves the base. On a flared pot, In makes a staircase: the first level stands nearly upright and the second leans out, and it is the leaning levels that turn inside out when the pot folds flat.',
  },

  // --- Walls ----------------------------------------------------------------
  {
    key: 'wall', label: 'Panel thickness', group: 'Walls', unit: 'mm',
    min: 0.4, max: 2.4, step: 0.05, default: 1.0,
    help: 'Thickness of each triangle. Anything above the crease thickness is added as a raised plate on the face of the triangle that looks upward, so its edges print without support.',
  },
  {
    key: 'crease', label: 'Crease thickness', group: 'Walls', unit: 'mm',
    min: 0.3, max: 1.6, step: 0.05, default: 0.5,
    help: 'Thickness of the skin along every fold line. Stiffness goes with thickness cubed, so half the thickness bends eight times as easily. One line of a 0.4 mm nozzle is about 0.45 mm.',
  },
  {
    key: 'creaseWidth', label: 'Crease width', group: 'Walls', unit: 'mm',
    min: 0.6, max: 6, step: 0.1, default: 1.6, showIf: plated,
    help: 'Width of the thin strip along each fold line, between one plate and the next.',
  },
  {
    key: 'floor', label: 'Floor', group: 'Walls', unit: 'mm',
    min: 0.6, max: 3, step: 0.1, default: 1.2,
    help: 'Thickness of the base.',
  },

  // --- Rim and base ---------------------------------------------------------
  {
    key: 'rimHeight', label: 'Rim height', group: 'Rim and base', unit: 'mm',
    min: 0, max: 10, step: 0.5, default: 3,
    help: 'A plain upright band round the top: something firm to press on, and it keeps the mouth in shape. 0 leaves the last pleat as the edge.',
  },
  {
    key: 'rimWall', label: 'Rim thickness', group: 'Rim and base', unit: 'mm',
    min: 0.4, max: 3, step: 0.05, default: 1.2, showIf: rimmed,
    help: 'Thickness of the rim, flat to flat.',
  },
  {
    key: 'drainHole', label: 'Drain hole', group: 'Rim and base', unit: 'mm',
    min: 0, max: 20, step: 0.5, default: 6,
    help: 'Diameter of the hole in the middle of the floor. 0 for none.',
  },
];

export const POT_SCHEMA = defineSchema<PotParams>(POT_PARAM_DEFS, POT_PARAM_GROUPS);
export const DEFAULT_POT_PARAMS: PotParams = POT_SCHEMA.defaults;
