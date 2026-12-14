import { getAppearance, resolveAppearance, type Appearance } from "@/lib/appearance"
import { getLocalePreference, t } from "@/lib/i18n"

export const ACCENTS = [
  { id: "blue", name: t("工程蓝", "Blue") },
  { id: "teal", name: t("青绿", "Teal") },
  { id: "violet", name: t("紫色", "Violet") },
  { id: "rose", name: t("玫红", "Rose") },
  { id: "orange", name: t("橙色", "Orange") },
] as const
const ACCENT_KEY = "turnery:accent"

export function preferences() {
  let appearance: Appearance = "system"
  let accent: (typeof ACCENTS)[number]["id"] = "blue"
  try {
    appearance = getAppearance()
    const saved = localStorage.getItem(ACCENT_KEY)
    accent = ACCENTS.find((a) => a.id === saved)?.id ?? "blue"
  } catch {
    // With storage unavailable the window still follows the system.
  }
  return { appearance, accent, language: getLocalePreference() }
}

/** Apply before the first paint, then keep all project windows in sync. */
export function applyDesktopTheme({ appearance, accent } = preferences()) {
  document.documentElement.classList.toggle("dark", resolveAppearance(appearance) === "dark")
  document.documentElement.dataset.accent = accent
}

export function setAccent(id: (typeof ACCENTS)[number]["id"]) {
  localStorage.setItem(ACCENT_KEY, id)
  applyDesktopTheme()
}
