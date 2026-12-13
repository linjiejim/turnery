import { useEffect, useState, type RefObject } from "react"

/** A list of this many rows or fewer is drawn whole. */
export const WINDOW_FROM = 300
const OVERSCAN = 10

/** Which rows of a list of equal-height rows to draw: those in view and a few round them. */
export function windowOf(count: number, rowHeight: number, scrollTop: number, viewHeight: number) {
  if (count <= WINDOW_FROM) return { start: 0, end: count, before: 0, after: 0, on: false }
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN)
  const end = Math.min(count, Math.ceil((scrollTop + viewHeight) / rowHeight) + OVERSCAN)
  return { start, end, before: start * rowHeight, after: (count - end) * rowHeight, on: true }
}

/**
 * The rows of a long list to draw (fixed row height, a scrolling parent): the rest are spacers, so
 * thousands of rows cost what a screenful does. `list` is the element holding the rows inside `scroller`.
 */
export function useWindowed(scroller: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>, count: number, rowHeight: number) {
  const [view, setView] = useState({ top: 0, height: 600 })
  const on = count > WINDOW_FROM
  useEffect(() => {
    const el = scroller.current
    if (!el || !on) return
    let frame = 0
    const measure = () => {
      frame = 0
      const offset = list.current ? list.current.offsetTop : 0
      setView((v) => {
        const top = Math.max(0, el.scrollTop - offset)
        return v.top === top && v.height === el.clientHeight ? v : { top, height: el.clientHeight }
      })
    }
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    el.addEventListener("scroll", soon, { passive: true })
    const ro = new ResizeObserver(soon)
    ro.observe(el)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener("scroll", soon)
      ro.disconnect()
    }
  }, [scroller, list, on])
  return windowOf(count, rowHeight, view.top, view.height)
}
