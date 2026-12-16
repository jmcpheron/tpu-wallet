import { DEFAULT_POT_PARAMS, type PotParams } from './params.ts';

export interface PotPreset {
  id: string;
  name: string;
  blurb: string;
  params: PotParams;
}

const preset = (id: string, name: string, blurb: string, overrides: Partial<PotParams>): PotPreset => ({
  id,
  name,
  blurb,
  params: { ...DEFAULT_POT_PARAMS, ...overrides },
});

export const POT_PRESETS: readonly PotPreset[] = [
  preset('succulent', 'Succulent', 'Eight sides and five levels, sized for a 2 inch succulent.', {}),
  preset('hex', 'Hex', 'Six sides and big, bold triangles.', {
    sides: 6,
    levels: 3,
    pleatDepth: 8,
    height: 52,
    creaseWidth: 2,
  }),
  preset('bellows', 'Bellows', 'Many shallow levels: the longest travel when pressed.', {
    sides: 10,
    levels: 8,
    pleatDepth: 5,
    height: 68,
    flare: 2,
  }),
  preset('tall', 'Tall', 'A narrower, taller pot for something with a long root.', {
    baseDiameter: 48,
    height: 84,
    levels: 7,
    pleatDepth: 6.5,
    flare: 3,
  }),
  preset('flat', 'Fold flat', 'A flared staircase of short levels. Every other one turns inside out, so the whole pot folds down to the height of one.', {
    baseDiameter: 50,
    height: 45,
    flare: 20,
    sides: 12,
    levels: 6,
    pleatDepth: 3,
    start: 1,
    wall: 0.8,
    crease: 0.45,
  }),
  preset('plain', 'Plain skin', 'No plates: the whole wall at one thickness, to feel the difference they make.', {
    wall: 0.8,
    crease: 0.8,
  }),
];

export const DEFAULT_POT_PRESET_ID = 'succulent';
