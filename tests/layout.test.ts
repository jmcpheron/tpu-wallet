import { describe, expect, it } from 'vitest';
import { BILL, CARD, DEFAULT_PARAMS, computeLayout, summarize, type BifoldParams } from '../src/core/index.ts';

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
