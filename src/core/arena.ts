/**
 * Tracks kernel objects so the WASM memory behind them can be released.
 * A builder puts everything it makes through `track` and releases the lot at
 * the end, keeping only the solid it returns.
 */
export class Arena {
  private readonly items: { delete(): void }[] = [];

  track<T extends { delete(): void }>(item: T): T {
    this.items.push(item);
    return item;
  }

  release(keep?: { delete(): void }): void {
    for (const item of this.items) {
      if (item !== keep) item.delete();
    }
    this.items.length = 0;
  }
}
