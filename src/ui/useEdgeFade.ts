import { type RefObject, useEffect } from 'react'

/**
 * Soft edge fades on a scroll container, only on the sides where more content is hidden.
 * Sets --fade-start / --fade-end (px) on the element; CSS turns them into a mask gradient.
 */
export function useEdgeFade(ref: RefObject<HTMLElement | null>, axis: 'x' | 'y', size = 24, deps: unknown[] = []) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const pos = axis === 'x' ? el.scrollLeft : el.scrollTop
      const max = axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight
      // Ramp the fade in over the first few pixels so it never pops.
      const start = Math.min(size, Math.max(0, pos))
      const end = Math.min(size, Math.max(0, max - pos))
      el.style.setProperty('--fade-start', `${start}px`)
      el.style.setProperty('--fade-end', `${end}px`)
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    for (const child of Array.from(el.children)) ro.observe(child)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [ref, axis, size, ...deps])
}

/**
 * One gentle sideways nudge per session, so it's obvious the row scrolls.
 * Skipped if nothing overflows, the user already touched the row, or reduced motion is on.
 */
export function useScrollNudge(ref: RefObject<HTMLElement | null>, key: string, enabled = true, delay = 900, distance = 56) {
  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    const storeKey = `wf-nudged-${key}`
    try {
      if (sessionStorage.getItem(storeKey)) return
    } catch {
      // Storage unavailable: nudge anyway.
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let touched = false
    const onTouch = () => (touched = true)
    el.addEventListener('pointerdown', onTouch, { passive: true })
    let back: number | undefined
    const go = window.setTimeout(() => {
      if (touched || el.scrollLeft > 0 || el.scrollWidth - el.clientWidth < 8 || !el.offsetParent) return
      try {
        sessionStorage.setItem(storeKey, '1')
      } catch {
        // Ignore.
      }
      el.scrollTo({ left: Math.min(distance, el.scrollWidth - el.clientWidth), behavior: 'smooth' })
      back = window.setTimeout(() => {
        if (!touched) el.scrollTo({ left: 0, behavior: 'smooth' })
      }, 650)
    }, delay)
    return () => {
      window.clearTimeout(go)
      window.clearTimeout(back)
      el.removeEventListener('pointerdown', onTouch)
    }
  }, [ref, key, enabled, delay, distance])
}
