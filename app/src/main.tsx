// The kit's own copy in the page's language, before any of it renders.
import "@/lib/kit-strings"
import "@fontsource-variable/ibm-plex-sans"
import "@fontsource/ibm-plex-mono/400.css"
import "@fontsource/ibm-plex-mono/500.css"
import "@fontsource/ibm-plex-mono/600.css"
import "./styles/fonts/turnery-sans-sc.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { LucideProvider } from "lucide-react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Toaster } from "@/components/ui/toast"
import { NewVersionPrompt } from "@/components/new-version-prompt"
import { App } from "./App"
import { applyLocale } from "./lib/i18n"
import { trackFocusModality } from "./lib/focus-modality"
import "./index.css"

// A stored choice of English moves a Chinese address to its /en twin: nothing to render here then.
if (!applyLocale()) {
  trackFocusModality()
  // Optional sign-in (src/auth/): only in a build given an account center; otherwise none of it ships.
  // Started here so a return from the account center (#acct_code) is handled on whatever page it lands.
  if (import.meta.env.VITE_ACCOUNT_BASE) void import("@/auth/store").then((m) => m.initAuth())
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <LucideProvider strokeWidth={1.75}>
        <TooltipProvider>
          <App />
          {/* Below a 48 px bar's actions: the home page's, a lesson's or teardown's own, the workbench's (as the desktop's
              below its title bar). Other pages have the sidebar instead and lose nothing. */}
          <Toaster offset={{ top: 56, right: 16 }} />
          <NewVersionPrompt />
        </TooltipProvider>
      </LucideProvider>
    </StrictMode>,
  )
}
