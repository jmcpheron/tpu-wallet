import { describe, expect, it } from 'vitest';
import { BILL, CARD, DEFAULT_PARAMS, ID_MIN_LAP, ID_WINDOW, computeLayout, summarize, type BifoldParams } from '../src/core/index.ts';

const layoutOf = (overrides: Partial<BifoldParams> = {}) => computeLayout({ ...DEFAULT_PARAMS, ...overrides });

describe('computeLayout', () => {
  it('stacks the layers of a half without gaps or overlaps', () => {
    const { layout } = layoutOf();
    const faces = [
      layout.r0,
      ...layout.pockets.toReversed().flatMap((p) => [p.wall[0], p.wall[1], p.gap[0], p.gap[1]]),
      ...layout.liner,
      ...layout.outer,
    ];
    for (let i = 1; i < faces.length; i++) expect(faces[i]).toBeGreaterThanOrEqual(faces[i - 1]!);
    // Each slot wall's outer face is exactly its gap's inner face, and so on up.
    for (const p of layout.pockets) expect(p.wall[1]).toBe(p.gap[0]);
    expect(layout.pockets[0]!.gap[1]).toBe(layout.liner[0]);
    expect(layout.pockets.at(-1)!.wall[0]).toBe(layout.r0);
  });

  it('makes the folded width come out as asked', () => {
    const { layout } = layoutOf({ width: 112 });
    expect(layout.length + layout.outer[1]).toBeCloseTo(112, 9);
  });

  it('leaves the closed gap between the two inside faces', () => {
    const { layout } = layoutOf({ closeGap: 2 });
    expect(2 * layout.r0).toBeCloseTo(2, 9);
  });

  it('sizes each slot for a card with clearance', () => {
    const { layout } = layoutOf();
    expect(layout.cardSpan[1] - layout.cardSpan[0]).toBeCloseTo(CARD.length + DEFAULT_PARAMS.cardClearance, 9);
    for (const p of layout.pockets) {
      expect(p.gap[1] - p.gap[0]).toBeCloseTo(DEFAULT_PARAMS.cardGap, 9);
      expect(p.floorZ + CARD.height - p.topZ).toBeCloseTo(DEFAULT_PARAMS.cardExposure, 9);
    }
  });

  it('staggers slots upward toward the liner', () => {
    const { layout } = layoutOf({ pocketsPerSide: 3, cardStagger: 8, height: 90 });
    const [back, middle, front] = layout.pockets;
    expect(back!.floorZ - middle!.floorZ).toBeCloseTo(8, 9);
    expect(middle!.floorZ - front!.floorZ).toBeCloseTo(8, 9);
    expect(front!.floorZ).toBe(DEFAULT_PARAMS.floor);
  });

  it('keeps a sensible fold radius with no slots at all', () => {
    const { layout, issues } = layoutOf({ pocketsPerSide: 0 });
    expect(issues).toEqual([]);
    expect(layout.pockets).toEqual([]);
    expect(layout.r0).toBe(layout.liner[0]);
    expect(layout.liner[0]).toBeGreaterThanOrEqual(1.5);
  });

  it('has no issues at the defaults, and holds US cash', () => {
    const { layout, issues } = layoutOf();
    expect(issues).toEqual([]);
    const summary = summarize(DEFAULT_PARAMS, layout);
    expect(summary.billDepth).toBeGreaterThan(BILL.height);
    expect(summary.billLength).toBeGreaterThan(BILL.length);
    expect(summary.cardCapacity).toBe(4);
    expect(summary.shellSlack).toBeGreaterThan(0);
  });
});

describe('fold thickness', () => {
  it('leaves both walls alone at the defaults, using the very same faces', () => {
    const { layout } = layoutOf();
    expect(layout.fold.shellInner).toBe(layout.outer[0]);
    expect(layout.fold.linerOuter).toBe(layout.liner[1]);
  });

  it('caps the shell round the fold when the shell is made thicker', () => {
    const { layout } = layoutOf({ outerWall: 2, width: 106 });
    expect(layout.outer[1] - layout.outer[0]).toBeCloseTo(2, 9);
    expect(layout.outer[1] - layout.fold.shellInner).toBeCloseTo(1.2, 9);
    expect(layout.fold.linerOuter).toBe(layout.liner[1]);
    // Thin for 8 mm, then 4 mm of taper per millimetre of difference.
    expect(layout.fold.thinEnd).toBe(8);
    expect(layout.fold.shellFull).toBeCloseTo(8 + 3.2, 9);
  });

  it('caps the liner too once the fold is thinner than it', () => {
    const { layout } = layoutOf({ foldWall: 0.6 });
    expect(layout.outer[1] - layout.fold.shellInner).toBeCloseTo(0.6, 9);
    expect(layout.fold.linerOuter - layout.liner[0]).toBeCloseTo(0.6, 9);
    expect(layout.fold.linerFull).toBeCloseTo(8 + 2, 9);
  });

  it('does not change the outside size of the wallet', () => {
    const thick = layoutOf({ outerWall: 2 });
    const thin = layoutOf({ outerWall: 2, foldWall: 0.4 });
    expect(thin.layout.outer).toEqual(thick.layout.outer);
    expect(summarize(DEFAULT_PARAMS, thin.layout).foldedThickness).toBe(summarize(DEFAULT_PARAMS, thick.layout).foldedThickness);
  });
});

describe('tear-off brace', () => {
  it('is off by default', () => {
    expect(layoutOf().layout.brace).toBeNull();
  });

  it('joins the middle of the shell and stops where the top corner rounds over', () => {
    const { layout, issues } = layoutOf({ brace: 1 });
    expect(issues).toEqual([]);
    const brace = layout.brace!;
    expect(brace.wall).toBe(DEFAULT_PARAMS.braceWall);
    expect(brace.tabR).toBeCloseTo((layout.outer[0] + layout.outer[1]) / 2, 9);
    expect(brace.tabStart).toBeLessThan(layout.length - layout.edgeRadiusOuter);
    expect(brace.top).toBeCloseTo(layout.height - layout.cornerRadius, 9);
  });

  it('adds its standoff and thickness to the bed length', () => {
    const plain = summarize(DEFAULT_PARAMS, layoutOf().layout);
    const braced = summarize(DEFAULT_PARAMS, layoutOf({ brace: 1 }).layout);
    expect(braced.printLength - plain.printLength).toBeCloseTo(1.5 + DEFAULT_PARAMS.braceWall, 6);
    expect(braced.printDepth - plain.printDepth).toBeLessThan(0.2);
  });
});

describe('validation', () => {
  it('rejects a wallet too narrow for a card, and says how wide it must be', () => {
    const { issues } = layoutOf({ width: 96 });
    const error = issues.find((i) => i.level === 'error');
    expect(error?.keys).toContain('width');
    const need = Number(/at least ([\d.]+) mm/.exec(error!.message)![1]);
    expect(layoutOf({ width: need }).issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(layoutOf({ width: need - 0.5 }).issues.some((i) => i.level === 'error')).toBe(true);
  });

  it('rejects slots taller than the liner', () => {
    const { issues } = layoutOf({ pocketsPerSide: 3, cardStagger: 20 });
    expect(issues.some((i) => i.level === 'error' && i.keys.includes('cardStagger'))).toBe(true);
  });

  it('warns when bills will stick out', () => {
    const { issues } = layoutOf({ height: 68, pocketsPerSide: 1 });
    expect(issues.some((i) => i.level === 'warning' && /bills/.test(i.message))).toBe(true);
    expect(issues.some((i) => i.level === 'error')).toBe(false);
  });

  it('drops a thumb notch that is too shallow or narrow to exist', () => {
    expect(layoutOf().layout.notch).not.toBeNull();
    expect(layoutOf({ notchDepth: 0 }).layout.notch).toBeNull();
    expect(layoutOf({ notchWidth: 2 }).layout.notch).toBeNull();
    expect(layoutOf({ pocketsPerSide: 0 }).layout.notch).toBeNull();
  });
});

describe('ID window', () => {
  const styles = [ID_WINDOW.full, ID_WINDOW.photoName, ID_WINDOW.photo, ID_WINDOW.mask, ID_WINDOW.cowl];

  it('is off by default', () => {
    expect(layoutOf().layout.id).toBeNull();
  });

  it('needs a card slot to sit in', () => {
    const { layout, issues } = layoutOf({ idWindow: ID_WINDOW.full, pocketsPerSide: 0 });
    expect(layout.id).toBeNull();
    expect(issues.some((i) => i.level === 'warning' && i.keys.includes('idWindow'))).toBe(true);
  });

  it('covers more of the ID than a slot covers of a card', () => {
    const { layout } = layoutOf({ idWindow: ID_WINDOW.photo, idExposure: 3 });
    const front = layout.pockets.at(-1)!;
    expect(front.floorZ + CARD.height - layout.id!.topZ).toBeCloseTo(3, 9);
    expect(layout.id!.topZ).toBeGreaterThan(front.topZ);
  });

  it('rejects an ID slot taller than the liner', () => {
    const { issues } = layoutOf({ idWindow: ID_WINDOW.photo, idExposure: 1, height: 68, linerDrop: 16, pocketsPerSide: 1, cardExposure: 20 });
    expect(issues.some((i) => i.level === 'error' && i.keys.includes('idExposure'))).toBe(true);
  });

  it('mirrors the card between the two sides, so the photo is always on the left as you read it', () => {
    const right = layoutOf({ idWindow: ID_WINDOW.photo, idSide: 1 }).layout;
    const left = layoutOf({ idWindow: ID_WINDOW.photo, idSide: 0 }).layout;
    expect(right.id!.side).toBe('upper');
    expect(left.id!.side).toBe('lower');
    const [from, to] = right.cardSpan;
    const mid = (from + to) / 2;
    // On the right-hand half the card's left edge is toward the fold.
    expect(right.id!.toHalf(0, 0)[0]).toBeCloseTo(mid - CARD.length / 2, 9);
    expect(left.id!.toHalf(0, 0)[0]).toBeCloseTo(mid + CARD.length / 2, 9);
    expect(right.id!.toHalf(10, 5)[1]).toBeCloseTo(right.pockets.at(-1)!.floorZ + 5, 9);
  });

  it.each(styles)('style %i never cuts closer to the edge of the card than the minimum lap', (idWindow) => {
    for (const idBridge of [4, 12, 60]) {
      const { layout } = layoutOf({ idWindow, idBridge, idFrame: 2.5 });
      const id = layout.id!;
      expect(id.cardCuts.length).toBeGreaterThan(0);
      for (const [x, z] of id.cardCuts.flat()) {
        expect(x).toBeGreaterThanOrEqual(ID_MIN_LAP - 1e-9);
        expect(x).toBeLessThanOrEqual(CARD.length - ID_MIN_LAP + 1e-9);
        expect(z).toBeGreaterThanOrEqual(ID_MIN_LAP - 1e-9);
      }
    }
  });

  it('splits the name window into panes no wider than the bridge allows', () => {
    const count = (idBridge: number) => layoutOf({ idWindow: ID_WINDOW.photoName, idBridge }).layout.id!.cardCuts.length - 1;
    expect(count(40)).toBe(1);
    expect(count(12)).toBe(2);
    expect(count(4)).toBeGreaterThan(2);
  });

  it('moves the mask with the eyes', () => {
    const at = (overrides: Partial<BifoldParams>) => layoutOf({ idWindow: ID_WINDOW.mask, ...overrides }).layout.id!.face.eyes;
    const base = at({});
    expect(base[1][0] - base[0][0]).toBeCloseTo(DEFAULT_PARAMS.idEyeSpacing, 9);
    expect(base[0][1]).toBeCloseTo(DEFAULT_PARAMS.idEyeHeight, 9);
    expect(at({ idEyeShift: 2.5 })[0][0] - base[0][0]).toBeCloseTo(2, 9);
    expect(at({ idEyeHeight: 31.2 })[0][1] - base[0][1]).toBeCloseTo(2, 9);
  });

  it('falls back to a plain photo window, with a warning, when the photo is too small for a mask', () => {
    const { layout, issues } = layoutOf({ idWindow: ID_WINDOW.mask, idPhotoWidth: 10, idPhotoHeight: 16 });
    expect(issues.some((i) => i.level === 'warning' && /mask/.test(i.message))).toBe(true);
    expect(layout.id!.cardCuts.length).toBe(1);
  });
});
