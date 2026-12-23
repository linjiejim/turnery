import * as React from "react"
import { Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Segmented } from "@/components/ui/segmented"
import { Tooltip } from "@/components/ui/tooltip"
import { FINISHES, FINISH_NAMES, PALETTE, hexOf, isSet, lookTip, paletteOf, type Appearance, type Finish, type Look, type LookChange } from "../appearance"

/** The finish a part shows with nothing set: metal for standard parts, matte for the rest. */
const defaultFinish = (look: Look | undefined): Finish => (look?.source === "standard" ? "metal" : "matte")

/**
 * A part's colour as a dot: filled with it (clear: see-through, metal: a sheen), or an empty ring when
 * nothing is set. The colour comes from the part, not the theme. `mark`: an outer ring, for a colour
 * set only in this assembly.
 */
export function LookDot({ look, mark, className }: { look: Look | Appearance | undefined; mark?: boolean; className?: string }) {
  const hex = hexOf(look?.color ?? (look && "fileColor" in look ? look.fileColor : undefined))
  const finish = look?.finish
  // design-allow: a mark set in this assembly, not focus
  const ring = mark && "outline-1 outline-offset-2 outline-foreground/70 outline-solid"
  // Nothing set: a dashed ring, so it never reads as a white part.
  if (!hex) return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full border border-dashed border-muted-foreground", ring, className)} />
  // Clear: half filled, the other half see-through. The ring follows the theme, so black and white dots both show.
  return (
    <span
      aria-hidden
      className={cn("relative inline-block size-2.5 shrink-0 overflow-hidden rounded-full ring-1 ring-foreground/30", ring, className)}
      style={{ background: finish === "clear" ? `linear-gradient(135deg, ${hex} 50%, ${hex}33 50%)` : hex }}
    >
      {finish === "metal" && <span className="absolute top-px left-0.5 size-1 rounded-full bg-background/70" />}
    </span>
  )
}

/**
 * A dot that opens the colour picker: the palette, the finish, a colour of one's own (#RRGGBB).
 * `onChange` gets what changed (null clears it). `extra`: more choices under them (where it is saved).
 */
export function LookPicker({
  look,
  label,
  onChange,
  extra,
  disabled,
  className,
  mark,
  note,
  onOpen,
}: {
  look: Look | undefined
  /** 「上盖」的颜色 */
  label: string
  onChange: (change: LookChange) => unknown
  extra?: React.ReactNode
  disabled?: boolean
  className?: string
  /** The dot's outer ring (see LookDot). */
  mark?: boolean
  /** Said after the colour when pointed at (「只在这个装配里」). */
  note?: string
  /** Each time the panel opens. */
  onOpen?: () => void
}) {
  const [open, setOpen] = React.useState(false)
  // The dot's name pops up on hover and on focus. Not over the open panel, and not again when the panel
  // closes and gives the focus back: that would be one more thing to press Esc on.
  const [tipOpen, setTipOpen] = React.useState(false)
  const quiet = React.useRef(false)
  const current = paletteOf(look?.color)
  const hex = hexOf(look?.color)
  const [custom, setCustom] = React.useState("")
  const finish = look?.finish ?? defaultFinish(look)
  const customOk = !!hexOf(custom.startsWith("#") ? custom : `#${custom}`)
  const pick = (change: LookChange) => void onChange(change)
  const tip = t(`${label}：${lookTip(look)}${note ? `（${note}）` : ""}`, `${label}: ${lookTip(look)}${note ? ` (${note})` : ""}`)
  const openPanel = (o: boolean) => {
    setOpen(o)
    setTipOpen(false)
    quiet.current = !o
    if (o) {
      setCustom(hex && !current ? hex : "")
      onOpen?.()
    }
  }
  return (
    <Popover open={open} onOpenChange={openPanel}>
      {/* Once the palette opens, Radix mustn't treat a move to a swatch as a move to the dot's fading tooltip. */}
      <Tooltip content={tip} open={tipOpen && !open} disableHoverableContent={open} onOpenChange={(o) => setTipOpen(o && !quiet.current)}>
        <PopoverTrigger asChild disabled={disabled}>
          <button
            type="button"
            aria-label={tip}
            onPointerMove={() => (quiet.current = false)}
            onBlur={() => (quiet.current = false)}
            className={cn("grid size-5 shrink-0 place-items-center rounded-sm hover:bg-accent disabled:pointer-events-none disabled:opacity-40", className)}
            onClick={(e) => e.stopPropagation()}
          >
            <LookDot look={look} mark={mark} />
          </button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent
        className="w-60 space-y-3 p-3"
        onClick={(e) => e.stopPropagation()}
        aria-label={label}
        // One Esc closes the panel, also while a swatch's name is showing (that name would take the Esc for itself).
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !open) return
          e.preventDefault()
          openPanel(false)
        }}
        // Focus the panel, not its first swatch: a swatch's name would pop up over the title. Tab goes on into it.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement | null)?.focus()
        }}
      >
        <div className="flex items-center justify-between text-small">
          <span className="font-medium">{label}</span>
          <span className="text-caption text-muted-foreground">{lookTip(look)}</span>
        </div>
        <div role="group" aria-label={t("颜色", "Color")} className="grid grid-cols-6 gap-1.5">
          {PALETTE.map((c) => (
            <Tooltip key={c.id} content={c.name}>
              <button
                type="button"
                aria-label={c.name}
                aria-pressed={current?.id === c.id}
                className="relative grid size-7 place-items-center rounded-full ring-1 ring-foreground/20 transition-transform duration-(--duration-fast) hover:scale-110"
                style={{ backgroundColor: c.hex }}
                onClick={() => pick({ color: c.id })}
              >
                {current?.id === c.id && <Check className="size-3.5 text-background mix-blend-difference" />}
              </button>
            </Tooltip>
          ))}
        </div>
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (customOk) pick({ color: custom.startsWith("#") ? custom : `#${custom}` })
          }}
        >
          <Input aria-label={t("自定义颜色（#RRGGBB）", "Custom color (#RRGGBB)")} placeholder="#RRGGBB" value={custom} onChange={(e) => setCustom(e.target.value.trim())} className="h-(--control-sm) min-w-0 flex-1 font-mono text-small" />
          <Button type="submit" size="sm" variant="secondary" disabled={!customOk}>
            {t("用这个", "Use")}
          </Button>
        </form>
        <div className="flex items-center gap-2">
          <span className="text-small text-muted-foreground">{t("质感", "Finish")}</span>
          <Segmented
            size="sm"
            aria-label={t("质感", "Finish")}
            className="ml-auto"
            value={finish}
            // Always the finish chosen: null would fall back to an inherited one (a metal whole part), not to matte.
            onValueChange={(f) => pick({ finish: f })}
            options={FINISHES.map((f) => ({ value: f, label: FINISH_NAMES[f] }))}
          />
        </div>
        {extra}
        <div className="flex justify-between border-t pt-2">
          <Button size="sm" variant="ghost" disabled={!isSet(look)} onClick={() => pick({ color: null, finish: null })}>
            {t("清除颜色和质感", "Clear color and finish")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openPanel(false)}>
            {t("完成", "Done")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** The palette as a row of choices, for a form (the new part dialog): one colour or none. */
export function PaletteChoice({ value, onChange }: { value: string | null; onChange: (color: string | null) => void }) {
  return (
    <div role="radiogroup" aria-label={t("颜色", "Color")} className="flex flex-wrap gap-1.5">
      <Tooltip content={t("不设颜色（白模）", "No color (clay)")}>
        <button
          type="button"
          role="radio"
          aria-checked={value === null}
          aria-label={t("不设颜色", "No color")}
          className="grid size-6 place-items-center rounded-full border border-dashed border-faint-foreground"
          onClick={() => onChange(null)}
        >
          {value === null && <Check className="size-3.5 text-foreground" />}
        </button>
      </Tooltip>
      {PALETTE.map((c) => (
        <Tooltip key={c.id} content={c.name}>
          <button
            type="button"
            role="radio"
            aria-checked={value === c.id}
            aria-label={c.name}
            className="grid size-6 place-items-center rounded-full ring-1 ring-foreground/20"
            style={{ backgroundColor: c.hex }}
            onClick={() => onChange(c.id)}
          >
            {value === c.id && <Check className="size-3.5 text-background mix-blend-difference" />}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
