import * as React from "react"
import { ChevronLeft, ChevronRight, Lightbulb, Pause, Play, Volume2, VolumeX } from "lucide-react"
import { IconButton } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import type { Playback } from "./use-playback"

const SPEEDS = [1, 1.5, 2, 0.5]

/**
 * The play bar over the bottom of the view: previous, play / pause, next, one segment per step with
 * its key term under it (the one on screen fills as it plays; click or drag along them to jump), the
 * 思路卡 at the end, the speed. Space plays and pauses, ← → step (handled by the page).
 */
export function Transport({
  pb,
  steps,
  end,
  voice,
  className,
}: {
  pb: Playback
  /** `label`: the short term under the segment (the title when there is none). */
  steps: { title: string; label?: string; failed?: boolean; disabled?: boolean }[]
  end?: string
  /** Narrated: the mute switch. */
  voice?: { muted: boolean; onMuted: (m: boolean) => void }
  className?: string
}) {
  const track = React.useRef<HTMLDivElement>(null)
  const fill = React.useRef<HTMLSpanElement>(null)
  const count = steps.length
  const last = end ? count : count - 1
  // The labels show when every one fits its segment whole (a phone's narrow segments show none, rather than 「自…」).
  const [labelled, setLabelled] = React.useState(false)
  const labels = steps.map((s) => s.label ?? s.title).join("\u0000")
  React.useEffect(() => {
    const el = track.current
    const pen = document.createElement("canvas").getContext("2d")
    if (!el || !pen) return
    const fit = () => {
      const seg = el.querySelector<HTMLElement>("[data-seg]")
      if (!seg) return setLabelled(false)
      const size = getComputedStyle(document.documentElement).getPropertyValue("--text-caption").trim() || "12px"
      pen.font = `500 ${size} ${getComputedStyle(el).fontFamily}`
      const widest = Math.max(...labels.split("\u0000").map((l) => pen.measureText(l).width))
      setLabelled(widest <= seg.clientWidth - 2)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [labels])

  // The step on screen fills as it plays: straight on the element, every frame.
  React.useEffect(() => {
    const el = fill.current
    if (!el) return
    el.style.width = `${pb.progress() * 100}%`
    if (!pb.playing) return
    const loop = { id: 0 }
    const tick = () => {
      el.style.width = `${pb.progress() * 100}%`
      loop.id = requestAnimationFrame(tick)
    }
    loop.id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(loop.id)
  }, [pb, pb.playing, pb.step])

  /** The segment under the pointer and how far along it. */
  const at = (x: number) => {
    const segs = [...(track.current?.querySelectorAll<HTMLElement>("[data-seg]") ?? [])]
    for (const [i, s] of segs.entries()) {
      const r = s.getBoundingClientRect()
      if (x <= r.right + 1 || i === segs.length - 1) return { i: Number(s.dataset.seg), frac: Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))) }
    }
    return null
  }
  const scrub = (x: number) => {
    const hit = at(x)
    if (!hit || steps[hit.i]?.disabled) return
    if (hit.i === pb.step) pb.seek(hit.frac)
    else pb.goTo(hit.i, hit.i < count ? hit.frac : 0)
  }

  const speedIndex = SPEEDS.indexOf(pb.speed)
  return (
    <div className={cn("flex items-center gap-1 rounded-lg border bg-popover p-1 shadow-popover", className)} role="group" aria-label={t("播放", "Playback")}>
      <IconButton label={t("上一步", "Previous step")} size="icon-sm" disabled={pb.step === 0} onClick={() => pb.goTo(pb.step - 1)}>
        <ChevronLeft />
      </IconButton>
      {!pb.still && (
        <IconButton label={pb.playing ? t("暂停", "Pause") : t("播放", "Play")} size="icon-sm" onClick={pb.toggle}>
          {pb.playing ? <Pause /> : <Play />}
        </IconButton>
      )}
      <IconButton label={t("下一步", "Next step")} size="icon-sm" disabled={pb.step >= last || Boolean(steps[pb.step + 1]?.disabled)} onClick={() => pb.goTo(pb.step + 1)}>
        <ChevronRight />
      </IconButton>
      <div
        ref={track}
        className="flex h-8 min-w-0 flex-1 touch-none items-center gap-1 px-1.5"
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub(e.clientX)
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && scrub(e.clientX)}
      >
        {steps.map((s, i) => (
          <button
            key={i}
            type="button"
            data-seg={i}
            title={s.title}
            aria-label={t(`第 ${i + 1} 步：${s.title}`, `Step ${i + 1}: ${s.title}`)}
            aria-current={i === pb.step ? "step" : undefined}
            disabled={s.disabled}
            // The pointer is handled by the track (press and drag); this is the keyboard's way.
            onClick={(e) => e.detail === 0 && pb.goTo(i)}
            className="group flex h-8 min-w-1 flex-1 flex-col justify-center gap-1 disabled:cursor-not-allowed"
          >
            <span className={cn("relative block h-1.5 w-full shrink-0 overflow-hidden rounded-full", s.failed ? "bg-destructive/40" : "bg-input group-hover:bg-faint-foreground/50")}>
              {i < pb.step && <span className="absolute inset-0 bg-foreground/70" />}
              {i === pb.step && <span ref={fill} className="absolute inset-y-0 left-0 bg-primary" />}
            </span>
            {labelled && (
              <span
                aria-hidden
                data-seg-label
                className={cn(
                  "block w-full truncate text-center text-caption leading-none transition-colors duration-(--duration-fast)",
                  s.failed ? "text-destructive" : i === pb.step && !pb.atEnd ? "font-medium text-foreground" : i < pb.step ? "text-muted-foreground" : "text-faint-foreground group-hover:text-muted-foreground",
                )}
              >
                {s.label ?? s.title}
              </span>
            )}
          </button>
        ))}
        {end && (
          <button
            type="button"
            data-seg={count}
            title={end}
            aria-label={end}
            aria-current={pb.atEnd ? "step" : undefined}
            onClick={(e) => e.detail === 0 && pb.goTo(count)}
            className={cn("flex size-7 shrink-0 items-center justify-center rounded-sm transition-colors duration-(--duration-fast) [&_svg]:size-4", pb.atEnd ? "bg-selected text-primary" : "text-faint-foreground hover:text-foreground")}
          >
            <Lightbulb />
          </button>
        )}
      </div>
      <span className="w-10 shrink-0 text-center text-caption tabular text-muted-foreground max-sm:hidden">{pb.atEnd ? t("思路", "Idea") : `${pb.step + 1}/${count}`}</span>
      {voice && !pb.still && (
        <IconButton size="icon-sm" label={voice.muted ? t("打开配音", "Unmute") : t("关掉配音", "Mute")} aria-pressed={voice.muted} onClick={() => voice.onMuted(!voice.muted)}>
          {voice.muted ? <VolumeX /> : <Volume2 />}
        </IconButton>
      )}
      {!pb.still && (
        <button
          type="button"
          className="h-7 w-10 shrink-0 rounded-sm text-caption font-medium tabular text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-accent hover:text-foreground"
          aria-label={t(`播放速度 ${pb.speed} 倍，点一下换`, `Speed ${pb.speed}×, click to change`)}
          onClick={() => pb.setSpeed(SPEEDS[(speedIndex + 1) % SPEEDS.length])}
        >
          {pb.speed}×
        </button>
      )}
    </div>
  )
}
