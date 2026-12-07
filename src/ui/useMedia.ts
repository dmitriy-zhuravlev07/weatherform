import { useEffect, useState } from 'react'

/** Phone-sized layout (and touch-first controls). */
export const MOBILE_QUERY = '(max-width: 760px), (max-height: 520px) and (pointer: coarse)'

export function useMedia(query: string) {
  const get = () => typeof window !== 'undefined' && window.matchMedia(query).matches
  const [match, setMatch] = useState(get)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

export const useIsMobile = () => useMedia(MOBILE_QUERY)
