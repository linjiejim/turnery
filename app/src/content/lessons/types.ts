import type * as React from "react"
import type { Idea } from "@/components/play/idea-card"
import type { OpId } from "@/content/ops"
import type { Viewer } from "@/three/viewer"

/**
 * A lesson is data plus a scene controller.
 *
 * - The controller owns the 3D scene and the lesson state. `enter(step)`
 *   brings the scene to that step's starting point (so learners can jump
 *   around) and sets the key viewpoint; actions mutate state and emit it.
 * - Steps hold the words, the change to act out, the parameters to turn,
 *   and an optional task (judged from state).
 *
 * Lessons are played like a film you can stop (docs/specs/2026-11-30-lesson-playback.md): each step
 * enters at its starting point, `show` acts out its change, `say` is narrated and subtitled, `params`
 * can be turned at any time (touching them pauses), the task and `extra` are an optional 「试一试」
 * while paused, and an `idea` card ends the lesson. One idea per step, a key view per step,
 * predict-then-reveal where useful.
 */
export interface LessonController<S> {
  state: S
  enter(step: number): void
  dispose(): void
}

export type StepCtx<S, C> = { s: S; c: C }

/**
 * What `show` gets: the state, the controller, and timers cancelled when the step changes or the learner
 * takes over. `at(0.4, fn)` runs when 40% of the step has played, which keeps a beat near the words that
 * name it whether the step is narrated (its clip's length) or read (reading time); `after(ms, fn)` for a
 * fixed delay. Both follow the playing speed.
 */
export type ShowCtx<S, C> = StepCtx<S, C> & { after: (ms: number, fn: () => void) => void; at: (frac: number, fn: () => void) => void }

export type StepDef<S, C> = {
  title: string
  /**
   * The step's key term under its segment of the play bar, 2–4 字 / one or two words (the operation or
   * idea it is about: 「约束」「拉伸」「拔模」). Falls back to the title.
   */
  label?: string
  /**
   * One or two sentences, what this step does and why (not which button to press). Spoken by the
   * narration and shown as subtitles over the play bar, a sentence at a time.
   */
  say: string
  /** Act the step out to its result, after `enter(step)` brought it to its start. */
  show?: (ctx: ShowCtx<S, C>) => void
  /** At least this many seconds on screen at 1× (default: the narration's length, else reading time). */
  seconds?: number
  /** The step's key parameters (sliders, choices); touching them pauses. */
  params?: (ctx: StepCtx<S, C>) => React.ReactNode
  /** The longer explanation (step-by-step lessons; in played ones, the knowledge beside the view under 「多说两句」). */
  body?: React.ReactNode
  task?: { label: React.ReactNode; done: (s: S) => boolean }
  extra?: (ctx: StepCtx<S, C>) => React.ReactNode
  note?: React.ReactNode
  noteTitle?: string
  terms?: OpId[]
}

export type LessonDef<S = unknown, C extends LessonController<S> = LessonController<S>> = {
  id: string
  /** Curriculum lesson ids this lesson covers. */
  codes: string[]
  title: string
  create: (v: Viewer, emit: (s: S) => void) => C
  steps: StepDef<S, C>[]
  takeaways: string[]
  /** 思路卡: the order to build it in, how to ask an agent for it, what to check in what comes back. */
  idea: Idea
  next?: { to: string; label: string; text: string }
  /** Floating overlay in the viewport (mode chips, mini feature tree…). */
  overlay?: (ctx: StepCtx<S, C>) => React.ReactNode
  /** Hide the viewer's corner triad (for lessons that draw their own axes frame). */
  triad?: false
}

export type LessonMeta = {
  id: string
  codes: string[]
  title: string
  track: "T0" | "T1" | "T2" | "T3" | "T4" | "T5" | "T6"
  minutes: number
  gist: string
  load: () => Promise<{ default: LessonDef<any, any> }> // eslint-disable-line @typescript-eslint/no-explicit-any
}
