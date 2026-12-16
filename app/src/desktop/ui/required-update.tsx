import * as React from "react"
import { ExternalLink, RotateCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Callout } from "@/components/ui/callout"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { byLocale, t } from "@/lib/i18n"
import { turnery } from "../bridge"
import type { UpdateStatus } from "../core/protocol"

/** Where every version is downloaded by hand. */
const LATEST_URL = "https://github.com/linjiejim/turnery/releases/latest"

const keep = (e: Event) => e.preventDefault()

/**
 * The latest release requires this version to update (a security hole, a bug that damages files): over
 * everything, and it can't be closed. It says why, shows the download, then offers 重启以更新; a download
 * that failed can be tried again, or the new version downloaded by hand. Meanwhile the agents' tools are
 * stopped in the main process (main.ts `stoppedForUpdate`).
 */
export function RequiredUpdateDialog() {
  const status = useUpdateStatus()
  // The status a button was clicked in: busy until the next one comes (the main process sends a new object each time).
  const [clickedIn, setClickedIn] = React.useState<UpdateStatus | null>(null)
  const required = status.required
  if (!required) return null

  const busy = clickedIn === status
  const mine = turnery.version
  const why = required.why ? byLocale(required.why.zh, required.why.en) : ""
  const restart = () => {
    setClickedIn(status)
    // Ready: quit, install, start the new version. Failed: nothing downloaded, so this downloads again.
    void turnery.restartToUpdate().catch(() => setClickedIn(null))
  }
  return (
    <Dialog open>
      <DialogContent size="md" className="h-[23rem]" hideClose onEscapeKeyDown={keep} onPointerDownOutside={keep} onInteractOutside={keep}>
        <DialogHeader
          title={t("Turnery 需要更新", "Turnery needs an update")}
          description={
            mine
              ? t(`这个版本（${mine}）有问题，${required.minimum} 之前的版本都要先更新才能再用。`, `This version (${mine}) has a problem: versions before ${required.minimum} must update before they can be used again.`)
              : t(`${required.minimum} 之前的版本都要先更新才能再用。`, `Versions before ${required.minimum} must update before they can be used again.`)
          }
        />
        <DialogBody className="space-y-4 pb-1">
          {why && (
            <Callout tone="warning">
              <p className="whitespace-pre-line">{why}</p>
            </Callout>
          )}
          <p className="text-body text-muted-foreground">
            {t("更新之前，agent 的工具都已停用，不会再改你的文件。", "Until then, agent tools are stopped and won’t change your files.")}
          </p>
          <Progressing status={status} />
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => void window.open(LATEST_URL, "_blank", "noopener")}>
            <ExternalLink />
            {t("从网页下载", "Download from the web")}
          </Button>
          {status.phase === "failed" ? (
            <Button variant="primary" loading={busy} onClick={restart}>
              <RotateCw />
              {t("重新下载", "Download again")}
            </Button>
          ) : (
            <Button variant="primary" disabled={status.phase !== "ready"} loading={busy} onClick={restart}>
              <RotateCw />
              {t("重启以更新", "Restart to update")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Where the download is: under way (with a share when it is known), done, or failed and why. */
function Progressing({ status }: { status: UpdateStatus }) {
  if (status.phase === "ready")
    return <p className="text-body">{t(`${status.version} 已下载好，重启后就是新版本。`, `${status.version} is downloaded. Restart to use it.`)}</p>
  if (status.phase === "failed")
    return (
      <Callout tone="danger">
        {t(`没能更新到 ${status.version}：${status.error}`, `Couldn’t update to ${status.version}: ${status.error}`)}
      </Callout>
    )
  if (status.phase === "downloading") {
    const label = t(`正在下载 ${status.version}`, `Downloading ${status.version}`)
    // Until the download's share is known (team-signed copies learn it once Squirrel's file appears): no bar that pretends to know.
    if (status.percent === null)
      return (
        <p className="flex items-center gap-2 text-body">
          <Spinner />
          {label}…
        </p>
      )
    return (
      <div className="space-y-1.5">
        <p className="flex justify-between text-body">
          <span id="required-update-progress">{label}</span>
          <span className="tabular text-muted-foreground">{status.percent}%</span>
        </p>
        <Progress value={status.percent} aria-labelledby="required-update-progress" />
      </div>
    )
  }
  return (
    <p className="flex items-center gap-2 text-body">
      <Spinner />
      {t("正在准备下载…", "Getting the download ready…")}
    </p>
  )
}

function useUpdateStatus() {
  const [status, setStatus] = React.useState<UpdateStatus>({ phase: "idle" })
  React.useEffect(() => {
    let alive = true
    const off = turnery.onUpdate(setStatus)
    void turnery.update().then((s) => alive && setStatus(s))
    return () => {
      alive = false
      off()
    }
  }, [])
  return status
}
