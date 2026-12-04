import { useEffect, useState } from "react"
import { turnery } from "./bridge"

/** Whether the window is in full screen (where macOS takes the traffic lights away). */
export function useFullScreen() {
  const [on, setOn] = useState(false)
  useEffect(() => turnery.onFullScreen?.(setOn), [])
  return on
}

/**
 * The traffic lights are at the window's top left: on a Mac, out of full screen. The row under them
 * starts its first button at `LIGHTS_INSET` then, at `EDGE_INSET` otherwise; the left panel's head and
 * the top bar (when the panel is closed) both do, so the button that shows and hides the panel stays
 * in one place.
 */
export function useTrafficLights() {
  const full = useFullScreen()
  return turnery.platform === "darwin" && !full
}

/** Tailwind classes, kept whole so the build finds them: 76 px clears the lights (they end at 68). */
export const LIGHTS_INSET = "pl-19"
export const EDGE_INSET = "pl-2"
