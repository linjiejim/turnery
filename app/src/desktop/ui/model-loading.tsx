import * as React from "react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { t } from "@/lib/i18n"
import type { LoadState } from "../core/protocol"

/** An edit that builds faster than this never shows the card: the model just changes. */
const REBUILD_QUIET_MS = 400

const STAGES = { prepare: t("准备零件", "Preparing parts"), build: t("组装模型", "Assembling the model"), mesh: t("生成视图", "Building the view"), checks: t("检查装配", "Checking the assembly") }

/**
 * A slim card at the top of the viewport while the worker is busy: the model stays in view and can be orbited.
 * `onCancel`: opening the part can be stopped (the window is free at once; opening another part does it too).
 * An edit being built (`load.rebuild`) keeps the last model in view and says so; a quick one shows nothing.
 */
export function ModelLoading({ load, visible, onCancel }: { load: LoadState; visible: boolean; onCancel?: () => void }) {
  const [mountedAt] = React.useState(Date.now)
  const [now, setNow] = React.useState(Date.now)
  const [due, setDue] = React.useState(false)
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [load.startedAt])
  React.useEffect(() => {
    if (due) return
    const timer = window.setTimeout(() => setDue(true), load.rebuild ? REBUILD_QUIET_MS : 150)
    return () => window.clearTimeout(timer)
  }, [due, load.rebuild])
  if (!due) return null
  const p = load.progress
  const title = load.rebuild
    ? t("正在重建", "Rebuilding")
    : visible && load.startedAt
      ? t("正在恢复精确几何", "Restoring exact geometry")
      : !load.startedAt
        ? t("正在显示模型", "Showing the model")
        : p
          ? STAGES[p.stage]
          : t("正在打开模型", "Opening the model")
  const elapsed = Math.max(0, Math.floor((now - (load.startedAt || mountedAt)) / 1000))
  const determinate = p && p.total > 0
  const what = determinate ? (p.label ?? load.name) : load.name
  return (
    <div role="status" aria-live="polite" aria-atomic="true" data-testid="model-loading" title={visible && !load.rebuild ? t("预览已显示，可旋转、选件和隔离；标注与测量等精确几何就绪后可用。", "Preview shown: you can orbit, select and isolate parts. Notes and measuring work once the exact geometry is ready.") : undefined} className="pointer-events-auto w-80 max-w-full rounded-lg border bg-background/95 px-3 py-2 shadow-popover">
      {/* Title, then what it's on (cut short, never pushing the card wider), a rule, the time. */}
      <div className="flex min-w-0 items-center gap-2 text-body">
        <Spinner className="shrink-0" />
        <span className="max-w-[60%] min-w-0 truncate font-medium">{title}</span>
        <span className="min-w-0 flex-1 truncate text-caption text-muted-foreground" title={what}>
          {what}
        </span>
        <span aria-hidden className="h-3 w-px shrink-0 bg-border" />
        <span className="shrink-0 font-mono text-caption text-muted-foreground tabular-nums">{t(`${elapsed} 秒`, `${elapsed} s`)}</span>
      </div>
      {(determinate || onCancel) && (
        // Too narrow for all three: the button goes to its own line instead of out of the card.
        <div className="mt-2 flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {determinate ? <Progress value={p.completed} max={p.total} aria-label={title} className="min-w-16 flex-1" /> : <span className="flex-1" />}
          {determinate && (
            <span className="shrink-0 font-mono text-caption text-muted-foreground tabular-nums">
              {p.completed} / {p.total}
            </span>
          )}
          {onCancel && (
            <Button size="sm" variant="ghost" className="-my-1 -mr-1.5 shrink-0" onClick={onCancel} data-testid="cancel-load">
              {t("取消加载", "Cancel loading")}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
