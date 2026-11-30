/**
 * A step's words as subtitle lines (docs/specs/2026-11-30-lesson-playback.md → 字幕): sentences, and a
 * sentence too long for one line again at its commas. Timed along the narration by length, with a
 * pause at each break, the way MiniMax reads it.
 */
import type { Playback } from "./use-playback"
import type { Clip } from "./use-voice"

const ENDS = "。！？；"
const ENDS_EN = ".!?;"
const CLOSERS = "”’」』）)\"'"
const BREAKS = "，、：—"
const BREAKS_EN = ",:"

/** Split after sentence ends; an English full stop only before a space or the end (not 3.5). */
function sentences(text: string): string[] {
  const out: string[] = []
  let cur = ""
  let ended = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ended && !CLOSERS.includes(ch)) {
      if (cur.trim()) out.push(cur.trim())
      cur = ""
      ended = false
    }
    cur += ch
    const next = text[i + 1]
    if (ENDS.includes(ch) || (ENDS_EN.includes(ch) && (next === undefined || /\s/.test(next) || CLOSERS.includes(next)))) ended = true
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** A long sentence at its commas, as few lines as fit `max` (a clause longer than that stays whole). */
function clauses(sentence: string, max: number): string[] {
  if (sentence.length <= max) return [sentence]
  const parts: string[] = []
  let cur = ""
  for (let i = 0; i < sentence.length; i++) {
    const ch = sentence[i]
    cur += ch
    const next = sentence[i + 1]
    if (BREAKS.includes(ch) || (BREAKS_EN.includes(ch) && next === " ")) {
      parts.push(cur)
      cur = ""
    }
  }
  if (cur) parts.push(cur)
  const out: string[] = []
  let line = ""
  for (const p of parts) {
    if (line && (line + p).trim().length > max) {
      out.push(line.trim())
      line = ""
    }
    line += p
  }
  if (line.trim()) out.push(line.trim())
  return out
}

/** The subtitle lines of a step's words: 30 字 or about 90 letters at most where a comma allows. */
export function cues(text: string, en = false): string[] {
  const max = en ? 90 : 30
  return sentences(text).flatMap((s) => clauses(s, max))
}

/** Which line is being said `frac` of the way through the clip (0–1). */
export function cueAt(lines: string[], frac: number): number {
  if (lines.length <= 1) return 0
  // A line's share: its length, and the pause after it.
  const w = lines.map((l) => l.length + 4)
  const total = w.reduce((a, b) => a + b, 0)
  let at = Math.max(0, Math.min(1, frac)) * total
  for (const [i, x] of w.entries()) {
    if (at < x) return i
    at -= x
  }
  return lines.length - 1
}

/** The subtitles follow the voice line by line (otherwise they hold the step's words whole). */
export const followsVoice = (pb: Pick<Playback, "playing">, clip?: Clip | null) => Boolean(pb.playing && clip)
