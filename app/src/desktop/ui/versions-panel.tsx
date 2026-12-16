import * as React from "react"
import { Ellipsis, Flag, Save } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button, IconButton } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/input"
import { StateView } from "@/components/ui/state"
import { notify } from "@/components/ui/toast"
import { Hint } from "@/components/hint"
import { turnery } from "../bridge"
import { ask, restoreVersion } from "./version-actions"
import type { Snapshot } from "../core/protocol"
import type { Version } from "../core/history-port"
import { ACTOR_LABEL, ago, useNow } from "./words"

const actorsOf = (actor: string) => actor.split(",").map((a) => ACTOR_LABEL[a as keyof typeof ACTOR_LABEL] ?? a).join(t("、", ", "))

/**
 * A version's line as the list shows it, and what its tooltip adds. A version saved with nothing to say is
 * named by the paths of its files (the history's fallback): on screen that is a count, the paths go in the
 * tooltip. A restore's line names the version by its commit id, which says nothing here: dropped.
 */
function versionLine(v: Version): { text: string; title?: string } {
  const listed = v.message.split(", ")
  if (v.files.length && listed.every((f) => v.files.includes(f))) return { text: t(`改了 ${v.files.length} 个文件`, v.files.length === 1 ? "Changed 1 file" : `Changed ${v.files.length} files`), title: v.files.join("\n") }
  const restored = /^(恢复到|Restored to) [0-9a-f]{7,40}(?: (.+))?$/s.exec(v.message)
  if (restored) {
    const zh = restored[1] === "恢复到"
    return { text: restored[2] ? (zh ? `恢复到「${restored[2]}」` : `Restored to “${restored[2]}”`) : zh ? "恢复到旧版本" : "Restored an earlier version" }
  }
  return { text: v.message }
}

/**
 * The saved versions of the project, newest first: a click looks at one (read-only, compared with now), the
 * row's ⋯ puts it back, whole or only the file being worked on. Saved on their own after a quiet spell and
 * when an agent's turn ends; 「存一版…」 saves one now, with the person's words.
 */
export function VersionsSection({ snapshot, file }: { snapshot: Snapshot | null; /** The open file, relative to the project (null: not in it). */ file: string | null }) {
  const history = snapshot?.history
  const root = snapshot?.project?.root
  const now = useNow()
  const [versions, setVersions] = React.useState<Version[] | null>(null)
  const [saving, setSaving] = React.useState(false)
  /** A fresh dialog each time it opens (an empty note, no milestone). */
  const [opened, setOpened] = React.useState(0)
  const showing = history?.preview?.id
  // Read again when a version was saved (or restored), and when the project changes.
  const saved = history?.saved
  React.useEffect(() => {
    if (!root) return
    let stale = false
    void turnery.call("versions", { limit: 100 }).then((r) => {
      if (stale || !r.ok) return
      try {
        setVersions((JSON.parse(r.text) as { versions: Version[] }).versions)
      } catch {
        setVersions([])
      }
    })
    return () => {
      stale = true
    }
  }, [root, saved])
  if (!history || !root) return null
  const restore = (v: Version, only?: string) => restoreVersion(v.id, only)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b px-4">
        <span className="text-caption text-muted-foreground">{t("版本", "Versions")}</span>
        <Hint
          align="end"
          label={t("版本是什么", "What versions are")}
          tips={[
            t("agent 做完一轮、或者你停手约 30 秒，会自动存一版；也可以自己存一版并写说明。", "A version is saved when an agent’s turn ends, or about 30 seconds after you stop; you can also save one yourself and say why."),
            t("点一版只读查看；恢复后可以撤销（⌘Z）。", "Click one to look at it, read-only. A restore can be undone (⌘Z)."),
          ]}
        />
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => {
            setOpened((n) => n + 1)
            setSaving(true)
          }}>
          <Save />
          {t("存一版…", "Save a version…")}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {versions === null ? null : versions.length === 0 ? (
          <StateView size="sm" kind="empty" title={t("还没有存下的版本", "No saved versions yet")} />
        ) : (
          <ul className="divide-y">
            {versions.map((v) => {
              const line = versionLine(v)
              return (
                <li key={v.id} className={cn("group relative flex items-start gap-2.5 px-4 py-2.5 hover:bg-muted/60", showing === v.id && "bg-selected")}>
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left focus-inset"
                    title={t("只读地看这一版", "Look at this version, read-only")}
                    onClick={() => void ask("preview_version", { version: v.id })}
                  >
                    <Badge tone={v.actor.includes("user") && !/agent|assistant/.test(v.actor) ? "neutral" : "info"} className="mt-0.5 shrink-0">
                      {actorsOf(v.actor)}
                    </Badge>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body break-words" title={line.title}>
                        {v.milestone && <Flag className="mr-1 inline size-3.5 -translate-y-px text-muted-foreground" aria-label={t("里程碑", "Milestone")} />}
                        {line.text}
                      </span>
                      <span className="mt-0.5 block text-caption text-faint-foreground tabular" title={new Date(v.at).toLocaleString(t("zh-CN", "en-US"))}>
                        {ago(v.at, now)}
                      </span>
                    </span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton label={t("这一版的更多操作", "More for this version")} tooltip={false} size="icon-sm" className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
                        <Ellipsis />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => void ask("preview_version", { version: v.id })}>{t("看这一版", "Look at this version")}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => void restore(v)}>{t("恢复这一版", "Restore this version")}</DropdownMenuItem>
                      {file && <DropdownMenuItem onSelect={() => void restore(v, file)}>{t("只恢复当前文件", "Restore only the open file")}</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <SaveDialog key={opened} open={saving} onClose={() => setSaving(false)} />
    </div>
  )
}

/** 「存一版…」: the person's words for it, and whether it is a milestone. */
function SaveDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [message, setMessage] = React.useState("")
  const [milestone, setMilestone] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const r = await ask("save_version", { message, milestone })
      if (r.ok) {
        notify.success(r.text)
        onClose()
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} dirty={Boolean(message.trim())}>
      <DialogContent size="md">
        <DialogHeader title={t("存一版", "Save a version")} description={t("把项目现在的样子存下来，以后可以回到这里。", "Keep the project as it is now, so you can come back to it.")} />
        <DialogBody className="flex flex-col gap-3">
          <Textarea
            className="field-sizing-fixed overflow-y-auto"
            rows={3}
            autoFocus
            value={message}
            maxLength={200}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void save()
              }
            }}
            placeholder={t("写一句说明，例如「给客户看的第一版」；不写就用自动拼的", "Say what this is, e.g. “first version for the client”; leave it empty to use the automatic line")}
            aria-label={t("版本说明", "Version note")}
          />
          <label className="flex items-center gap-2 text-body">
            <Checkbox checked={milestone} onCheckedChange={(v) => setMilestone(v === true)} />
            {t("标为里程碑", "Mark as a milestone")}
          </label>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            {t("存下来", "Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
