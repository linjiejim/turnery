// The page that draws `look`'s pictures when there is no Turnery window (a server, CI, a Mac nobody is
// logged in to): Chrome or Chromium opens it without a window, driven by desktop/src/engine/offscreen.ts,
// and calls window.turneryLook. It draws with the window's own code (look-render.ts), so the pictures
// are the same.
import "../index.css"
import { withAgentLang, type AgentLang } from "@/lib/agent-lang"
import { decodeLook } from "./core/look-wire"
import { renderLook } from "./look-render"

declare global {
  interface Window {
    /** A look request (look-wire.ts) → its pictures as PNG data URLs, labelled in `lang`. */
    turneryLook?: (request: string, lang: AgentLang) => Promise<string[]>
  }
}

// The labels' font (LABEL_FONT in studio/look.ts): the kernel's text fonts, which offscreen.ts serves
// from dist/fonts. Latin is defined last, so it is tried first; Chinese covers the rest.
const faces = ["/fonts/text-sc.ttf", "/fonts/text-latin.ttf"].map((url) => new FontFace("Turnery Label", `url(${url})`))
const fontsReady = Promise.all(
  faces.map((face) => {
    document.fonts.add(face)
    return face.load()
  }),
).catch(() => {
  // Without them the labels use whatever sans-serif the machine has.
})

window.turneryLook = async (request, lang) => {
  await fontsReady
  const req = decodeLook(request)
  return withAgentLang(lang, () => renderLook(req))
}
