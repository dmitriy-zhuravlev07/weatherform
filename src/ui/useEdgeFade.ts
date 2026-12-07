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
