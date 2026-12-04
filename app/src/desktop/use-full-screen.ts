import { useEffect, useState } from "react"
import { turnery } from "./bridge"

/** Whether the window is in full screen (where macOS takes the traffic lights away). */
export function useFullScreen() {
  const [on, setOn] = useState(false)
  useEffect(() => turnery.onFullScreen?.(setOn), [])
  return on
}

/** The page's zoom (⌘+ / ⌘−): CSS pixels are this many window points. A change resizes the page, so it's read again then. */
function useZoom() {
  const read = () => turnery.zoomFactor?.() ?? 1
  const [zoom, setZoom] = useState(read)
  useEffect(() => {
    const again = () => setZoom(read())
    window.addEventListener("resize", again)
    return () => window.removeEventListener("resize", again)
  }, [])
  return zoom
}

/** Where the traffic lights end, in window points (they sit at x 16, three 12 pt buttons 8 pt apart), and the gap after them. */
const LIGHTS_END = 68
const GAP = 8

/**
 * The left padding of the window's top row, in CSS pixels: past the traffic lights on a Mac (out of full
 * screen, where they're gone), else a small margin. The left panel's head and the top bar (when the panel
 * is closed) both start there, so the button that shows and hides the panel stays in one place. The lights
 * don't scale with the page's zoom, so the padding is worked out from it.
 */
export function useTopInset() {
  const full = useFullScreen()
  const zoom = useZoom()
  const lights = turnery.platform === "darwin" && !full
  return lights ? Math.ceil((LIGHTS_END + GAP) / zoom) : GAP
}
