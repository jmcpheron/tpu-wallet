import { diffFromDefaults, normalizeParams, type BifoldParams } from '../core/index.ts';

type Listener = (params: BifoldParams) => void;

/**
 * The current design. Mirrors itself into the URL fragment, so the address bar
 * is always a link to exactly what is on screen.
 */
export class DesignStore {
  private params: BifoldParams;
  private readonly listeners = new Set<Listener>();
  private urlTimer: number | undefined;

  constructor() {
    this.params = readHash();
    window.addEventListener('hashchange', () => this.replace(readHash(), false));
  }

  get(): BifoldParams {
    return this.params;
  }

  subscribe(listener: Listener): void {
    this.listeners.add(listener);
  }

  set<K extends keyof BifoldParams>(key: K, value: BifoldParams[K]): void {
    this.replace({ ...this.params, [key]: value });
  }

  replace(params: BifoldParams, writeUrl = true): void {
    const next = normalizeParams(params);
    if (sameParams(next, this.params)) return;
    this.params = next;
    if (writeUrl) this.scheduleUrlWrite();
    for (const listener of this.listeners) listener(next);
  }

  /** A link that reopens this design. */
  shareUrl(): string {
    const url = new URL(window.location.href);
    url.hash = toHash(this.params);
    return url.toString();
  }

  private scheduleUrlWrite(): void {
    window.clearTimeout(this.urlTimer);
    this.urlTimer = window.setTimeout(() => {
      const hash = toHash(this.params);
      const url = new URL(window.location.href);
      url.hash = hash;
      history.replaceState(null, '', hash ? url : url.pathname + url.search);
    }, 250);
  }
}

export function sameParams(a: BifoldParams, b: BifoldParams): boolean {
  return (Object.keys(a) as (keyof BifoldParams)[]).every((key) => Math.abs(a[key] - b[key]) < 1e-9);
}

function toHash(params: BifoldParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(diffFromDefaults(params))) search.set(key, String(value));
  return search.toString();
}

function readHash(): BifoldParams {
  const search = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return normalizeParams(Object.fromEntries(search));
}
