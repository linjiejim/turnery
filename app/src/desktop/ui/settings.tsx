import * as React from "react"
import { Check, Monitor, Moon, Settings, Sun } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Segmented } from "@/components/ui/segmented"
import { Tooltip } from "@/components/ui/tooltip"
import { notify } from "@/components/ui/toast"
import { setAppearance, type Appearance } from "@/lib/appearance"
import { LANGUAGE_LABEL, LOCALES, setLocale, t, type LocalePreference } from "@/lib/i18n"
import { ACCENTS, applyDesktopTheme, preferences, setAccent } from "../preferences"
import { turnery } from "../bridge"
import { openSpaces } from "./spaces-state"

export function SettingsButton() {
  const [prefs, update] = React.useState(preferences)
  React.useEffect(() => {
    const sync = () => {
      const next = preferences()
      applyDesktopTheme(next)
      update(next)
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])
  const title = t("设置", "Settings")
  const appearance = t("外观", "Appearance")
  const accent = t("主题色", "Accent color")
  const system = t("跟随系统", "System")
  const save = (change: () => void) => {
    try {
      change()
      update(preferences())
    } catch {
      notify.error(t("没能保存设置", "Couldn’t save the settings"))
    }
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton label={title} size="icon-sm" className="size-6 text-muted-foreground hover:text-foreground aria-expanded:bg-accent">
          <Settings />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" sideOffset={8} aria-label={title} className="w-80 space-y-4 p-4">
        <div className="space-y-1.5">
          <div className="text-small font-medium">{appearance}</div>
          <Segmented<Appearance>
            className="flex [&>button]:flex-1"
            aria-label={appearance}
            value={prefs.appearance}
            onValueChange={(next) => save(() => setAppearance(next))}
            options={[
              { value: "system", icon: <Monitor />, label: system },
              { value: "light", icon: <Sun />, label: t("浅色", "Light") },
              { value: "dark", icon: <Moon />, label: t("深色", "Dark") },
            ]}
          />
        </div>
        <div role="group" aria-label={accent} className="flex items-center justify-between gap-2">
          <span className="text-small font-medium">{accent}</span>
          <div className="flex gap-1">
            {ACCENTS.map(({ id, name }) => (
              <Tooltip key={id} content={name}>
                <button
                  type="button"
                  aria-label={name}
                  aria-pressed={prefs.accent === id}
                  className="grid size-8 place-items-center rounded-full hover:bg-accent"
                  onClick={() => save(() => setAccent(id))}
                >
                  <span className="grid size-5 place-items-center rounded-full text-primary-foreground" style={{ backgroundColor: `var(--accent-${id})` }}>
                    {prefs.accent === id && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                </button>
              </Tooltip>
            ))}
          </div>
        </div>
        <div className="space-y-1.5 border-t pt-3">
          <div className="text-small font-medium">{LANGUAGE_LABEL}</div>
          <Segmented<LocalePreference>
            aria-label={LANGUAGE_LABEL}
            className="flex [&>button]:flex-1"
            value={prefs.language}
            onValueChange={(next) => save(() => setLocale(next))}
            options={[{ value: "system", label: system }, ...LOCALES.map((l) => ({ value: l.id, label: <span lang={l.html}>{l.label}</span> }))]}
          />
        </div>
        {turnery.spaces && (
          <div className="flex items-center justify-between gap-2 border-t pt-3">
            <span className="text-small font-medium">{t("共享空间", "Shared spaces")}</span>
            <PopoverClose asChild>
              <Button size="sm" onClick={() => openSpaces()}>
                {t("管理…", "Manage…")}
              </Button>
            </PopoverClose>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
