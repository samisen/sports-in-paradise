/** Small helpers for reading and writing `a.b.c` paths into content objects. */

type Bag = Record<string, unknown>;

export function getPath(root: object, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Bag)[k]), root);
}

/**
 * Writes a value at a path. Arrays are replaced *in place*, because other
 * modules hold references to them (the list of tours, a tour's photos).
 */
export function setPath(root: object, path: string, value: unknown): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  const parent = keys.reduce<Bag>((o, k) => o[k] as Bag, root as Bag);
  const current = parent[last];
  if (Array.isArray(current) && Array.isArray(value)) {
    current.splice(0, current.length, ...clone(value));
  } else {
    parent[last] = clone(value);
  }
}

export function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

export function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
