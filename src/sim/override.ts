/**
 * "The user just took the wheel." Stores and tools call notifyManual() on any hand-made change;
 * live mode listens and steps aside. Kept separate to avoid import cycles.
 */
const listeners = new Set<(what: string) => void>()

export function notifyManual(what: string) {
  listeners.forEach((f) => f(what))
}

export function onManual(f: (what: string) => void) {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
