import * as React from "react"
import { Play, Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useViewer } from "@/components/viewer-context"
import { t } from "@/lib/i18n"
import type { Playback } from "./use-playback"

/**
 * Inside a playing view's Viewport: lets the learner take the camera (the steps stop turning it) and shows the way
 * back to the views the steps turn to.
 */
export function CameraHeld() {
  const viewer = useViewer()
  React.useEffect(() => viewer?.yieldToUser(), [viewer])
  const held = React.useSyncExternalStore(
    React.useCallback((changed: () => void) => viewer?.onHold(changed) ?? (() => {}), [viewer]),
    () => viewer?.held ?? false,
  )
  if (!held || !viewer) return null
  return (
    <div data-transport className="absolute left-1/2 top-3 z-[2] flex -translate-x-1/2 animate-fade-in items-center gap-1 rounded-full border bg-popover py-0.5 pl-3 pr-0.5 text-small shadow-popover">
      <span className="whitespace-nowrap text-muted-foreground">{t("视角由你控制", "You have the camera")}</span>
      <Button size="sm" variant="ghost" className="rounded-full" onClick={() => void viewer.release()}>
        <Undo2 />
        {t("回到推荐视角", "Back to the step’s view")}
      </Button>
    </div>
  )
}

/** Above the subtitles: playing stopped because the learner reached in; say so, and how to go on. */
export function PausedHint({ pb, onPlay }: { pb: Playback; onPlay: () => void }) {
  if (!pb.interrupted || pb.playing || pb.atEnd) return null
  return (
    <div data-transport className="pointer-events-auto mx-auto flex animate-fade-in items-center gap-1 rounded-full border bg-popover py-0.5 pl-3 pr-0.5 text-small shadow-popover">
      <span className="whitespace-nowrap text-muted-foreground">{t("已暂停，你在试这一步", "Paused while you try this step")}</span>
      <Button size="sm" variant="ghost" className="rounded-full" onClick={onPlay}>
        <Play />
        {t("继续播放", "Keep playing")}
        <kbd className="text-caption text-faint-foreground">{t("空格", "Space")}</kbd>
      </Button>
    </div>
  )
}
