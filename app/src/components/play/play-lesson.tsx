import * as React from "react"
import { Link, useNavigate } from "react-router"
import { ArrowLeft, ArrowRight, Hammer, Play, SlidersHorizontal } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { Viewport } from "@/components/viewport"
import { OpTerm } from "@/components/op-term"
import { Note, TaskCard } from "@/components/lesson-ui"
import { ContentsToggle } from "@/components/learn/learn-layout"
import { lessonMeta } from "@/content/lessons"
import { practiceFor } from "@/content/practice"
import { chapterOfItem, neighbours } from "@/content/toc"
import { learnPath } from "@/lib/learn-paths"
import { markDone, markVisited } from "@/lib/progress"
import { t } from "@/lib/i18n"
import type { LessonController, LessonDef, StepCtx } from "@/content/lessons/types"
import type { Viewer } from "@/three/viewer"
import { prefersReducedMotion } from "@/three/tween"
import { Caption } from "./caption"
import { followsVoice } from "./cues"
import { IdeaCard } from "./idea-card"
import { Transport } from "./transport"
import { readingSeconds, usePlayback } from "./use-playback"
import { AFTER_CLIP, useMuted, useStepAudio, useVoice } from "./use-voice"

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyDef = LessonDef<any, LessonController<any>>
type AnyCtx = StepCtx<any, LessonController<any>>
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * A played lesson (docs/specs/2026-11-30-lesson-playback.md): the lesson's scene with a play bar
 * over its bottom edge and the step's words as subtitles above it; beside it the step's parameters
 * (always there; touching them pauses), the knowledge behind it and, while paused, what to try. Each
 * step enters at its start and acts out its change; the last segment is the idea card, which ends the
 * lesson.
 */
export function PlayLesson({ def }: { def: AnyDef }) {
  const navigate = useNavigate()
  const [controller, setController] = React.useState<LessonController<unknown> | null>(null)
  const [state, setState] = React.useState<unknown>(null)
  const ctrl = React.useRef<LessonController<unknown> | null>(null)
  const viewer = React.useRef<Viewer | null>(null)
  /** The step's demo beats still to come; while paused from the bar they wait in `held` with the time they had left. */
  const beats = React.useRef<{ id: number; due: number; fn: () => void }[]>([])
  const held = React.useRef<{ left: number; fn: () => void }[]>([])
  const [still] = React.useState(prefersReducedMotion)
  /** The step whose change is on screen (the end card keeps the last one's). */
  const entered = React.useRef(-1)
  const speed = React.useRef(1)
  const clips = useVoice("lesson", def.id, def.steps.map((x) => x.say))
  const [muted, setMuted] = useMuted()
  /** A step's time: its narration and a breath after it, or reading time; never under its own `seconds`. */
  const seconds = React.useCallback(
    (i: number) => {
      const s = def.steps[i]
      const c = clips?.[i]
      return Math.max(s?.seconds ?? 0, c ? c.duration + AFTER_CLIP : readingSeconds(s?.say))
    },
    [def, clips],
  )
  const secondsRef = React.useRef(seconds)
  React.useLayoutEffect(() => {
    secondsRef.current = seconds
  })
  const count = def.steps.length
  const meta = lessonMeta(def.id) ?? { minutes: 5 }
  const here = learnPath.lesson(def.id)
  const nextItem = neighbours(here).next
  const chapter = chapterOfItem(here)
  const practices = practiceFor(def.id)

  React.useEffect(() => markVisited(def.codes[0]), [def])

  const beat = React.useCallback((ms: number, fn: () => void) => {
    const b = { id: 0, due: performance.now() + ms, fn }
    b.id = window.setTimeout(() => {
      beats.current = beats.current.filter((x) => x !== b)
      fn()
    }, ms)
    beats.current.push(b)
  }, [])
  /** Drop every beat still to come (a new step, or the learner taking over). */
  const dropBeats = React.useCallback(() => {
    for (const b of beats.current) window.clearTimeout(b.id)
    beats.current = []
    held.current = []
  }, [])
  /** Paused from the bar: the beats wait, so the scene doesn't move on under a paused voice. */
  const holdBeats = React.useCallback(() => {
    const now = performance.now()
    held.current = [...held.current, ...beats.current.map((b) => ({ left: Math.max(0, b.due - now), fn: b.fn }))]
    for (const b of beats.current) window.clearTimeout(b.id)
    beats.current = []
  }, [])
  const resumeBeats = React.useCallback(() => {
    const waiting = held.current
    held.current = []
    for (const h of waiting) beat(h.left, h.fn)
  }, [beat])
  /** Where the playback is, for a timer that fires later (the end card's framing). */
  const atEnd = React.useRef(false)

  /** Enter a step and act it out; the end card shows the last step's result. */
  const onStep = React.useCallback(
    (i: number) => {
      dropBeats()
      atEnd.current = i >= count
      const c = ctrl.current
      if (!c) return
      const n = Math.min(i, count - 1)
      // The end card: the finished part, framed whole (a narrow screen crops the last step's view).
      const frame = () => atEnd.current && viewer.current && void viewer.current.fit(viewer.current.content, { padding: 1.3 })
      // Played on from the last step to the end card: its result is already there.
      if (i >= count && entered.current === n) return frame()
      entered.current = n
      c.enter(n)
      // A step's beats keep pace with the playing speed; with reduced motion they land at once (the step's result).
      const after = (ms: number, fn: () => void) => beat(still ? 0 : ms / speed.current, fn)
      const at = (frac: number, fn: () => void) => after(frac * secondsRef.current(n) * 1000, fn)
      def.steps[n].show?.({ s: c.state, c, after, at })
      // Jumped straight to the end: once the last step has played its change (a plain timer: arriving at the end stops playing, and that mustn't hold it).
      if (i >= count) window.setTimeout(frame, still ? 0 : 1500)
    },
    [def, count, still, beat, dropBeats],
  )
  React.useEffect(() => () => beats.current.forEach((b) => window.clearTimeout(b.id)), [])

  /** The learner reaches in: the step's demo stops where it is (its later beats would undo what they do), and playing pauses. */
  const takeOver = dropBeats

  const pb = usePlayback({ count, hasEnd: true, seconds, onStep })
  const voiceAt = useStepAudio(pb, clips, muted)
  const { goTo, toggle, pause } = pb
  // A new speed mid-step: the beats still to come keep their place in the step (what was left of the wait plays faster or slower).
  React.useEffect(() => {
    const k = speed.current / pb.speed
    speed.current = pb.speed
    if (k === 1) return
    const now = performance.now()
    const pending = beats.current.map((b) => ({ left: Math.max(0, b.due - now) * k, fn: b.fn }))
    for (const b of beats.current) window.clearTimeout(b.id)
    beats.current = []
    for (const p of pending) beat(p.left, p.fn)
    held.current = held.current.map((h) => ({ ...h, left: h.left * k }))
  }, [pb.speed, beat])
  // Pausing holds the step's demo where it is; playing again picks it up.
  const wasPlaying = React.useRef(false)
  React.useEffect(() => {
    if (wasPlaying.current && !pb.playing) holdBeats()
    if (!wasPlaying.current && pb.playing) resumeBeats()
    wasPlaying.current = pb.playing
  }, [pb.playing, holdBeats, resumeBeats])
  const [started, setStarted] = React.useState(false)
  /** Not started yet: the big play button stands where the subtitles go. */
  const intro = !started && !pb.still && pb.step === 0 && !pb.playing

  const onReady = React.useCallback(
    (v: Viewer) => {
      viewer.current = v
      const c = def.create(v, (s) => setState(s))
      ctrl.current = c
      setController(c)
      setState(c.state)
      return () => {
        c.dispose()
        ctrl.current = null
        viewer.current = null
        setController(null)
      }
    },
    [def],
  )
  // Once the scene is there: the first step, acted out.
  React.useEffect(() => {
    if (controller) goTo(0)
  }, [controller, goTo])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest("input, textarea, select, [contenteditable], [role=slider], [role=radio], [role=tab]")) return
      if (e.key === " " && !el.closest("button, a")) {
        e.preventDefault()
        setStarted(true)
        toggle()
      }
      if (e.key === "ArrowRight") goTo(pb.step + 1)
      if (e.key === "ArrowLeft") goTo(pb.step - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [goTo, toggle, pb.step])

  const finish = () => {
    for (const c of def.codes) markDone(c)
    navigate(nextItem?.to ?? chapter?.to ?? learnPath.home)
  }

  const i = Math.min(pb.step, count - 1)
  const s = def.steps[i]
  const ctx: AnyCtx | null = state && controller ? { s: state, c: controller } : null

  return (
    <div className="flex h-[calc(100dvh-3rem)] flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <ContentsToggle />
        <IconButton label={chapter ? t(`返回「${chapter.title}」`, `Back to ${chapter.title}`) : t("返回学习", "Back to Learn")} onClick={() => navigate(chapter?.to ?? learnPath.home)}>
          <ArrowLeft />
        </IconButton>
        <span className="truncate text-body font-semibold">{def.title}</span>
        <span className="shrink-0 text-small text-faint-foreground max-sm:hidden">{t(`约 ${meta.minutes} 分钟`, `About ${meta.minutes} min`)}</span>
      </header>

      <div className="flex min-h-0 flex-1 max-lg:flex-col">
        <div
          className="relative min-h-0 min-w-0 flex-1 max-lg:h-[50dvh] max-lg:flex-none"
          // Reaching into the view (to orbit, to drag a point) pauses: the learner wants this step.
          onPointerDownCapture={(e) => {
            if ((e.target as HTMLElement).closest("[data-transport]")) return
            takeOver()
            pause()
          }}
        >
          {/* The triad by the view cube: the bottom edge is the subtitles' and the bar's. */}
          <Viewport className="absolute inset-0" onReady={onReady} triad={def.triad !== false} triadBesideCube>
            {ctx && def.overlay?.(ctx)}
            {intro && (
              <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center">
                <Button
                  variant="primary"
                  size="lg"
                  className="pointer-events-auto rounded-full px-5 shadow-popover"
                  onClick={() => {
                    setStarted(true)
                    pb.play()
                  }}
                >
                  <Play />
                  {t("播放：一步步建出来", "Play: build it step by step")}
                </Button>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col gap-2">
              {!intro && !pb.atEnd && <Caption key={i} pb={pb} text={s.say} clip={clips?.[i]} voiceAt={voiceAt} />}
              <div data-transport className="pointer-events-auto">
                <Transport
                  pb={{
                    ...pb,
                    toggle: () => {
                      setStarted(true)
                      toggle()
                    },
                  }}
                  steps={def.steps.map((x) => ({ title: x.title, label: x.label }))}
                  end={t("思路卡", "Idea card")}
                  voice={clips?.some(Boolean) ? { muted, onMuted: setMuted } : undefined}
                />
              </div>
            </div>
          </Viewport>
        </div>

        <aside className="w-[380px] shrink-0 overflow-y-auto border-l max-lg:min-h-0 max-lg:w-full max-lg:flex-1 max-lg:border-t max-lg:border-l-0" aria-label={t("这一步", "This step")}>
          {pb.atEnd ? (
            <div className="animate-fade-in px-5 py-5">
              <IdeaCard idea={def.idea!}>
                <div className="border-t pt-5">
                  <Button variant="primary" className="w-full" onClick={finish}>
                    {nextItem ? t("完成，下一节", "Done, next") : t("完成本课", "Finish the lesson")}
                    <ArrowRight />
                  </Button>
                  {def.next && (
                    <p className="mt-4 text-small text-muted-foreground">
                      {t("接着看", "Read next:")}{" "}
                      <Link to={def.next.to} className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                        {def.next.label}
                      </Link>
                      {t("：", ": ")}
                      {def.next.text}
                    </p>
                  )}
                  {practices.map((p) => (
                    <Link key={p.id} to={`/studio?practice=${p.id}`} className="mt-3 flex items-center gap-1.5 text-small text-muted-foreground hover:text-foreground [&_svg]:size-3.5">
                      <Hammer />
                      {t(`想自己动手：在工作台里做「${p.title}」`, `Want to build it yourself? “${p.title}” in the workbench`)}
                    </Link>
                  ))}
                </div>
              </IdeaCard>
            </div>
          ) : (
            <div key={i} className="animate-fade-in px-5 py-5">
              <div className="text-small tabular text-muted-foreground">{t(`第 ${i + 1} 步 / 共 ${count} 步`, `Step ${i + 1} of ${count}`)}</div>
              <h1 className="mt-1 text-title font-semibold">{s.title}</h1>
              {/* A narrow screen reads the words here (the subtitles over the view only follow the voice). */}
              {s.say && !followsVoice(pb, clips?.[i]) && <p className="mt-3 text-reading text-foreground lg:hidden">{s.say}</p>}

              {ctx && s.params && (
                <section aria-label={t("调一调", "Try the numbers")} className="mt-5 rounded-lg border p-3"
                  onPointerDownCapture={() => {
                    takeOver()
                    pause()
                  }}
                  onKeyDownCapture={() => {
                    takeOver()
                    pause()
                  }}
                >
                  <div className="flex items-center gap-1.5 text-small font-medium text-muted-foreground [&_svg]:size-3.5">
                    <SlidersHorizontal />
                    {t("调一调", "Try the numbers")}
                    <span className="ml-auto font-normal text-faint-foreground">{t("动一下就暂停", "Touching pauses")}</span>
                  </div>
                  {s.params(ctx)}
                </section>
              )}

              {s.body && (
                <section aria-label={t("多说两句", "More on this")} className="mt-5">
                  <h2 className="text-small font-medium text-muted-foreground">{t("多说两句", "More on this")}</h2>
                  <div className="mt-2 space-y-2 text-body text-foreground">{s.body}</div>
                </section>
              )}

              {(s.task || s.extra) && ctx && (
                <section aria-label={t("试一试", "Try it")} className="mt-5">
                  {pb.playing ? (
                    <p className="text-small text-faint-foreground">{t("暂停以后，这里有可以试一试的。", "Pause to try something here.")}</p>
                  ) : (
                    <>
                      {s.task && <TaskCard done={s.task.done(ctx.s)}>{s.task.label}</TaskCard>}
                      {s.extra?.(ctx)}
                    </>
                  )}
                </section>
              )}

              {s.note && <Note title={s.noteTitle}>{s.note}</Note>}
              {s.terms && (
                <div className="mt-6">
                  <div className="mb-2 text-small text-faint-foreground">{t("本步用到", "Used in this step")}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {s.terms.map((term) => (
                      <OpTerm key={term} id={term} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
