// A fixed set of objects that are reused, so a busy game creates no garbage
// for the browser to clean up in the middle of a swing.

export interface Poolable {
  active: boolean;
}

export class Pool<T extends Poolable> {
  readonly items: T[];
  private next = 0;

  constructor(size: number, make: () => T) {
    this.items = Array.from({ length: size }, make);
  }

  /** Returns a free object, marked active. If none is free, the oldest slot is taken over. */
  acquire(): T {
    const n = this.items.length;
    for (let i = 0; i < n; i++) {
      const item = this.items[(this.next + i) % n];
      if (!item.active) {
        this.next = (this.next + i + 1) % n;
        item.active = true;
        return item;
      }
    }
    const item = this.items[this.next];
    this.next = (this.next + 1) % n;
    item.active = true;
    return item;
  }

  get activeCount(): number {
    let count = 0;
    for (const item of this.items) if (item.active) count++;
    return count;
  }

  clear(): void {
    for (const item of this.items) item.active = false;
  }
}
