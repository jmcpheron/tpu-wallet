import type { BifoldParams, SolidStats, TriMesh } from '../core/index.ts';

export interface BuildRequest {
  type: 'build';
  id: number;
  params: BifoldParams;
  /**
   * Show the wallet opened to this angle (degrees) instead of as printed. Only
   * the preview mesh changes; the printable mesh and the stats always describe
   * the print pose.
   */
  displayAngle?: number;
}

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
