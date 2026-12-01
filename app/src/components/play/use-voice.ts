import * as React from "react"
import { isEn } from "@/lib/i18n"
import type { Playback } from "./use-playback"

/**
 * Narration for a played lesson or teardown (docs/specs/2026-11-30-lesson-playback.md → 配音): one
 * clip per step, the step's words spoken by MiniMax (scripts/voice/build.py writes them to
 * public/voice/<kind>/<id>/). Chinese only for now; English pages play without a voice.
 */
export type Clip = { url: string; duration: number }

type Manifest = { clips: { text: string; file: string; duration: number }[] }

const base = `${import.meta.env.BASE_URL}voice`
const MUTED = "turnery:voice-muted"
/** Silence after a clip before the next step. */
export const AFTER_CLIP = 0.8

/**
 * The clips for these steps' words, or null while loading, without narration, or in English. A clip
 * whose words no longer match the step's is left out (its step falls back to reading time), so a stale
 * build never says something the page doesn't.
 */
export function useVoice(kind: "lesson" | "teardown", id: string, words: (string | undefined)[]): (Clip | null)[] | null {
  const [manifest, setManifest] = React.useState<{ id: string; m: Manifest } | null>(null)
  React.useEffect(() => {
    if (isEn) return
    let alive = true
    fetch(`${base}/${kind}/${id}/manifest.zh.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null))
      .then((m) => alive && m && setManifest({ id, m }))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [kind, id])
  const key = words.join("\u0000")
  return React.useMemo(() => {
    if (!manifest || manifest.id !== id) return null
    return key.split("\u0000").map((w, i) => {
      const c = manifest.m.clips[i]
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
 * speed and jumps, and loads the next step's clip ahead. Returns where in the step's clip the voice is
 * (seconds; null when it isn't playing it): the subtitles follow the voice itself, which a busy page's
 * clock can fall behind.
 */
export function useStepAudio(pb: Playback, clips: (Clip | null)[] | null, muted: boolean): () => number | null {
  const audio = React.useRef<HTMLAudioElement | null>(null)
  const ahead = React.useRef<HTMLAudioElement | null>(null)
  const clip = clips && !pb.atEnd ? clips[pb.step] : null
  const next = clips && !pb.atEnd ? clips[pb.step + 1] : null
  const { playing, speed, epoch, elapsed } = pb

  React.useEffect(() => {
    audio.current ??= new Audio()
    const a = audio.current
    if (!playing || !clip) {
      a.pause()
      return
    }
    if (a.getAttribute("src") !== clip.url) a.src = clip.url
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
    // `elapsed` reads the clock at this moment; it isn't a dependency (the clock moves every frame).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, clip, epoch])

  React.useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed
  }, [speed])
  React.useEffect(() => {
    if (audio.current) audio.current.muted = muted
  }, [muted])

  // The next step's clip, fetched while this one plays.
  React.useEffect(() => {
    if (!playing || !next) return
    ahead.current ??= new Audio()
    if (ahead.current.getAttribute("src") !== next.url) {
      ahead.current.preload = "auto"
      ahead.current.src = next.url
    }
  }, [playing, next])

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
    return a.paused ? null : a.currentTime
  }, [clip])
}
