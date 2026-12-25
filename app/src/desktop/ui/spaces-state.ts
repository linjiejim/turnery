// Shared spaces (#175), what the window shares outside the dialogs in spaces.tsx: opening the spaces dialog
// from anywhere, and the account and spaces on this machine.
import * as React from "react"
import { turnery } from "../bridge"
import { useConfirm } from "@/components/ui/confirm-dialog"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import type { ProjectHere, SpaceAdd, SpaceHere, SpacesState } from "../core/protocol"
import { ago } from "./words"

/** The window event that opens the spaces dialog (SpacesHost listens). */
export const OPEN_SPACES = "turnery:open-spaces"
/** Bring the chat to the front (something was just handed to the agent there). */
export const SHOW_CHAT = "turnery:show-chat"
export type SpacesMode = "manage" | "upload"

/** Open the spaces dialog from anywhere: the settings, the File menu, the start page. */
export function openSpaces(mode: SpacesMode = "manage") {
  window.dispatchEvent(new CustomEvent(OPEN_SPACES, { detail: mode }))
}

/** The account and the spaces on this machine, kept current (null: not in the desktop app, or not read yet). */
export function useSpaces(): SpacesState | null {
  const [state, setState] = React.useState<SpacesState | null>(null)
  React.useEffect(() => {
    const b = turnery.spaces
    if (!b) return
    let alive = true
    void b
      .state()
      .then((s) => alive && setState(s))
      .catch(() => {})
    const off = b.onChanged((s) => alive && setState(s))
    return () => {
      alive = false
      off()
    }
  }, [])
  return state
}

export const mb = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0)

/** An add that is going on (not one waiting on the person, or one that failed). */
export const underWay = (a: SpaceAdd) => a.phase !== "ask" && a.phase !== "failed"

/** How far adding a space has got, in words and as a fraction (git never says how much is to come: GitHub's size of the repository stands in). */
export function addLine(a: SpaceAdd): string {
  if (a.phase === "write") return t(`正在写出项目 ${a.done + 1}/${a.total}`, `Writing project ${a.done + 1} of ${a.total}`)
  if (a.phase !== "download" || !a.bytes) return t("正在连接…", "Connecting…")
  // A guess that turned out too small is left out rather than passed.
  return a.about && a.about > a.bytes ? t(`正在下载 ${mb(a.bytes)} / 约 ${mb(a.about)} MB`, `Downloading ${mb(a.bytes)} of about ${mb(a.about)} MB`) : t(`正在下载 ${mb(a.bytes)} MB`, `Downloading, ${mb(a.bytes)} MB`)
}
export function addFraction(a: SpaceAdd): number {
  if (a.phase === "write") return 0.9 + (0.1 * a.done) / Math.max(1, a.total)
  return a.phase === "download" && a.about ? Math.min(0.9, (0.9 * a.bytes) / a.about) : 0
}

/** When GitHub was last asked for a space's news, or that it couldn't be (null: never asked). */
export const checkedText = (s: { checkedAt: number | null; offline: boolean }, now: number) =>
  s.offline ? t("上次没连上 GitHub", "couldn’t reach GitHub") : s.checkedAt === null ? null : t(`${ago(s.checkedAt, now)}检查过`, `checked ${ago(s.checkedAt, now)}`)

/** Ask, then take a project out of its space. */
export function useRemoveFromSpace() {
  const { confirm, element } = useConfirm()
  const remove = async (s: SpaceHere, p: ProjectHere) => {
    const name = p.title && p.title !== p.name ? `${p.title} (${p.name})` : p.name
    const go = await confirm({
      title: t(`从空间「${s.name}」删除项目「${name}」？`, `Remove the project “${name}” from the space “${s.name}”?`),
      description: t("空间里的每个人都会看到它被删了，他们本机的文件留着。你这里的文件夹放进废纸篓。", "Everyone in the space sees it removed; the files on their machines stay. The folder here goes to the Trash."),
      confirmLabel: t("删除", "Remove"),
      tone: "danger",
    })
    if (!go) return
    const r = await turnery.spaces!.removeProject(s.id, p.name)
    if (r.ok) notify.success(r.text)
    else notify.error(r.text)
  }
  return { remove, element }
}
