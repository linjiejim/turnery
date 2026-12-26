/**
 * The time into a played step (docs/dev/lesson-authoring.md). A step lasts as long as its narration, so while
 * the narration is still loading the clock stands still: otherwise the step would be over before its words
 * are. Only so long, though: past the limit it goes on by time, and the subtitles carry the words.
 */
export type StepClock = {
  /** Seconds into the step, at 1×. */
  elapsed: number
  /** Seconds waited for the narration since it last had something to play. */
  waited: number
}

/** The longest the clock waits for the narration to load, in seconds. */
export const WAIT_LIMIT = 8

/**
 * One frame of playing: `dt` seconds later, at this speed. True when it was spent waiting for the
 * narration. The limit starts afresh once there is something to hear; until then it stays used up, so
 * with no connection only one step waits, not every one after it too.
 */
export function tick(clock: StepClock, dt: number, speed: number, loading: boolean): boolean {
  if (!loading) clock.waited = 0
  else if (clock.waited < WAIT_LIMIT) {
    clock.waited += dt
    return true
  }
  clock.elapsed += dt * speed
  return false
}

/**
 * Whether a clip that should be heard has nothing to play yet: not started, or run dry on the way. Not one that is
 * paused (or that the browser refused to play), muted, or failed: there is nothing to wait for.
 */
export function isLoading(a: Pick<HTMLMediaElement, "paused" | "ended" | "muted" | "error" | "readyState">): boolean {
  return !a.paused && !a.ended && !a.muted && !a.error && a.readyState < HAVE_FUTURE_DATA
}

/** HTMLMediaElement.HAVE_FUTURE_DATA: enough to go on playing. */
const HAVE_FUTURE_DATA = 3
