/**
 * Recursively unwrap reactive proxies before structured cloning persisted data.
 * Vue's toRaw() only unwraps the object passed to it, not proxies nested inside
 * arrays or objects. The unwrap callback keeps this helper independent of Vue.
 */
export function clonePlainData<T>(
  value: T,
  unwrap: (value: object) => object = (item) => item,
): T {
  const seen = new WeakMap<object, unknown>()

  const visit = (input: unknown): unknown => {
    if (input === null || typeof input !== 'object') return input

    const raw = unwrap(input as object)
    const existing = seen.get(raw)
    if (existing !== undefined || seen.has(raw)) return existing

    if (raw instanceof Date) {
      const copy = new Date(raw.getTime())
      seen.set(raw, copy)
      return copy
    }

    if (raw instanceof Map) {
      const copy = new Map<unknown, unknown>()
      seen.set(raw, copy)
      if (raw !== input) seen.set(input as object, copy)
      for (const [key, item] of raw) copy.set(visit(key), visit(item))
      return copy
    }

    if (raw instanceof Set) {
      const copy = new Set<unknown>()
      seen.set(raw, copy)
      if (raw !== input) seen.set(input as object, copy)
      for (const item of raw) copy.add(visit(item))
      return copy
    }

    if (Array.isArray(raw)) {
      const copy: unknown[] = []
      seen.set(raw, copy)
      if (raw !== input) seen.set(input as object, copy)
      for (const item of raw) copy.push(visit(item))
      return copy
    }

    const prototype = Object.getPrototypeOf(raw)
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('Nelze bezpečně kopírovat nepodporovaný typ objektu: ' + (raw.constructor?.name ?? 'unknown'))
    }

    const copy = Object.create(prototype === null ? null : Object.prototype) as Record<string, unknown>
    seen.set(raw, copy)
    if (raw !== input) seen.set(input as object, copy)
    for (const key of Object.keys(raw)) {
      Object.defineProperty(copy, key, {
        value: visit((raw as Record<string, unknown>)[key]),
        enumerable: true,
        configurable: true,
        writable: true,
      })
    }
    return copy
  }

  return structuredClone(visit(value)) as T
}
