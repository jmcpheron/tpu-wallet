import { DEFAULT_PARAMS, FRONT_SLOT, ID_WINDOW, OUTSIDE_SLOT, type BifoldParams } from './params.ts';

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  params: BifoldParams;
}

const preset = (id: string, name: string, blurb: string, overrides: Partial<BifoldParams>): Preset => ({
  id,
  name,
  blurb,
  params: { ...DEFAULT_PARAMS, ...overrides },
});

export const PRESETS: readonly Preset[] = [
  preset('classic', 'Classic', 'Four card slots and a full-length bill compartment.', {}),
  preset('slim', 'Slim', 'One slot per side and thinner walls. About half the thickness.', {
    slotsLeft: 1,
    slotsRight: 1,
    outerWall: 0.8,
    billGap: 1.2,
    cardExposure: 14,
    cornerRadius: 4,
    edgeRadius: 1,
  }),
  preset('stacker', 'Stacker', 'Six slots, for people who carry every card they own.', {
    slotsLeft: 3,
    slotsRight: 3,
    cardStagger: 9,
    cardExposure: 10,
    height: 84,
    width: 106,
  }),
  preset('double-up', 'Double-up', 'Four wide slots that each hold two cards.', {
    cardGap: 1.8,
    width: 106,
  }),
  preset('sturdy', 'Sturdy', 'A thicker shell for a firmer feel, kept thin round the fold so it still closes.', {
    outerWall: 1.6,
    width: 106,
  }),
  preset('tall-notes', 'Tall notes', 'Extra height for euro, pound and other taller banknotes.', {
    height: 92,
    linerDrop: 5,
    cardStagger: 14,
  }),
  preset('commuter', 'Commuter', 'A covered slot on the outside for a transit card, and a side-opening slot inside.', {
    outsideSlot: OUTSIDE_SLOT.right,
    frontLeft: FRONT_SLOT.side,
  }),
  preset('id-front', 'ID front', 'The classic, with a window on one side that shows your whole ID.', {
    idWindow: ID_WINDOW.full,
  }),
  preset('incognito', 'Incognito', 'An ID window that shows the photo through a mask: eyes and smile only.', {
    idWindow: ID_WINDOW.mask,
  }),
];

export const DEFAULT_PRESET_ID = 'classic';
