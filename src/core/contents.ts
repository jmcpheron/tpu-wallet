/**
 * Where cards and cash sit inside the printed wallet.
 *
 * Used to draw them in the preview, and by the tests to prove that a real card
 * and a real bill fit the compartments of any wallet the generator produces.
 */

import { BILL, CARD, placer, type BifoldLayout } from './layout.ts';

/** An upright box in the print pose: centred, then turned about the vertical axis. */
export interface BoxPlacement {
  center: [number, number, number];
  /** Length along the half, thickness through it, height. */
  size: [number, number, number];
  /** Rotation about z, radians. */
  angle: number;
}

/** One card in every slot, resting on the slot floor and centred in the gap. */
export function cardPlacements(layout: BifoldLayout): BoxPlacement[] {
  const place = placer(layout);
  const u = (layout.cardSpan[0] + layout.cardSpan[1]) / 2;
  const out: BoxPlacement[] = [];
  for (const pocket of layout.pockets) {
    const [x, y] = place(u, (pocket.gap[0] + pocket.gap[1]) / 2);
    const z = pocket.floorZ + CARD.height / 2;
    const size: BoxPlacement['size'] = [CARD.length, CARD.thickness, CARD.height];
    out.push({ center: [x, y, z], size, angle: layout.halfAngle });
    out.push({ center: [x, -y, z], size, angle: -layout.halfAngle });
  }
  return out;
}

/**
 * The centreline of a bill folded into the bill compartment, as a path on the
 * bed from the open edge of the upper half, round the fold, to the open edge of
 * the lower half. The bill stands from `z0` to `z1`.
 */
export function billPath(layout: BifoldLayout): { points: [number, number][]; z0: number; z1: number } {
  const place = placer(layout);
  const radius = (layout.liner[1] + layout.outer[0]) / 2;
  const sweep = Math.PI - 2 * layout.halfAngle;
  const straight = Math.max(0, (BILL.length - radius * sweep) / 2);

  const upper: [number, number][] = [place(straight, radius), place(0, radius)];
  const steps = Math.max(2, Math.ceil(sweep / 2 / 0.1));
  const start = Math.PI / 2 + layout.halfAngle;
  for (let i = 1; i < steps; i++) {
    const a = start + ((Math.PI - start) * i) / steps;
    upper.push([radius * Math.cos(a), radius * Math.sin(a)]);
  }
  const lower = upper.map(([x, y]): [number, number] => [x, -y]).reverse();
  return {
    points: [...upper, [-radius, 0], ...lower],
    z0: layout.floor,
    z1: layout.floor + BILL.height,
  };
}
