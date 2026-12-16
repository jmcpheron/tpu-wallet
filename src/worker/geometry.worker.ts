/// <reference lib="webworker" />
/**
 * Runs the CAD kernel off the main thread, so dragging a slider never stalls
 * the page. One request in, one mesh out.
 */
import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { buildBifold, buildPot, computeLayout, computePotLayout, foldPot, meshOf, statsOf, type SolidStats, type TriMesh } from '../core/index.ts';
import type { BifoldJob, BuildRequest, PotJob, WorkerResponse } from './protocol.ts';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (message: WorkerResponse, transfer: Transferable[] = []) => scope.postMessage(message, transfer);

const kernelReady = Module({ locateFile: () => wasmUrl }).then((kernel) => {
  kernel.setup();
  post({ type: 'ready' });
  return kernel;
});

/** The solid to print, and the solid to draw when that is something else. */
interface Built {
  print: Manifold;
  display: Manifold | null;
}

function firstError(issues: { level: string; message: string }[]): void {
  const error = issues.find((issue) => issue.level === 'error');
  if (error) throw new Error(error.message);
}

function bifold(kernel: ManifoldToplevel, job: BifoldJob): Built {
  const { layout, issues } = computeLayout(job.params);
  firstError(issues);
  const print = buildBifold(kernel, layout);
  if (job.displayAngle === undefined) return { print, display: null };
  // The brace belongs to the print, not to the wallet: leave it out of the opened view.
  return { print, display: buildBifold(kernel, { ...layout, halfAngle: (job.displayAngle * Math.PI) / 360, brace: null }) };
}

function pot(kernel: ManifoldToplevel, job: PotJob): Built {
  const { layout, issues } = computePotLayout(job.params);
  firstError(issues);
  const print = buildPot(kernel, layout);
  const press = job.press ?? 0;
  if (press <= 0 && !job.section) return { print, display: null };
  // A pot that folds flat is shown folding; any other, being squashed.
  const whole =
    press <= 0 ? print : layout.fold.nests ? foldPot(kernel, layout, press) : buildPot(kernel, computePotLayout(job.params, press).layout);
  if (!job.section) return { print, display: whole };
  const half = whole.trimByPlane([0, 1, 0], 0);
  if (whole !== print) whole.delete();
  return { print, display: half };
}

scope.onmessage = async (event: MessageEvent<BuildRequest>) => {
  const job = event.data;
  try {
    const kernel = await kernelReady;
    const started = performance.now();
    const built = job.model === 'pot' ? pot(kernel, job) : bifold(kernel, job);

    let printMesh: TriMesh;
    let stats: SolidStats;
    let display: TriMesh;
    try {
      printMesh = meshOf(built.print);
      stats = statsOf(built.print);
      display = built.display ? meshOf(built.display) : printMesh;
    } finally {
      built.print.delete();
      built.display?.delete();
    }
    const print = built.display ? printMesh : null;

    const buffers = [display, print].flatMap((m) => (m ? [m.positions.buffer, m.indices.buffer] : []));
    post({ type: 'built', id: job.id, display, print, stats, ms: performance.now() - started }, buffers);
  } catch (err) {
    post({ type: 'failed', id: job.id, message: err instanceof Error ? err.message : String(err) });
  }
};
