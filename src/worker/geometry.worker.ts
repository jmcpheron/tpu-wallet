/// <reference lib="webworker" />
/**
 * Runs the CAD kernel off the main thread, so dragging a slider never stalls
 * the page. One request in, one mesh out.
 */
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { buildBifold, computeLayout, meshOf, statsOf, type SolidStats, type TriMesh } from '../core/index.ts';
import type { BuildRequest, WorkerResponse } from './protocol.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (message: WorkerResponse, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

const kernelReady = Module({ locateFile: () => wasmUrl }).then((kernel) => {
  kernel.setup();
  post({ type: 'ready' });
  return kernel;
});

scope.onmessage = async (event: MessageEvent<BuildRequest>) => {
  const { id, params, displayAngle } = event.data;
  try {
    const kernel = await kernelReady;
    const started = performance.now();
    const { layout, issues } = computeLayout(params);
    const error = issues.find((issue) => issue.level === 'error');
    if (error) throw new Error(error.message);

    const solid = buildBifold(kernel, layout);
    let printMesh: TriMesh;
    let stats: SolidStats;
    try {
      printMesh = meshOf(solid);
      stats = statsOf(solid);
    } finally {
      solid.delete();
    }

    let display = printMesh;
    let print: TriMesh | null = null;
    if (displayAngle !== undefined) {
      // The brace belongs to the print, not to the wallet: leave it out of the opened view.
      const opened = buildBifold(kernel, { ...layout, halfAngle: (displayAngle * Math.PI) / 360, brace: null });
      try {
        display = meshOf(opened);
        print = printMesh;
      } finally {
        opened.delete();
      }
    }

    const buffers = [display, print].flatMap((m) => (m ? [m.positions.buffer, m.indices.buffer] : []));
    post({ type: 'built', id, display, print, stats, ms: performance.now() - started }, buffers);
  } catch (err) {
    post({ type: 'failed', id, message: err instanceof Error ? err.message : String(err) });
  }
};
