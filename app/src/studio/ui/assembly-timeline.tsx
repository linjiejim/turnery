import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { ArrowUpDown, Bolt, Box, Boxes, ChevronLast, ChevronLeft, ChevronRight, CircleAlert, CircleArrowUp, Package, Pause, Play } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button, IconButton } from "@/components/ui/button"
import { Hint } from "@/components/hint"
import { reorderComponents, type AssemblyPlan, type AssemblyStep, type MoveRefusal } from "../assembly-steps"
import { moveSteps, planSteps } from "../assembly-planner"
import { howWords, stageView, stepName } from "../assembly-stage"
import type { DisplayData } from "../kernel/build"
import type { Hover, PartsView } from "../scene"
import { labelLeft } from "../step-timeline"
import type { Studio } from "../studio"

/** How long a step's parts take to fly in, and how long each step stays once they are in (playing). */
const FLY = 700
const HOLD = 700
/** How long the pointer rests on a step before its card opens. */
const CARD_DELAY = 400

/**
 * An assembly's timeline along the bottom of the 3D view: the assembly put together one step at a time
 * (assembly-steps.ts), from its main body on. Click a step: only what goes in up to it is shown, its
 * parts flying in along their way, and a card over the strip says what they are and where they go; ‹ ▶ ›
 * play it through. While a step is shown, the view is the timeline's (`onView`), not the host's own
 * (hidden, isolated, pulled apart): 「回到最新」, Esc or clicking the step again gives it back.
 *
 * Its height is published on the parent as `--timeline-h`, like the part's timeline.
 */
export function AssemblyTimeline({
  studio,
  onHover,
  onView,
  busy = false,
}: {
  studio: Studio
  onHover: (h: Hover | null) => void
  /** The view while a step is shown (null: the host's own). */
  onView: (view: PartsView | null) => void
  busy?: boolean
}) {
  const { tree, display } = studio
  // Planned once the model is drawn (the preview while it loads doesn't count), in a worker; kept with
  // the display it was planned on: part indices mean nothing on another.
  const [planned, setPlanned] = React.useState<{ plan: AssemblyPlan | null; display: DisplayData } | null>(null)
  React.useEffect(() => {
    if (!display || display.provisional) return
    let live = true
    void planSteps(tree.features, display).then((plan) => live && setPlanned({ plan, display }))
    return () => {
      live = false
    }
  }, [tree.features, display])
  // While a change is being planned again, the strip keeps the last plan; the view waits for the new one.
  const plan = planned && planned.display === display ? planned.plan : null
  const listed = planned?.plan ?? null
  const steps = listed?.steps ?? []
  const count = steps.length
  const last = count - 1

  /** The step shown (null: the whole assembly, the host's own view). */
  const [at, setAt] = React.useState<number | null>(null)
  /** Bumped to fly the shown step's parts in again. */
  const [flight, setFlight] = React.useState(0)
  const [playing, setPlaying] = React.useState(false)
  /** Shown by a click (not by playing): its card offers to move it. */
  const [pinned, setPinned] = React.useState(false)
  /** The step pointed at (or focused). */
  const [peek, setPeek] = React.useState<number | null>(null)
  /** Why the last move didn't happen (or what went wrong writing it). */
  const [note, setNote] = React.useState<string | null>(null)
  const shown = at !== null && at <= last ? at : null

  const show = React.useCallback((i: number | null, opts: { pin?: boolean } = {}) => {
    setAt(i)
    setFlight((f) => f + 1)
    setPinned(Boolean(opts.pin))
    setNote(null)
  }, [])
  const latest = React.useCallback(() => {
    setPlaying(false)
    setPinned(false)
    setAt(null)
    setNote(null)
  }, [])

  // The steps changed under it (the agent building, an edit, a move): playing stops; a step past the end goes.
  const stepKey = plan ? plan.steps.map((s) => s.ids.join("+")).join(",") : null
  const [seenKey, setSeenKey] = React.useState(stepKey)
  if (stepKey !== null && seenKey !== stepKey) {
    setSeenKey(stepKey)
    if (playing && seenKey !== null) setPlaying(false)
    if (at !== null && at > last) setAt(null)
  }

  /** Something of this timeline's is lit up in the view (so it is this timeline's to put out). */
  const lighting = React.useRef(false)
  // The view: everything up to the step shown, its parts flying in (or the host's own when none is).
  const live = React.useRef({ onView, onHover })
  React.useLayoutEffect(() => {
    live.current = { onView, onHover }
  })
  React.useEffect(() => {
    const { onView: view } = live.current
    if (shown === null || !plan || !display?.parts) return view(null)
    const step = plan.steps[shown]
    const flies = step.flights.length > 0
    let raf = 0
    const start = performance.now()
    const frame = (now: number) => {
      const k = flies ? Math.min(1, (now - start) / FLY) : 1
      live.current.onView(stageView(plan, display, shown, k))
      if (k < 1) raf = requestAnimationFrame(frame)
    }
    frame(start)
    return () => cancelAnimationFrame(raf)
  }, [shown, flight, plan, display])
  // Gone (another file, a part): the host's view and highlight come back.
  React.useEffect(
    () => () => {
      live.current.onView(null)
      if (lighting.current) live.current.onHover(null)
    },
    [],
  )

  // The step shown, or the one pointed at, lights up (and only what it lit goes out again).
  const lit = peek ?? shown
  React.useEffect(() => {
    if (lit === null || !plan || !display || !plan.steps[lit]) {
      if (lighting.current) live.current.onHover(null)
      lighting.current = false
      return
    }
    const parts = new Set(plan.steps[lit].parts)
    const faces = display.groups.filter((g) => g.part !== undefined && parts.has(g.part)).map((g) => g.hash)
    live.current.onHover({ ids: [], label: stepName(plan.steps[lit]), faces })
    lighting.current = true
  }, [lit, plan, display])

  // Playing: each step flies in, rests, and the next one comes; after the last, the whole assembly.
  React.useEffect(() => {
    if (!playing || shown === null || !plan) return
    const step = plan.steps[shown]
    const id = window.setTimeout(
      () => {
        if (shown >= plan.steps.length - 1) return latest()
        setAt(shown + 1)
        setFlight((f) => f + 1)
      },
      (step.flights.length ? FLY : 0) + HOLD,
    )
    return () => window.clearTimeout(id)
  }, [playing, shown, flight, plan, latest])

  const play = () => {
    if (playing) return setPlaying(false)
    show(shown === null || shown >= last ? 0 : shown + 1)
    setPlaying(true)
  }
  const stepBy = (by: -1 | 1) => {
    setPlaying(false)
    const from = shown ?? last
    show(Math.max(0, Math.min(last, from + by)), { pin: pinned })
  }
  const pick = (i: number) => {
    setPlaying(false)
    if (shown === i && pinned) return latest()
    show(i, { pin: true })
  }

  // Esc: back to the whole assembly (not while typing or in a menu).
  React.useEffect(() => {
    if (shown === null && !playing) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || (e.target as HTMLElement)?.closest?.("input, textarea, select, [role=menu], [role=alertdialog]")) return
      latest()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [shown, playing, latest])

  // Moving a step writes the timeline's whole order to the file (one undo).
  const move = async (by: -1 | 1) => {
    if (!plan || shown === null || !display) return
    const r = await moveSteps(plan, shown, by, tree.features, display)
    if (!r) return
    if (!("order" in r)) return setNote(refusal(r))
    const err = await studio.editTree((x) => reorderComponents(x, r.order))
    if (err) return setNote(err)
    setAt(shown + by)
    setPinned(true)
    setNote(null)
  }
  const writeOrder = async () => {
    if (!plan) return
    const err = await studio.editTree((x) => reorderComponents(x, plan.order))
    setNote(err)
  }

  // What sits above the strip keeps clear of it: its height, on the parent.
  const nav = React.useRef<HTMLElement>(null)
  React.useLayoutEffect(() => {
    const el = nav.current
    const host = el?.parentElement
    if (!el || !host) return
    const put = () => host.style.setProperty("--timeline-h", `${el.offsetHeight}px`)
    put()
    const ro = new ResizeObserver(put)
    ro.observe(el)
    return () => {
      ro.disconnect()
      host.style.removeProperty("--timeline-h")
    }
  }, [count])

  // The one name under the strip: the step pointed at, else the one shown.
  const list = React.useRef<HTMLOListElement>(null)
  const strip = React.useRef<HTMLDivElement>(null)
  const label = React.useRef<HTMLSpanElement>(null)
  const named = peek ?? shown
  const namedText = named !== null && steps[named] ? stepName(steps[named]) : ""
  const place = React.useCallback(() => {
    const el = label.current
    const box = strip.current
    if (!el || !box || named === null) return
    const step = list.current?.querySelector<HTMLElement>(`[data-assembly-step="${named}"]`)
    if (!step) return
    const b = box.getBoundingClientRect()
    const s = step.getBoundingClientRect()
    const center = s.left + s.width / 2 - b.left
    el.style.left = `${labelLeft(center, el.offsetWidth, b.width)}px`
    el.style.visibility = center < 0 || center > b.width ? "hidden" : ""
  }, [named])
  React.useLayoutEffect(place, [place, namedText])
  React.useEffect(() => {
    if (shown !== null) list.current?.querySelector<HTMLElement>(`[data-assembly-step="${shown}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [shown])

  if (!listed || count === 0) return null
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    const els = [...(list.current?.querySelectorAll<HTMLElement>("[data-assembly-step]") ?? [])]
    const i = els.indexOf(document.activeElement as HTMLElement)
    if (i < 0) return
    e.preventDefault()
    els[Math.max(0, Math.min(els.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))]?.focus()
  }
  const open = shown !== null || playing
  const current = shown !== null ? steps[shown] : null

  return (
    <nav ref={nav} aria-label={t("装配步骤", "Assembly steps")} className="pointer-events-none absolute right-3 bottom-3 left-3 z-(--z-sticky) flex flex-col items-start gap-1.5">
      {current && shown !== null && (
        <div role="status" aria-live="polite" className="pointer-events-auto flex w-80 max-w-full flex-col gap-1 rounded-lg border bg-background/95 px-3 py-2 shadow-sm">
          <StepInfo step={current} index={shown} count={count} />
          {current.ahead && listed.reordered && !playing && (
            <Button size="sm" variant="secondary" className="self-start" disabled={busy} onClick={() => void writeOrder()}>
              {t("按这个顺序写进文件", "Write this order to the file")}
            </Button>
          )}
          {pinned && !playing && shown > 0 && (
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" disabled={busy || shown <= 1} onClick={() => void move(-1)}>
                <ChevronLeft />
                {t("往前一步装", "Earlier")}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy || shown >= last} onClick={() => void move(1)}>
                {t("往后一步装", "Later")}
                <ChevronRight />
              </Button>
            </div>
          )}
          {note && <p className="text-caption text-destructive">{note}</p>}
        </div>
      )}
      <div
        data-timeline-bar
        data-open={open}
        className={cn(
          "pointer-events-auto flex h-12 max-w-full items-stretch rounded-lg border border-transparent bg-background/40 opacity-70",
          "transition-[background-color,opacity,border-color,box-shadow] duration-(--duration-fast) ease-out",
          "timeline-lit:border-border timeline-lit:bg-background/90 timeline-lit:opacity-100 timeline-lit:shadow-sm",
        )}
        onMouseLeave={() => setPeek(null)}
      >
        <div className="flex shrink-0 flex-col justify-center gap-0.5 border-r border-transparent px-2 text-caption text-faint-foreground timeline-lit:border-border">
          <div className="flex h-5 items-center gap-1 whitespace-nowrap">
            <span className="tabular">{t(`装配 ${count} 步`, `${count} ${count === 1 ? "step" : "steps"} to assemble`)}</span>
            {listed.reordered && (
              <span className={LIT} title={t("顺序和文件里的不同：有的零件提前装，或和同样的零件一起装", "The order differs from the file’s: some parts go in earlier, or together with parts like them")}>
                <ArrowUpDown className="size-3.5" aria-label={t("顺序已调整", "Order adjusted")} />
              </span>
            )}
            <span className={LIT}>
              <Hint
                label={t("装配步骤怎么用", "How the assembly steps work")}
                side="top"
                tips={byLocale(
                  [
                    "从主体开始一步步装：同样的零件一起装，每个零件沿一条不穿过已装零件的路线飞进来。",
                    "点一步：只显示装到这一步的零件，这一步的零件飞进来，上方写着它是什么、装到哪；再点一次、按 Esc 或点 ›| 回到完整装配。",
                    "‹ › 往前、往后看一步；▶ 从第一步起放一遍。",
                    "文件里的顺序装不进去时（先放了盖板，后放盖板下面的零件），这里会把它提前，图标右上角标一个向上的箭头。「往前一步装」「往后一步装」和「按这个顺序写进文件」会改装配文件，可以撤销。",
                  ],
                  [
                    "Put together step by step from the main body: parts that are the same go in together, and each flies in along a way that passes through nothing already in place.",
                    "Click a step: only the parts up to it are shown, its own flying in, and a card above says what they are and where they go. Click it again, press Esc or click ›| for the whole assembly.",
                    "‹ › look one step back or on; ▶ plays it from the first step.",
                    "When the file’s order can’t go together (a lid placed before what goes under it), the part goes in earlier here, its icon marked with an up arrow. Earlier, Later and Write this order to the file change the assembly file, and can be undone.",
                  ],
                )}
              />
            </span>
          </div>
          <div className="flex h-5 items-center gap-0.5">
            <IconButton label={t("上一步", "Previous step")} size="icon-sm" className={REPLAY_BUTTON} disabled={(shown ?? last) <= 0} onClick={() => stepBy(-1)}>
              <ChevronLeft />
            </IconButton>
            <IconButton label={playing ? t("暂停", "Pause") : t("播放装配过程", "Play the assembly")} size="icon-sm" className={REPLAY_BUTTON} disabled={count < 2} onClick={play}>
              {playing ? <Pause /> : <Play />}
            </IconButton>
            <IconButton label={t("下一步", "Next step")} size="icon-sm" className={REPLAY_BUTTON} disabled={shown === null || shown >= last} onClick={() => stepBy(1)}>
              <ChevronRight />
            </IconButton>
            <IconButton label={t("回到完整装配", "Back to the whole assembly")} size="icon-sm" className={cn(REPLAY_BUTTON, shown === null && !playing && "invisible")} onClick={latest}>
              <ChevronLast />
            </IconButton>
          </div>
        </div>
        <div ref={strip} className="relative flex min-w-40">
          <ol
            ref={list}
            className="flex min-w-0 items-stretch gap-0.5 overflow-x-auto overflow-y-hidden overscroll-contain px-1 py-0.5 [scrollbar-width:none]"
            onKeyDown={onKeyDown}
            onScroll={place}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
            }}
          >
            {steps.map((s, i) => {
              const Icon = ICONS[s.kind]
              const after = shown !== null && i > shown
              return (
                <li key={s.ids.join("+")} className="flex shrink-0">
                  <TooltipPrimitive.Root delayDuration={CARD_DELAY} disableHoverableContent>
                    <TooltipPrimitive.Trigger asChild>
                      <button
                        type="button"
                        data-assembly-step={i}
                        onClick={() => pick(i)}
                        onMouseEnter={() => setPeek(i)}
                        onFocus={() => setPeek(i)}
                        onBlur={() => setPeek(null)}
                        aria-expanded={pinned && shown === i}
                        aria-current={shown === i ? "step" : undefined}
                        aria-label={stepAria(s, i)}
                        className={cn("group/step flex w-8 flex-col items-center rounded-md text-muted-foreground", after && "opacity-50")}
                      >
                        <span
                          className={cn(
                            "relative flex h-7 w-full items-center justify-center rounded-md border border-transparent",
                            "transition-[background-color,color,border-color] duration-(--duration-fast) ease-out",
                            "group-hover/step:bg-muted group-hover/step:text-foreground group-focus-visible/step:bg-muted group-focus-visible/step:text-foreground",
                            peek === i && "bg-muted text-foreground",
                            shown === i && "border-border bg-selected text-foreground",
                          )}
                        >
                          <Icon className="size-4" />
                          {s.count > 1 && <span className="absolute -right-0.5 -bottom-0.5 rounded-sm bg-background px-0.5 text-caption leading-none tabular text-muted-foreground">{s.count}</span>}
                          {s.stuck ? (
                            <CircleAlert className="absolute top-0 right-0 size-3 rounded-full bg-background text-destructive" />
                          ) : s.ahead ? (
                            <CircleArrowUp className="absolute top-0 right-0 size-3 rounded-full bg-background text-faint-foreground" />
                          ) : null}
                        </span>
                      </button>
                    </TooltipPrimitive.Trigger>
                    <TooltipPrimitive.Portal>
                      <TooltipPrimitive.Content
                        side="top"
                        sideOffset={6}
                        collisionPadding={8}
                        className="z-(--z-overlay) w-max max-w-72 rounded-md border bg-popover px-2.5 py-1.5 text-small shadow-popover data-[state=delayed-open]:animate-fade-in data-[state=instant-open]:animate-fade-in"
                      >
                        <StepInfo step={s} index={i} count={count} />
                      </TooltipPrimitive.Content>
                    </TooltipPrimitive.Portal>
                  </TooltipPrimitive.Root>
                </li>
              )
            })}
          </ol>
          {named !== null && (
            <span
              ref={label}
              aria-hidden
              className={cn("pointer-events-none absolute bottom-0 h-4 max-w-[min(10rem,100%)] -translate-x-1/2 truncate text-center text-caption leading-4 whitespace-nowrap", peek !== null ? "text-foreground" : "text-muted-foreground")}
            >
              {namedText}
            </span>
          )}
        </div>
      </div>
    </nav>
  )
}

const ICONS: Record<AssemblyStep["kind"], typeof Box> = { part: Box, assembly: Boxes, step: Package, standard: Bolt }

/** Shown only while the strip is lit up, in a place kept for it so nothing moves. */
const LIT = "invisible inline-flex items-center transition-[visibility] duration-(--duration-base) timeline-lit:visible"
/** ‹ ▶ ›: as tall as the row they sit in. */
const REPLAY_BUTTON = "size-5 text-muted-foreground [&_svg]:size-3.5"

const KIND_WORDS = (k: AssemblyStep["kind"]) => ({ part: t("零件", "Part"), assembly: t("子装配", "Subassembly"), step: t("外购件", "Purchased part"), standard: t("标准件", "Standard part") })[k]

function stepAria(s: AssemblyStep, i: number) {
  return `${t(`第 ${i + 1} 步`, `Step ${i + 1}`)}${t("：", ": ")}${stepName(s)}${s.count > 1 ? ` ×${s.count}` : ""}${s.ahead ? t("（提前装）", " (moved earlier)") : ""}${s.stuck ? t("（找不到路线）", " (no clear way in)") : ""}`
}

/** What a step is: which, how many, where it goes, the part's own intent, and what changed in its order. */
function StepInfo({ step: s, index, count }: { step: AssemblyStep; index: number; count: number }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="text-caption text-faint-foreground tabular">
        {t(`第 ${index + 1} / ${count} 步`, `Step ${index + 1} of ${count}`)} · {KIND_WORDS(s.kind)}
      </div>
      <div className="font-medium">
        {stepName(s)}
        {s.count > 1 && <span className="ml-1 text-muted-foreground tabular">×{s.count}</span>}
      </div>
      <div className="text-caption text-muted-foreground">{howWords(s)}</div>
      {s.intent && <div className="line-clamp-2 text-caption text-muted-foreground">{s.intent}</div>}
      {s.ahead && <div className="text-caption text-faint-foreground">{t(`提前了：文件里它排在「${s.ahead}」后面，那样会被挡住`, `Moved earlier: the file has it after “${s.ahead}”, which would be in its way`)}</div>}
      {s.stuck && <div className="text-caption text-destructive">{t("找不到完全不碰到已装零件的路线，从碰得最少的方向装进来", "No way in clears the parts already in place: it comes in the way that runs into the least")}</div>}
    </div>
  )
}

function refusal(r: MoveRefusal) {
  if (r.why === "first") return t("第一步是主体，别的零件都装在它上面，不能挪到它前面。", "The first step is the main body: nothing goes ahead of it.")
  if (r.why === "mated") return t(`「${r.part}」贴合在「${r.to}」上，得排在它后面。`, `“${r.part}” is mated to “${r.to}”, so it comes after it.`)
  if (r.why === "rests") return t(`「${r.part}」压在「${r.to}」上，得排在它后面。`, `“${r.part}” rests on “${r.to}”, so it comes after it.`)
  return t(`那样「${r.part}」会被「${r.by}」挡住，装不进去。`, `Then “${r.part}” would be blocked by “${r.by}” and couldn’t get in.`)
}
