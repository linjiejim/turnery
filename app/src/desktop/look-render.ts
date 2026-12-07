// The agent's `look` (and `export` to png): the pictures a request asks for, drawn from the mesh the
// engine sent. The window draws them (app.tsx), and so does the page a browser draws them in when there
// is no window (look-page.ts): the same pictures either way.
import { figurePicture } from "@/studio/figure"
import { renderShots, renderViews } from "@/studio/look"
import type { LookRequest } from "./core/protocol"

export function renderLook(req: LookRequest): string[] {
  if (req.figure) return [figurePicture(req.display, req.figure) ?? ""]
  if (req.shots) return renderShots(req.display, req.shots, { highlight: req.highlight, pins: req.pins, section: req.section, hide: req.hide, size: req.size, plain: req.plain, explode: req.explode })
  return renderViews(req.display, req.views, req.highlight, { pins: req.pins })
}
