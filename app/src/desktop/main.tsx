// The kit's own copy in the window's language, before any of it renders.
import "@/lib/kit-strings"
import "@fontsource-variable/ibm-plex-sans"
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource/ibm-plex-mono/500.css"
import "@fontsource/ibm-plex-mono/600.css"
import "../styles/fonts/turnery-sans-sc.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { LucideProvider } from "lucide-react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/toast"
import { DesktopApp } from "./app"
import { WhatsNew } from "./ui/whats-new"
import { applyLocale, locale, refreshDesktopLocale } from "@/lib/i18n"
import { applyDesktopTheme } from "./preferences"
import { trackFocusModality } from "@/lib/focus-modality"
import "../index.css"

applyLocale()
// The app's menus and dialogs follow the window's language.
void window.turnery?.setLanguage?.(locale)

window.addEventListener("languagechange", refreshDesktopLocale)
trackFocusModality()
applyDesktopTheme()
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyDesktopTheme())

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LucideProvider strokeWidth={1.75}>
      <TooltipProvider>
        <DesktopApp />
        {/* Below the 48px title bar (its buttons sit top right); sonner resets any side left out to 24px. */}
        <Toaster offset={{ top: 56, right: 16 }} />
        <WhatsNew />
      </TooltipProvider>
    </LucideProvider>
  </StrictMode>,
)
