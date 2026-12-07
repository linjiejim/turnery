import { Monitor } from "lucide-react"
import { useNavigate } from "react-router"
import { Button } from "@/components/ui/button"
import { notify } from "@/components/ui/toast"
import { Tooltip } from "@/components/ui/tooltip"
import { t } from "@/lib/i18n"

/**
 * The workbench's way to the desktop app, for what the site doesn't do: an agent on the person's own
 * computer (Claude Code, Codex, Cursor) changing the model over MCP while they watch. The site has no
 * server and the app no link scheme, so the hand-over is a file: the open part or assembly as a
 * .turnery package, which the app opens as a new project on a double-click.
 */
export function OpenInDesktop({ name, download }: { name: string | null; download: () => Promise<boolean> }) {
  const navigate = useNavigate()
  const getApp = { label: t("下载桌面版", "Get the app"), onClick: () => navigate("/desktop") }
  const open = async () => {
    if (!name) return navigate("/desktop")
    if (!(await download())) return
    notify.info(
      t(`已下载「${name}.turnery」，双击它就在桌面版里打开。`, `Downloaded “${name}.turnery”: double-click it to open it in the desktop app.`),
      { action: getApp },
    )
  }
  return (
    <Tooltip
      side="bottom"
      content={t(
        "在 Turnery 桌面版里打开这个项目：本机的 Claude Code、Codex、Cursor 等 agent 可以通过 MCP 直接改它，你在窗口里看着。",
        "Open this project in the Turnery desktop app, where agents on your computer such as Claude Code, Codex or Cursor change it over MCP while you watch.",
      )}
    >
      <Button size="sm" variant="secondary" className="max-md:px-2" onClick={() => void open()}>
        <Monitor />
        <span className="max-md:sr-only">{t("在桌面版打开", "Open in desktop app")}</span>
      </Button>
    </Tooltip>
  )
}
