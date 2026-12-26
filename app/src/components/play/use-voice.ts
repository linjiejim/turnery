import * as React from "react"
import { locale } from "@/lib/i18n"
import { whenSettled } from "@/lib/prefetch"
import { isLoading } from "./step-clock"
import type { Playback } from "./use-playback"

/**
 * Narration for a played lesson or teardown (docs/dev/lesson-authoring.md): one
 * clip per step, the step's words spoken by MiniMax (scripts/voice/build.py writes them to
 * public/voice/<kind>/<id>/), in the page's language: manifest.zh.json or manifest.en.json.
 */
export type Clip = { url: string; duration: number }
type Clips = (Clip | null)[] | null | undefined

type Manifest = { clips: { text: string; file: string; duration: number }[] }

const base = `${import.meta.env.BASE_URL}voice`
const MUTED = "turnery:voice-muted"
/** Silence after a clip before the next step. */
export const AFTER_CLIP = 0.8

/**
 * The clips for these steps' words; undefined while their list loads, null without narration. A clip
 * whose words no longer match the step's is left out (its step falls back to reading time), so a stale
 * build never says something the page doesn't.
 */
export function useVoice(kind: "lesson" | "teardown", id: string, words: (string | undefined)[]): Clips {
  const [manifest, setManifest] = React.useState<{ id: string; m: Manifest | null } | null>(null)
  React.useEffect(() => {
    let alive = true
    fetch(`${base}/${kind}/${id}/manifest.${locale}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .catch(() => null)
      .then((m) => alive && setManifest({ id, m }))
    return () => {
      alive = false
    }
  }, [kind, id])
  const key = words.join("\u0000")
  return React.useMemo(() => {
    if (!manifest || manifest.id !== id) return undefined
    const { m } = manifest
    if (!m) return null
    return key.split("\u0000").map((w, i) => {
      const c = m.clips[i]
      return c && c.text === w ? { url: `${base}/${kind}/${id}/${c.file}`, duration: c.duration } : null
    })
  }, [manifest, id, kind, key])
}

/** Muted or not, remembered on this device. */
export function useMuted(): [boolean, (m: boolean) => void] {
  const [muted, setMuted] = React.useState(() => {
    try {
      return localStorage.getItem(MUTED) === "1"
    } catch {
      return false
    }
  })
  const set = React.useCallback((m: boolean) => {
    setMuted(m)
    try {
      localStorage.setItem(MUTED, m ? "1" : "0")
    } catch {
      /* private mode: for this page */
    }
  }, [])
  return [muted, set]
}

/**
 * Plays the step's clip while the playback plays, from where the step is; pauses with it, follows its
 * speed and jumps. The first step's clip loads once the page has settled, the next step's while this one
 * plays; a clip that still isn't there holds the clock (step-clock.ts), and one that comes after the clock gave
 * up on it joins in where the step is by then. Returns where in the step's clip the voice is (seconds; null when it
 * isn't playing it): the subtitles follow the voice itself, which a busy page's clock can fall behind.
 */
export function useStepAudio(pb: Playback, clips: Clips, muted: boolean): () => number | null {
  const audio = React.useRef<HTMLAudioElement | null>(null)
  const ahead = React.useRef<HTMLAudioElement | null>(null)
  const clip = clips && !pb.atEnd ? clips[pb.step] : null
  const next = clips && !pb.atEnd ? clips[pb.step + 1] : null
  const first = clips?.[0]
  const { playing, still, speed, epoch, elapsed, waitFor } = pb

  // Ready before the play button is pressed, on the element that will say it.
  React.useEffect(() => {
    if (!first || still || muted) return
    return whenSettled(() => {
      const a = (audio.current ??= new Audio())
      if (a.hasAttribute("src")) return
      a.preload = "auto"
      a.src = first.url
    })
  }, [first, still, muted])

  const listing = clips === undefined
  React.useEffect(() => waitFor(() => (listing ? !muted : audio.current !== null && isLoading(audio.current))), [waitFor, listing, muted])

  React.useEffect(() => {
    audio.current ??= new Audio()
    const a = audio.current
    if (!playing || !clip) {
      a.pause()
      return
    }
    // (Again after a failed download: the connection may be back.)
    if (a.getAttribute("src") !== clip.url || a.error) a.src = clip.url
    a.muted = muted
    const at = elapsed()
    // Past the clip's end (the pause after it): nothing to say until the next step.
    if (at >= clip.duration) {
      a.pause()
      return
    }
    a.currentTime = at
    a.playbackRate = speed
    void a.play().catch(() => {})
    const catchUp = () => {
      const now = elapsed()
      if (now >= clip.duration) a.pause()
      else if (now - a.currentTime > 0.3) a.currentTime = now
    }
    a.addEventListener("canplay", catchUp)
    return () => a.removeEventListener("canplay", catchUp)
    // `elapsed` reads the clock at this moment; it isn't a dependency (the clock moves every frame).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, clip, epoch])

  React.useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed
  }, [speed])
  React.useEffect(() => {
    if (audio.current) audio.current.muted = muted
  }, [muted])

  // The next step's clip, fetched while this one plays: once this one is here, as on a slow connection the two
  // would hold each other up.
  React.useEffect(() => {
    const a = audio.current
    if (!playing || !next || !a) return
    const load = () => {
      ahead.current ??= new Audio()
      if (ahead.current.getAttribute("src") === next.url) return
      ahead.current.preload = "auto"
      ahead.current.src = next.url
    }
    if (!clip || a.readyState === a.HAVE_ENOUGH_DATA) return load()
    a.addEventListener("canplaythrough", load, { once: true })
    return () => a.removeEventListener("canplaythrough", load)
  }, [playing, clip, next])

  React.useEffect(
    () => () => {
      audio.current?.pause()
      audio.current = null
    },
    [],
  )

  return React.useCallback(() => {
    const a = audio.current
    if (!a || !clip || a.getAttribute("src") !== clip.url) return null
    if (a.ended) return clip.duration
    // Nothing to play yet, or ever (still loading, failed): the clock leads.
    return a.paused || a.readyState < a.HAVE_FUTURE_DATA ? null : a.currentTime
  }, [clip])
}
