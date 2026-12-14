import { sameParams, type Schema } from '../core/index.ts';

type Numbers<P> = { [K in keyof P]: number };
type Listener<P> = (params: P) => void;

/**
 * The current design of one model. Mirrors itself into the URL fragment, so
 * the address bar is always a link to exactly what is on screen.
 */
export class DesignStore<P extends Numbers<P>> {
  private params: P;
  private readonly listeners = new Set<Listener<P>>();
  private urlTimer: number | undefined;

  constructor(private readonly schema: Schema<P>) {
    this.params = this.readHash();
    window.addEventListener('hashchange', () => this.replace(this.readHash(), false));
  }

  get(): P {
    return this.params;
  }

  subscribe(listener: Listener<P>): void {
    this.listeners.add(listener);
  }

  set(key: keyof P & string, value: number): void {
    this.replace({ ...this.params, [key]: value });
  }

  replace(params: P, writeUrl = true): void {
    const next = this.schema.normalize(params);
    if (sameParams(next, this.params)) return;
    this.params = next;
    if (writeUrl) this.scheduleUrlWrite();
    for (const listener of this.listeners) listener(next);
  }

  /** A link that reopens this design. */
  shareUrl(): string {
    const url = new URL(window.location.href);
    url.hash = this.toHash();
    return url.toString();
  }

  private scheduleUrlWrite(): void {
    window.clearTimeout(this.urlTimer);
    this.urlTimer = window.setTimeout(() => {
      const hash = this.toHash();
      const url = new URL(window.location.href);
      url.hash = hash;
      history.replaceState(null, '', hash ? url : url.pathname + url.search);
    }, 250);
  }

  private toHash(): string {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(this.schema.diff(this.params))) search.set(key, String(value));
    return search.toString();
  }

  private readHash(): P {
    const search = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    return this.schema.normalize(Object.fromEntries(search));
  }
}
