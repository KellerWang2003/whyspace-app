import { useCallback, useRef } from 'react'

// A row that scrolls sideways fades out at an edge while there's more beyond it (Keller, Nov 23): the element gets
// `data-fade-start` / `data-fade-end`, and the `scroll-fade` class in globals.css turns them into a soft mask.
// Returns a ref callback for the scrolling element. `wheel: false` leaves the up and down wheel alone, for a row inside
// a column that scrolls up and down itself.
export function useScrollFade<T extends HTMLElement>({ wheel: turnWheel = true } = {}) {
  const cleanup = useRef<() => void>(undefined)
  return useCallback(
    (el: T | null) => {
      cleanup.current?.()
      cleanup.current = undefined
      if (!el) return
      const update = () => {
        const max = el.scrollWidth - el.clientWidth
        el.toggleAttribute('data-fade-start', el.scrollLeft > 1)
        el.toggleAttribute('data-fade-end', el.scrollLeft < max - 1)
      }
      // A wheel that only scrolls up and down moves the row sideways, so a mouse can reach the hidden tabs.
      const wheel = (e: WheelEvent) => {
        if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
        el.scrollLeft += e.deltaY
        e.preventDefault()
      }
      update()
      el.addEventListener('scroll', update, { passive: true })
      if (turnWheel) el.addEventListener('wheel', wheel, { passive: false })
      const ro = new ResizeObserver(update)
      ro.observe(el)
      for (const child of Array.from(el.children)) ro.observe(child)
      cleanup.current = () => {
        el.removeEventListener('scroll', update)
        el.removeEventListener('wheel', wheel)
        ro.disconnect()
      }
    },
    [turnWheel]
  )
}
