import type { BifoldParams, PotParams, SolidStats, TriMesh } from '../core/index.ts';

export interface BifoldJob {
  model: 'bifold';
  params: BifoldParams;
  /**
   * Show the wallet opened to this angle (degrees) instead of as printed. Only
   * the preview mesh changes; the printable mesh and the stats always describe
   * the print pose.
   */
  displayAngle?: number;
}

export interface PotJob {
  model: 'pot';
  params: PotParams;
  /**
   * Show the pot pressed down by this share of its travel, 0 to 1, instead of
   * as printed. As with the wallet, only the preview mesh changes.
   */
  press?: number;
  /** Show only the half behind the plane through the axis, so the wall is seen in profile. */
  section?: boolean;
}

export type BuildJob = BifoldJob | PotJob;
export type BuildRequest = { type: 'build'; id: number } & BuildJob;

export type WorkerResponse =
  | { type: 'ready' }
  | {
      type: 'built';
      id: number;
      /** What to draw. */
      display: TriMesh;
      /** What to export. Null when it is the same mesh as `display`. */
      print: TriMesh | null;
      stats: SolidStats;
      ms: number;
    }
  | { type: 'failed'; id: number; message: string };
