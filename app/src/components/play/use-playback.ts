import * as React from "react"
import { prefersReducedMotion } from "@/three/tween"
import { isEn } from "@/lib/i18n"

/**
 * The clock of a played lesson or teardown (docs/specs/2026-11-30-lesson-playback.md): which step is on
 * screen, whether it is playing, how far into the step, at what speed. Steps are 0…count-1; `count`
 * itself is the end (the 思路卡) when there is one. Playing moves on when a step's time is up and stops
 * at the end. With reduced motion there is no playing: the learner steps through.
 */
export type Playback = {
  step: number
  playing: boolean
  speed: number
  /** The end card follows the last step. */
  atEnd: boolean
  /** No playing (reduced motion). */
  still: boolean
  /** How far into the step, 0–1 (read every frame by the bar; not React state). */
  progress: () => number
  /** Seconds into the step (the narration follows it). */
  elapsed: () => number
  /** Bumped whenever the position jumps (a step entered, a drag along the bar): what follows the clock re-syncs. */
  epoch: number
  goTo: (step: number, frac?: number) => void
  /** Move within the step on screen without entering it again (dragging along its segment). */
  seek: (frac: number) => void
  play: () => void
  pause: () => void
  /** Paused because the learner reached in (a parameter, a handle in the scene): the view says so and offers to go on. */
  interrupted: boolean
  /** Pause for the learner reaching in; it counts as an interruption only when it was playing. */
  interrupt: () => void
  toggle: () => void
  setSpeed: (s: number) => void
}

/** How long a step stays on screen at 1×: enough to read its words, 5–10 s. */
export function readingSeconds(text: string | undefined) {
  const n = (text ?? "").length
  return Math.min(10, Math.max(5, 2.5 + n * (isEn ? 0.05 : 0.12)))
}

export function usePlayback({
  count,
  hasEnd,
  seconds,
  onStep,
  reach,
  initial = 0,
}: {
  count: number
  hasEnd: boolean
  seconds: (step: number) => number
  onStep: (step: number) => void
  /** Playing stops after this step (a teardown whose parameters fail there). */
  reach?: number
  /** The step shown first (a teardown opens on its finished part). */
  initial?: number
}): Playback {
  const [still] = React.useState(prefersReducedMotion)
  const [step, setStep] = React.useState(initial)
  const [playing, setPlaying] = React.useState(false)
  const [speed, setSpeed] = React.useState(1)
  const [epoch, setEpoch] = React.useState(0)
  const [interrupted, setInterrupted] = React.useState(false)
  const live = React.useRef(false)
  React.useLayoutEffect(() => {
    live.current = playing
  })
  // Opening on a later step: it has been seen, so playing from there moves straight on.
  const elapsed = React.useRef(initial > 0 ? Infinity : 0)
  /** The step as of the last jump, for a play that follows a goTo in the same event (the state isn't there yet). */
  const at = React.useRef(initial)
  const last = hasEnd ? count : count - 1
  const fns = React.useRef({ seconds, onStep })
  React.useLayoutEffect(() => {
    fns.current = { seconds, onStep }
  })

  const goTo = React.useCallback(
    (i: number, frac = 0) => {
      const n = Math.max(0, Math.min(last, i))
      const dur = n < count ? fns.current.seconds(n) : 1
      elapsed.current = frac * dur
      // Always (re)enters the step: picking the step on screen plays its change again.
      at.current = n
      setInterrupted(false)
      setStep(n)
      setEpoch((e) => e + 1)
      fns.current.onStep(n)
      if (n >= count) setPlaying(false)
    },
    [last, count],
  )

  // Every frame while playing: add the time, move on when the step's is up.
  React.useEffect(() => {
    if (!playing) return
    const loop = { id: 0, at: performance.now() }
    const tick = (now: number) => {
      // Real time, even when frames are few (a heavy scene, software rendering); a long gap (the tab was hidden) counts as half a second.
      const dt = Math.min(0.5, (now - loop.at) / 1000)
      loop.at = now
      elapsed.current += dt * speed
      if (elapsed.current >= fns.current.seconds(step)) {
        if ((step + 1 < count || hasEnd) && (reach === undefined || step + 1 <= reach)) goTo(step + 1)
        else setPlaying(false)
        return
      }
      loop.id = requestAnimationFrame(tick)
    }
    loop.id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(loop.id)
  }, [playing, speed, step, count, hasEnd, goTo, reach])

  const play = React.useCallback(() => {
    if (still) return
    // From the end card: from the top. At a step's start (just entered, or finished): enter it again, so
    // its change plays with the voice (entering it while paused acted it out already, without a word).
    // Paused partway through a step: on from there.
    const n = at.current
    if (n >= count) goTo(0)
    else if (elapsed.current >= fns.current.seconds(n) || elapsed.current < 0.05) goTo(n)
    setInterrupted(false)
    setPlaying(true)
  }, [still, count, goTo])
  const pause = React.useCallback(() => setPlaying(false), [])
  const interrupt = React.useCallback(() => {
    if (live.current) setInterrupted(true)
    setPlaying(false)
  }, [])
  const toggle = React.useCallback(() => (playing ? pause() : play()), [playing, pause, play])

  return {
    step,
    playing,
    speed,
    atEnd: step >= count,
    still,
    progress: () => (step >= count ? 1 : Math.min(1, elapsed.current / fns.current.seconds(step))),
    elapsed: () => elapsed.current,
    epoch,
    goTo,
    seek: (frac: number) => {
      if (step >= count) return
      elapsed.current = Math.max(0, Math.min(1, frac)) * fns.current.seconds(step)
      setEpoch((e) => e + 1)
    },
    play,
    pause,
    interrupted,
    interrupt,
    toggle,
    setSpeed,
  }
}
