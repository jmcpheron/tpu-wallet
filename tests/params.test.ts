import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, PARAM_DEFS, PARAM_GROUPS, PRESETS, computeLayout, diffFromDefaults, normalizeParams } from '../src/core/index.ts';

describe('parameter schema', () => {
  it('has in-range defaults that sit on the step grid', () => {
    for (const def of PARAM_DEFS) {
      expect(def.default, def.key).toBeGreaterThanOrEqual(def.min);
      expect(def.default, def.key).toBeLessThanOrEqual(def.max);
      const steps = (def.default - def.min) / def.step;
      expect(Math.abs(steps - Math.round(steps)), def.key).toBeLessThan(1e-6);
    }
  });

  it('files every parameter under a known group', () => {
    for (const def of PARAM_DEFS) expect(PARAM_GROUPS).toContain(def.group);
  });
});

describe('normalizeParams', () => {
  it('returns defaults for empty or junk input', () => {
    expect(normalizeParams()).toEqual(DEFAULT_PARAMS);
    expect(normalizeParams({ width: 'wide', nonsense: 4, height: Number.NaN })).toEqual(DEFAULT_PARAMS);
  });

  it('accepts numeric strings, clamps to range and rounds integers', () => {
    const p = normalizeParams({ width: '110', height: 500, slotsLeft: 1.6, cardGap: -3 });
    expect(p.width).toBe(110);
    expect(p.height).toBe(100);
    expect(p.slotsLeft).toBe(2);
    expect(p.cardGap).toBe(0.8);
  });

  it('round-trips through diffFromDefaults', () => {
    const p = normalizeParams({ width: 112, slotsLeft: 3, printAngle: 0 });
    expect(diffFromDefaults(p)).toEqual({ width: 112, slotsLeft: 3, printAngle: 0 });
    expect(normalizeParams(diffFromDefaults(p))).toEqual(p);
    expect(diffFromDefaults(DEFAULT_PARAMS)).toEqual({});
  });

  it('reads the one slot count of older links as the count on both sides', () => {
    const old = normalizeParams({ pocketsPerSide: '1', width: '110' });
    expect(old.slotsLeft).toBe(1);
    expect(old.slotsRight).toBe(1);
    expect(old.width).toBe(110);
    expect('pocketsPerSide' in old).toBe(false);
    // The new counts win where both are given.
    expect(normalizeParams({ pocketsPerSide: 1, slotsRight: 3 }).slotsRight).toBe(3);
  });
});

describe('presets', () => {
  it('are all valid and free of warnings', () => {
    for (const preset of PRESETS) {
      expect(normalizeParams(preset.params), preset.id).toEqual(preset.params);
      expect(computeLayout(preset.params).issues, preset.id).toEqual([]);
    }
  });

  it('have unique ids', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
  });
});
