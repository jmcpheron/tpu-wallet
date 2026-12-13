import type { SolidStats, TriMesh } from '../core/index.ts';
import type { BuildJob, BuildRequest, WorkerResponse } from '../worker/protocol.ts';

export interface BuildResult<J extends BuildJob> {
  job: J;
  /** Mesh to draw. */
  display: TriMesh;
  /** Mesh to export: always the print pose. */
  print: TriMesh;
  stats: SolidStats;
  ms: number;
}

interface Handlers<J extends BuildJob> {
  onReady(): void;
  onBuilt(result: BuildResult<J>): void;
  onFailed(message: string): void;
  onBusy(busy: boolean): void;
}

/**
 * Talks to the geometry worker. Only one build runs at a time; if the design
 * changes while one is running, the newest job waits and anything in between
 * is dropped, so a fast drag never queues up stale work.
 */
export class GeometryClient<J extends BuildJob> {
  private readonly worker: Worker;
  private nextId = 1;
  private running: { id: number; job: J } | null = null;
  private waiting: J | null = null;

  constructor(private readonly handlers: Handlers<J>) {
    this.worker = new Worker(new URL('../worker/geometry.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.receive(event.data);
    this.worker.onerror = (event) => {
      this.running = null;
      this.waiting = null;
      handlers.onBusy(false);
      handlers.onFailed(event.message || 'The geometry worker stopped unexpectedly.');
    };
  }

  request(job: J): void {
    if (this.running) {
      this.waiting = job;
      return;
    }
    this.start(job);
  }

  /** Forget any queued job, e.g. because the design became invalid. */
  cancelWaiting(): void {
    this.waiting = null;
  }

  private start(job: J): void {
    const id = this.nextId++;
    this.running = { id, job };
    this.handlers.onBusy(true);
    const message: BuildRequest = { type: 'build', id, ...job };
    this.worker.postMessage(message);
  }

  private receive(message: WorkerResponse): void {
    if (message.type === 'ready') {
      this.handlers.onReady();
      return;
    }
    const finished = this.running;
    if (!finished || finished.id !== message.id) return;
    this.running = null;

    const next = this.waiting;
    this.waiting = null;
    if (next) this.start(next);
    else this.handlers.onBusy(false);

    if (message.type === 'built') {
      // Still worth showing even if a newer job is already running: it keeps
      // the preview moving during a long drag.
      this.handlers.onBuilt({
        job: finished.job,
        display: message.display,
        print: message.print ?? message.display,
        stats: message.stats,
        ms: message.ms,
      });
    } else if (!next) {
      this.handlers.onFailed(message.message);
    }
  }
}
