import { describe, expect, test } from "vitest"
import { isLoading, tick, WAIT_LIMIT, type StepClock } from "@/components/play/step-clock"

/** The clock of a played step waits for its narration (docs/dev/lesson-authoring.md). */
const FRAME = 1 / 60
const start = (): StepClock => ({ elapsed: 0, waited: 0 })

/** Play for so many seconds; `loading` is asked every frame, as in usePlayback. Returns the seconds spent waiting. */
function run(clock: StepClock, seconds: number, loading: (t: number) => boolean, speed = 1) {
  let waited = 0
  for (let i = 0; i < Math.round(seconds / FRAME); i++) if (tick(clock, FRAME, speed, loading(i * FRAME))) waited += FRAME
  return waited
}

describe("the step's clock and its narration", () => {
  test("a clip that is there: the clock runs, at the playing speed", () => {
    const c = start()
    expect(run(c, 3, () => false)).toBe(0)
    expect(c.elapsed).toBeCloseTo(3)
    run(c, 1, () => false, 2)
    expect(c.elapsed).toBeCloseTo(5)
  })

  test("a clip 5 s late: the clock stands still until it comes, then the step has its whole time", () => {
    const c = start()
    expect(run(c, 5, () => true)).toBeCloseTo(5)
    expect(c.elapsed).toBe(0)
    run(c, 2, () => false)
    expect(c.elapsed).toBeCloseTo(2)
  })

  test("the wait is in real seconds, whatever the speed", () => {
    const c = start()
    expect(run(c, WAIT_LIMIT + 1, () => true, 2)).toBeCloseTo(WAIT_LIMIT, 1)
    expect(c.elapsed).toBeCloseTo(2, 1)
  })

  test("a clip that never comes: given up after the limit, and the next steps don't wait again", () => {
    const c = start()
    expect(run(c, 20, () => true)).toBeCloseTo(WAIT_LIMIT, 1)
    expect(c.elapsed).toBeCloseTo(20 - WAIT_LIMIT, 1)
    // The next step, entered by itself: usePlayback only puts the time back.
    c.elapsed = 0
    expect(run(c, 5, () => true)).toBe(0)
    expect(c.elapsed).toBeCloseTo(5)
  })

  test("once a clip is heard, the next one is worth a wait again", () => {
    const c = start()
    run(c, 20, () => true)
    run(c, 1, () => false)
    expect(run(c, 3, () => true)).toBeCloseTo(3)
  })

  test("running dry partway: the clock stops with the voice and goes on with it", () => {
    const c = start()
    expect(run(c, 10, (t) => t >= 4 && t < 6)).toBeCloseTo(2, 1)
    expect(c.elapsed).toBeCloseTo(8, 1)
  })

  test("going to another step while waiting: a full wait from there", () => {
    const c = start()
    run(c, 6, () => true)
    // What goTo and play do.
    Object.assign(c, { elapsed: 0, waited: 0 })
    expect(run(c, 5, () => true)).toBeCloseTo(5)
  })
})

describe("what counts as loading", () => {
  const clip = { paused: false, ended: false, muted: false, error: null, readyState: 0 }
  test("asked to play and nothing to play yet", () => {
    expect(isLoading(clip)).toBe(true)
    expect(isLoading({ ...clip, readyState: 2 })).toBe(true)
    expect(isLoading({ ...clip, readyState: 3 })).toBe(false)
  })
  test("not while paused, muted, over, refused or failed", () => {
    // A browser that refuses to play leaves the element paused.
    expect(isLoading({ ...clip, paused: true })).toBe(false)
    expect(isLoading({ ...clip, muted: true })).toBe(false)
    expect(isLoading({ ...clip, ended: true })).toBe(false)
    expect(isLoading({ ...clip, error: { code: 4 } as MediaError })).toBe(false)
  })
})
