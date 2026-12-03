import * as React from "react"
import { cn } from "@/lib/utils"
import { isEn } from "@/lib/i18n"
import { cueAt, cues, followsVoice } from "./cues"
import type { Playback } from "./use-playback"
import type { Clip } from "./use-voice"

/**
 * The step's words over the play bar, like subtitles (docs/specs/2026-11-30-lesson-playback.md → 字幕).
 * Playing with narration: the line being said, following the voice. Paused, stepping by hand, or with
 * nothing to follow (muted, or a clip not built yet): the step's words whole, to read; on a narrow screen
 * those go below the view instead (`followsVoice` tells the page when), where they don't cover it.
 */
export function Caption({
  pb,
  text,
  clip,
  voiceAt,
  className,
}: {
  pb: Playback
  text?: string
  clip?: Clip | null
  /** Where the voice is in this step's clip (null while it isn't playing): followed over the clock. */
  voiceAt?: () => number | null
  className?: string
}) {
  const lines = React.useMemo(() => (text ? cues(text, isEn) : []), [text])
  const follow = followsVoice(pb, clip)
  const [n, setN] = React.useState(0)
  const time = React.useRef<() => number>(() => 0)
  React.useLayoutEffect(() => {
    time.current = () => voiceAt?.() ?? pb.elapsed()
  })

  // The line under the voice. Within a step it only moves on (the clock and a voice still loading can
  // disagree for a moment); a jump along the bar (a new epoch) starts over.
  React.useEffect(() => {
    if (!follow || !clip) return
    const loop = { id: 0, n: 0 }
    const tick = () => {
      loop.n = Math.max(loop.n, cueAt(lines, time.current() / clip.duration))
      setN(loop.n)
      loop.id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(loop.id)
  }, [follow, clip, lines, pb.epoch])

  if (!text) return null
  return (
    <div className={cn("pointer-events-none flex justify-center", className)}>
      <p className="sr-only">{text}</p>
      <div aria-hidden data-caption className={cn("max-w-160 rounded-lg bg-popover/90 px-3 py-1.5 text-center text-body text-balance text-foreground shadow-popover backdrop-blur-sm max-sm:text-small", !follow && "max-lg:hidden")}>
        {follow ? (
          <span key={n} className="block animate-fade-in">
            {lines[Math.min(n, lines.length - 1)]}
          </span>
        ) : (
          text
        )}
      </div>
    </div>
  )
}
