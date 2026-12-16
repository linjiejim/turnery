// Shared spaces (#175), what the window shares outside the dialogs in spaces.tsx: opening the spaces dialog
// from anywhere, and the account and spaces on this machine.
import * as React from "react"
import { turnery } from "../bridge"
import type { SpacesState } from "../core/protocol"

/** The window event that opens the spaces dialog (SpacesHost listens). */
export const OPEN_SPACES = "turnery:open-spaces"
/** Bring the chat to the front (something was just handed to the agent there). */
export const SHOW_CHAT = "turnery:show-chat"
export type SpacesMode = "manage" | "upload"

/** Open the spaces dialog from anywhere: the settings, the File menu, the start page. */
export function openSpaces(mode: SpacesMode = "manage") {
  window.dispatchEvent(new CustomEvent(OPEN_SPACES, { detail: mode }))
}

/** The account and the spaces on this machine, kept current (null: not in the desktop app, or not read yet). */
export function useSpaces(): SpacesState | null {
  const [state, setState] = React.useState<SpacesState | null>(null)
  React.useEffect(() => {
    const b = turnery.spaces
    if (!b) return
    let alive = true
    void b
      .state()
      .then((s) => alive && setState(s))
      .catch(() => {})
    const off = b.onChanged((s) => alive && setState(s))
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}
