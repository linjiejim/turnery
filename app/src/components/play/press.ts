/**
 * Whether a press in a playing view is about the model (a handle in the scene, a control laid over it), which pauses
 * on this step. Turning the view (the canvas, the view cube) and the player's own controls (`data-transport`) don't:
 * playing goes on, and the camera is the learner's until they hand it back (`CameraHeld` in ./hints).
 */
export function pressPauses(target: EventTarget | null) {
  const el = target instanceof Element ? target : null
  if (!el || el.tagName === "CANVAS") return false
  return !el.closest("[data-transport],[data-camera]")
}
