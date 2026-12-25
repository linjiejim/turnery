import * as React from "react"
import { ArrowDown, ArrowUp, Bot, Check, Cloud, CloudOff, Ellipsis, Folder, LoaderCircle, Plus, TriangleAlert, Upload } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { Button, IconButton } from "@/components/ui/button"
import { Callout } from "@/components/ui/callout"
import { Checkbox } from "@/components/ui/checkbox"
import { CopyButton } from "@/components/ui/copy-button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { RadioGroup } from "@/components/ui/radio-group"
import { notify } from "@/components/ui/toast"
import { useConfirm } from "@/components/ui/confirm-dialog"
import { turnery } from "../bridge"
import type { SpaceHere, SpaceRepo, SpacesState, SpaceView, UploadCandidate } from "../core/protocol"
import type { AddProgress, Resolution, SyncConflict } from "../core/space"
import type { MergeItem } from "../core/space-merge"
import { useAssistant } from "../assistant-context"
import { OPEN_SPACES, openSpaces, SHOW_CHAT, type SpacesMode, useSpaces } from "./spaces-state"
import { ago, useNow } from "./words"

// Shared spaces in the window (#175): the row at the top of the left panel for a project in a space, the
// dialog for conflicts, and the dialog that signs in to GitHub and adds, removes and uploads to spaces.

/** The engine fetches the space this often while the window is in front. */
const FETCH_EVERY_MS = 5 * 60_000
const FOCUS_FETCH_MS = 60_000
const plain = (text: string) => text.replace(/^✗ /, "")
const shortPath = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~")
/** Another Turnery has the space's copy: said where the person looks first. */
const busyLine = () => t("另一个 Turnery 正在用这个空间的副本，关掉它以后才能在这里同步。", "Another Turnery is using this copy of the space: quit it to sync here.")

/** Sync the open project; a sync that went through says so in a toast. */
async function sync(input: Record<string, unknown> = {}) {
  const r = await turnery.call(Object.keys(input).length ? "space_resolve" : "space_sync", input).catch((e: Error) => ({ ok: false, text: e.message }))
  if (r.ok) notify.success(plain(r.text))
  return r
}

/**
 * Fetch the open project's space when it opens and every few minutes while the window is in front; the
 * engine brings the space's changes in by itself when nothing changed here and no agent is at work.
 */
function useSpaceFetch(space: SpaceView | null | undefined) {
  const key = space ? `${space.id}\n${space.project}` : null
  React.useEffect(() => {
    if (!key) return
    let last = 0
    const fetchNow = () => {
      last = Date.now()
      void turnery.call("space_status", { fetch: true, auto: true }).catch(() => {})
    }
    fetchNow()
    const timer = setInterval(() => document.hasFocus() && fetchNow(), FETCH_EVERY_MS)
    // Back to the window after a while away: look again, but not on every switch.
    const onFocus = () => Date.now() - last > FOCUS_FETCH_MS && fetchNow()
    window.addEventListener("focus", onFocus)
    // Signed in or out: whether anything can be fetched changed.
    const off = turnery.spaces?.onChanged(() => void turnery.call("space_status", {}).catch(() => {}))
    return () => {
      clearInterval(timer)
      window.removeEventListener("focus", onFocus)
      off?.()
    }
  }, [key])
}

/** The space's files need a newer Turnery than this one. */
const newerLine = (n: { app?: string }) =>
  t(`空间里有文件要 Turnery ${n.app ?? "更新的版本"} 才能读。更新前，本机的改动不会同步上去。`, `Files in the space need Turnery ${n.app ?? "a newer version"}. Until it’s updated, changes here don’t sync to the space.`)

/** What the row says about the project: one word or two, and whether it wants attention. */
function statusOf(s: SpaceView): { text: string; icon: React.ReactNode; tone: "quiet" | "busy" | "warn" } {
  if (s.syncing) return { text: t("正在同步…", "Syncing…"), icon: <LoaderCircle className="animate-spin" />, tone: "busy" }
  if (s.busy !== null) return { text: t("被占用", "In use elsewhere"), icon: <TriangleAlert />, tone: "warn" }
  if (s.newer) return { text: t("要更新 Turnery", "Update Turnery"), icon: <TriangleAlert />, tone: "warn" }
  if (!s.signedIn) return { text: t("没有登录", "Not signed in"), icon: <CloudOff />, tone: "warn" }
  if (s.gone) return { text: t("空间里已删除", "Removed from the space"), icon: <TriangleAlert />, tone: "warn" }
  if (s.problems.length) return { text: t("文件有问题", "Files have problems"), icon: <TriangleAlert />, tone: "warn" }
  if (s.conflicts.length) return { text: t(`${s.conflicts.length} 个冲突`, `${s.conflicts.length} conflict${s.conflicts.length > 1 ? "s" : ""}`), icon: <TriangleAlert />, tone: "warn" }
  if (s.offline) return { text: t("离线", "Offline"), icon: <CloudOff />, tone: "quiet" }
  const up = s.readOnly ? 0 : s.local
  if (up || s.remote)
    return {
      text: "",
      icon: (
        <span className="flex items-center gap-1.5 tabular">
          {up > 0 && (
            <span className="flex items-center">
              <ArrowUp className="size-3.5" />
              {up}
            </span>
          )}
          {s.remote > 0 && (
            <span className="flex items-center">
              <ArrowDown className="size-3.5" />
              {s.remote}
            </span>
          )}
        </span>
      ),
      tone: "busy",
    }
  if (s.readOnly) return { text: t("只读", "Read-only"), icon: <Cloud />, tone: "quiet" }
  return { text: t("已同步", "Synced"), icon: <Check />, tone: "quiet" }
}

/** At the top of the left panel when the project is in a shared space: where it stands, and 同步. */
export function SpaceBar({ space }: { space: SpaceView | null | undefined }) {
  useSpaceFetch(space)
  const now = useNow(30_000)
  const [conflictsOpen, setConflictsOpen] = React.useState(false)
  const conflicts = space?.conflicts.length ?? 0
  if (!space) return null
  const status = statusOf(space)
  const label = [space.name, status.text || t(`本机改了 ${space.local} 个，空间有 ${space.remote} 个新改动`, `${space.local} changed here, ${space.remote} new in the space`)].join(" · ")
  const syncNow = async () => {
    const r = await sync()
    if (r.ok) return
    // Stopped at conflicts: asked about at once, no toast. Any other stop is said in one.
    const now = await turnery.state().catch(() => null)
    if (now?.snapshot.space?.conflicts.length) setConflictsOpen(true)
    else notify.error(plain(r.text))
  }
  return (
    <div className="mx-2 mb-2 shrink-0">
      <div className="flex h-7 items-center gap-1 rounded-md bg-muted/60 pr-0.5 pl-2 text-small">
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" aria-label={label} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left">
              <Cloud className="size-3.5 shrink-0 text-faint-foreground" />
              <span className="min-w-0 truncate text-muted-foreground">{space.name}</span>
              <span className={cn("ml-auto flex shrink-0 items-center gap-1 [&_svg]:size-3.5", status.tone === "warn" ? "text-warning" : status.tone === "busy" ? "text-foreground" : "text-faint-foreground")}>
                {status.icon}
                {status.text && <span>{status.text}</span>}
              </span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-2 p-3 text-small">
            <SpaceDetails space={space} now={now} onConflicts={() => setConflictsOpen(true)} />
          </PopoverContent>
        </Popover>
        {conflicts > 0 ? (
          <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => setConflictsOpen(true)}>
            {t("解决", "Resolve")}
          </Button>
        ) : (
          space.signedIn &&
          !space.gone && (
            <Button size="sm" variant="ghost" className="h-6 px-2" disabled={space.syncing} onClick={() => void syncNow()}>
              {t("同步", "Sync")}
            </Button>
          )
        )}
        <ConflictDialog open={conflictsOpen} onOpenChange={setConflictsOpen} conflicts={space.conflicts} />
      </div>
      {space.pushAsk && !space.syncing && <PushAsk space={space} onSync={() => void syncNow()} />}
    </div>
  )
}

/** An agent synced and wants this machine's changes to go out: the person pushes them, or not (#177 D1). */
function PushAsk({ space, onSync }: { space: SpaceView; onSync: () => void }) {
  const files = space.pushAsk?.files ?? []
  return (
    <div role="alert" className="mt-1.5 rounded-md border bg-background p-2.5 text-small">
      <p className="flex items-center gap-1.5 font-medium">
        <Bot className="size-3.5 shrink-0 text-faint-foreground" />
        {t(`agent 想把 ${space.local} 个文件同步到空间`, `An agent wants to sync ${space.local} file(s) to the space`)}
      </p>
      <ul className="mt-1 max-h-24 overflow-y-auto text-caption text-muted-foreground">
        {files.slice(0, 8).map((f) => (
          <li key={f} className="truncate" title={f}>
            {f}
          </li>
        ))}
        {files.length > 8 && <li>{t(`等 ${files.length} 个`, `and ${files.length - 8} more`)}</li>}
      </ul>
      <div className="mt-2 flex justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={() => void turnery.call("space_status", { dismiss: true }).catch(() => {})}>
          {t("先不同步", "Not now")}
        </Button>
        <Button size="sm" variant="primary" onClick={onSync}>
          {t("同步", "Sync")}
        </Button>
      </div>
    </div>
  )
}

function SpaceDetails({ space, now, onConflicts }: { space: SpaceView; now: number; onConflicts: () => void }) {
  const line = (text: string) => <p className="text-muted-foreground">{text}</p>
  return (
    <>
      <div>
        <p className="font-medium">{space.name}</p>
        <p className="truncate text-caption text-faint-foreground">{`${space.id} / ${space.project}`}</p>
      </div>
      {space.busy !== null && <Callout tone="warning">{busyLine()}</Callout>}
      {space.newer && <Callout tone="warning">{newerLine(space.newer)}</Callout>}
      {space.readOnly && line(t("这个空间你只能读：本机的改动不会同步上去。", "You can only read this space: changes here don’t sync to it."))}
      {!space.signedIn && (
        <Callout tone="warning" action={<Button size="sm" onClick={() => openSpaces()}>{t("登录", "Sign in")}</Button>}>
          {t("登录 GitHub 才能同步。", "Sign in to GitHub to sync.")}
        </Callout>
      )}
      {space.offline && <Callout tone="neutral">{t(`上次同步没成功：${space.offline}`, `The last sync failed: ${space.offline}`)}</Callout>}
      {space.gone && (
        <Callout
          tone="warning"
          action={
            <Button size="sm" onClick={() => void sync({ reupload: true }).then((r) => !r.ok && notify.error(plain(r.text)))}>
              {t("重新上传", "Upload again")}
            </Button>
          }
        >
          {t("有人把这个项目从空间里删了。本机的文件还在。", "Someone removed this project from the space. The files here are kept.")}
        </Callout>
      )}
      {space.problems.length > 0 && (
        <Callout tone="danger">
          {t("空间里的文件有问题，同步不会写入任何文件：", "Files in the space have problems, so a sync writes nothing:")}
          <ul className="mt-1 list-disc pl-4">
            {space.problems.slice(0, 5).map((p) => (
              <li key={p} className="break-all">
                {p}
              </li>
            ))}
          </ul>
        </Callout>
      )}
      {space.conflicts.length > 0 && (
        <Callout tone="warning" action={<Button size="sm" onClick={onConflicts}>{t("解决…", "Resolve…")}</Button>}>
          {t(`${space.conflicts.length} 个文件两边都改了。`, `${space.conflicts.length} file(s) changed on both sides.`)}
        </Callout>
      )}
      {!space.readOnly && space.local > 0 && line(t(`本机改了 ${space.local} 个文件，还没同步。`, `${space.local} file(s) changed here, not synced yet.`))}
      {space.remote > 0 && line(space.authors.length ? t(`${space.authors.join("、")} 改了 ${space.remote} 个文件。`, `${space.authors.join(", ")} changed ${space.remote} file(s).`) : t(`空间里有 ${space.remote} 个文件改了。`, `${space.remote} file(s) changed in the space.`))}
      {space.tooBig.length > 0 && (
        <p className="text-muted-foreground">
          {t("太大，不同步：", "Too big, not synced: ")}
          <span className="break-all">{space.tooBig.slice(0, 5).join(t("、", ", "))}</span>
        </p>
      )}
      {/* In another Turnery's hands nothing of the copy was read: no times to tell. */}
      {space.busy === null && (
        <p className="text-caption text-faint-foreground">
          {space.syncedAt ? t(`上次同步 ${ago(space.syncedAt, now)}`, `Synced ${ago(space.syncedAt, now)}`) : t("还没同步过", "Never synced")}
        </p>
      )}
    </>
  )
}

type Choice = "mine" | "theirs" | "both" | "items"

/** An item of a model, named as people know it. */
function itemName(i: MergeItem) {
  switch (i.kind) {
    case "param":
      return t(`参数 ${i.name}`, `Parameter ${i.name}`)
    case "paramNote":
      return t(`参数 ${i.name} 的说明`, `Note of parameter ${i.name}`)
    case "feature":
      return t(`步骤 ${i.name}`, `Step ${i.name}`)
    case "check":
      return t(`要求 ${i.name}`, `Requirement ${i.name}`)
    case "info":
      return t(`零件信息 · ${i.name}`, `Part info · ${i.name}`)
    case "appearance":
      return t(`外观 · ${i.name}`, `Appearance · ${i.name}`)
    case "order":
      return i.name === "checks" ? t("要求的顺序", "Order of the requirements") : t("步骤的顺序", "Order of the steps")
    default:
      return i.name
  }
}
const valueText = (v: string | null) => v ?? t("（没有）", "(none)")

/**
 * Both sides changed these files: for each, keep this machine's, take the space's, keep both, or (a model
 * merged by what it holds) choose item by item; then sync. A file can also go to the agent to merge by hand.
 */
function ConflictDialog({ open, onOpenChange, conflicts }: { open: boolean; onOpenChange: (open: boolean) => void; conflicts: SyncConflict[] }) {
  const [choices, setChoices] = React.useState<Record<string, Choice>>({})
  const [picks, setPicks] = React.useState<Record<string, Record<string, "mine" | "theirs">>>({})
  const [busy, setBusy] = React.useState(false)
  const chat = useAssistant()
  // The choices start over each time it closes.
  const openChange = (o: boolean) => {
    if (!o) {
      setChoices({})
      setPicks({})
    }
    onOpenChange(o)
  }
  const decided = (c: SyncConflict) => {
    const choice = choices[c.path]
    if (choice !== "items") return Boolean(choice)
    const mine = picks[c.path] ?? {}
    // A merge that didn't hold up: any choice is the person's; else every clashing item needs one.
    return c.reason ? Object.keys(mine).length > 0 : (c.items ?? []).every((i) => !i.clash || mine[i.key])
  }
  const all = conflicts.length > 0 && conflicts.every(decided)
  const options = (c: SyncConflict): { value: Choice; label: string }[] =>
    c.newer
      ? [{ value: "theirs", label: t("用对方的", "Theirs") }]
      : c.kind === "both"
        ? [
            { value: "mine", label: t("用我的", "Mine") },
            { value: "theirs", label: t("用对方的", "Theirs") },
            { value: "both", label: t("两份都留", "Keep both") },
            ...(c.items?.length ? [{ value: "items" as const, label: t("逐项选", "Item by item") }] : []),
          ]
        : c.kind === "gone-there"
          ? [
              { value: "mine", label: t("留着我的", "Keep mine") },
              { value: "theirs", label: t("删掉", "Delete") },
            ]
          : [
              { value: "mine", label: t("就是删掉", "Keep it deleted") },
              { value: "theirs", label: t("用对方的", "Theirs") },
            ]
  const why = (c: SyncConflict) =>
    c.newer
      ? t(`对方的要 Turnery ${c.newer.app ?? "更新的版本"} 才能读，只能用对方的`, `Theirs needs Turnery ${c.newer.app ?? "a newer version"}: only theirs can be taken`)
      : c.reason
        ? t(`合在一起不成立：${c.reason}`, `Merged, but it doesn’t hold up: ${c.reason}`)
        : c.kind === "both"
          ? c.items?.some((i) => i.clash)
            ? t(`两边改了同一处：${c.items.filter((i) => i.clash).map(itemName).join("、")}`, `Both changed the same: ${c.items.filter((i) => i.clash).map(itemName).join(", ")}`)
            : t("两边都改了", "Changed on both sides")
          : c.kind === "gone-there"
            ? t("空间里删了，你这里改了", "Deleted in the space, changed here")
            : t("你这里删了，空间里改了", "Deleted here, changed in the space")
  const apply = async () => {
    setBusy(true)
    try {
      const resolve: Record<string, Resolution> = {}
      for (const c of conflicts) {
        const choice = choices[c.path]
        if (choice === "items") resolve[c.path] = { items: picks[c.path] ?? {} }
        else if (choice) resolve[c.path] = choice
      }
      const r = await sync({ resolve })
      if (r.ok) openChange(false)
      else notify.error(plain(r.text))
    } finally {
      setBusy(false)
    }
  }
  /** The file to the agent in the chat: the three versions side by side, merged into this machine's file. */
  const toAgent = async (c: SyncConflict) => {
    const r = await turnery.call("space_sides", { path: c.path }).catch((e: Error) => ({ ok: false, text: e.message }))
    if (!r.ok) return notify.error(plain(r.text))
    const f = JSON.parse(r.text) as { file: string; base: string | null; theirs: string | null }
    const clash = (c.items ?? []).filter((i) => i.clash || c.reason)
    const text = [
      t(`共享空间里 ${c.path} 两边都改了，合不上${c.reason ? `（${c.reason}）` : ""}。请把两边的改动合进本机的这个文件：${f.file}`, `${c.path} changed on both sides of the shared space and doesn’t merge${c.reason ? ` (${c.reason})` : ""}. Merge both sides’ changes into this machine’s file: ${f.file}`),
      f.base ? t(`上次同步时的样子：${f.base}`, `As it last synced: ${f.base}`) : t("上次同步时还没有这个文件。", "The file wasn’t there at the last sync."),
      f.theirs ? t(`空间里（同事）的：${f.theirs}`, `The space’s (teammates’): ${f.theirs}`) : t("空间里删了这个文件。", "The space deleted the file."),
      clash.length ? t(`要定的地方：${clash.map(itemName).join("、")}`, `What needs deciding: ${clash.map(itemName).join(", ")}`) : "",
      t("两边的改动都留下，合完重建并跑一遍 check，告诉我结果。不要同步，我看过以后在冲突里选「用我的」。", "Keep both sides’ changes; rebuild and run check when done, and tell me how it went. Don’t sync: I’ll look and choose “Mine” in the conflict."),
    ]
      .filter(Boolean)
      .join("\n")
    if (chat.busy) chat.setDraft(text)
    else if (!chat.send(text)) chat.setDraft(text)
    window.dispatchEvent(new CustomEvent(SHOW_CHAT))
    openChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogContent size="md">
        <DialogHeader title={t("两边都改了的文件", "Files changed on both sides")} description={t("每个文件选一边，模型也可以逐项选。两份都留时，对方的用原名，你的那份名字后面带上你的 GitHub 名。", "Choose a side for each file, or item by item for a model. Keeping both: theirs keeps the name, yours gets your GitHub name after it.")} />
        <DialogBody>
          <ul className="flex flex-col divide-y">
            {conflicts.map((c) => (
              <li key={c.path} className="flex flex-col gap-1.5 py-2.5">
                <div className="flex min-w-0 items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body" title={c.path}>
                      {c.path}
                    </p>
                    <p className={cn("text-caption", c.reason || c.newer ? "text-warning" : "text-faint-foreground")}>{why(c)}</p>
                  </div>
                  {c.kind === "both" && !c.newer && (
                    <Button size="sm" variant="ghost" className="shrink-0" onClick={() => void toAgent(c)} title={t("把三份交给对话里的 agent，合进你的文件", "Give the three versions to the agent in the chat, merged into your file")}>
                      <Bot />
                      {t("交给 agent", "Ask the agent")}
                    </Button>
                  )}
                </div>
                <RadioGroup<Choice> aria-label={c.path} className="flex-row flex-wrap gap-x-5" value={choices[c.path]} onValueChange={(v) => setChoices((x) => ({ ...x, [c.path]: v }))} options={options(c)} />
                {choices[c.path] === "items" && (
                  <ItemPicks
                    items={c.items ?? []}
                    all={Boolean(c.reason)}
                    picks={picks[c.path] ?? {}}
                    onPick={(key, side) => setPicks((x) => ({ ...x, [c.path]: { ...x[c.path], [key]: side } }))}
                  />
                )}
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => openChange(false)}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" disabled={!all || busy} loading={busy} onClick={() => void apply()}>
            {t("同步", "Sync")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The items of a model both sides changed, each with its two values: the ones that clash first. `all`: offer every change, not only clashes. */
function ItemPicks({ items, all, picks, onPick }: { items: MergeItem[]; all: boolean; picks: Record<string, "mine" | "theirs">; onPick: (key: string, side: "mine" | "theirs") => void }) {
  const shown = [...items].filter((i) => all || i.clash).sort((a, b) => Number(b.clash) - Number(a.clash))
  return (
    <ul className="mt-1 flex flex-col gap-2 rounded-md bg-muted/50 p-2.5">
      {shown.map((i) => (
        <li key={i.key} className="min-w-0">
          <p className="text-small font-medium">{itemName(i)}</p>
          <RadioGroup<"mine" | "theirs">
            aria-label={itemName(i)}
            className="mt-1 gap-1"
            value={picks[i.key]}
            onValueChange={(v) => onPick(i.key, v)}
            options={[
              { value: "mine", label: <span className="break-all">{t("我的：", "Mine: ")}{valueText(i.mine)}</span> },
              { value: "theirs", label: <span className="break-all">{t("对方的：", "Theirs: ")}{valueText(i.theirs)}</span> },
            ]}
          />
        </li>
      ))}
    </ul>
  )
}

/** Rendered once: the spaces dialog, opened by openSpaces(). `project`: the window's project, for uploading. */
export function SpacesHost({ project }: { project: { root: string; name: string; space: boolean } | null }) {
  const [mode, setMode] = React.useState<SpacesMode | null>(null)
  // Each opening is a new dialog: nothing left from the last time (the repositories are read again).
  const [opened, setOpened] = React.useState(0)
  React.useEffect(() => {
    const on = (e: Event) => {
      setMode(((e as CustomEvent).detail as SpacesMode) ?? "manage")
      setOpened((n) => n + 1)
    }
    window.addEventListener(OPEN_SPACES, on)
    return () => window.removeEventListener(OPEN_SPACES, on)
  }, [])
  if (!turnery.spaces) return null
  return <SpacesDialog key={opened} mode={mode} onClose={() => setMode(null)} project={project} />
}

/** How far adding a space has got, beside its button. */
function addingLine(p: AddProgress) {
  if (p.phase === "write") return t(`正在写出项目 ${p.done + 1}/${p.total}`, `Writing project ${p.done + 1} of ${p.total}`)
  if (!p.bytes) return t("正在连接…", "Connecting…")
  const mb = (p.bytes / 1e6).toFixed(1)
  return t(`正在下载 ${mb} MB`, `Downloading, ${mb} MB`)
}

function SpacesDialog({ mode, onClose, project }: { mode: SpacesMode | null; onClose: () => void; project: { root: string; name: string; space: boolean } | null }) {
  const state = useSpaces()
  const [repos, setRepos] = React.useState<SpaceRepo[] | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const { confirm, element: confirmEl } = useConfirm()
  const b = turnery.spaces!
  const signedIn = Boolean(state?.account)
  const open = mode !== null
  const upload = mode === "upload"
  const fetchRepos = React.useCallback(() => {
    void b
      .repos()
      .then(setRepos)
      .catch((e: Error) => {
        setRepos([])
        notify.error(t(`读不到仓库：${e.message}`, `Couldn’t list the repositories: ${e.message}`))
      })
  }, [b])
  const loadRepos = () => {
    setRepos(null)
    fetchRepos()
  }
  React.useEffect(() => {
    if (open && signedIn && !upload) fetchRepos()
  }, [open, signedIn, upload, fetchRepos])
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try {
      await fn()
    } finally {
      setBusy(null)
    }
  }
  const [including, setIncluding] = React.useState<SpaceHere | null>(null)
  const [renaming, setRenaming] = React.useState<{ space: SpaceHere; project: string } | null>(null)
  const [uploading, setUploading] = React.useState<{ space: SpaceHere; folder: string; items: UploadCandidate[] } | null>(null)
  const removeProject = (s: SpaceHere, project: string) =>
    run(`${s.id}/${project}`, async () => {
      const go = await confirm({
        title: t(`从空间「${s.name}」删除项目「${project}」？`, `Remove the project “${project}” from the space “${s.name}”?`),
        description: t("空间里的每个人都会看到它被删了，他们本机的文件留着。你这里的文件夹放进废纸篓。", "Everyone in the space sees it removed; the files on their machines stay. The folder here goes to the Trash."),
        confirmLabel: t("删除", "Remove"),
        tone: "danger",
      })
      if (!go) return
      const r = await b.removeProject(s.id, project)
      if (r.ok) notify.success(r.text)
      else notify.error(r.text)
    })
  const pickProjects = (s: SpaceHere) =>
    run(s.id, async () => {
      const found = await b.scan()
      if (!found) return
      if (!found.items.length) return void notify.error(t("这个文件夹里没找到有模型的项目。", "No project with models in this folder."))
      setUploading({ space: s, ...found })
    })
  const add = (id: string, pick = false) =>
    run(id, async () => {
      const r = await b.add(id, pick)
      // A pick the person cancelled: nothing happened.
      if (r.ok && !r.text) return
      if (r.ok) notify.success(r.text)
      else notify.error(r.text)
      loadRepos()
    })
  const remove = (id: string, name: string) =>
    run(id, async () => {
      let r = await b.remove(id)
      if (!r.ok && r.unsynced?.length) {
        const go = await confirm({
          title: t(`移除空间「${name}」？`, `Remove the space “${name}”?`),
          description: t(`这些项目还有没同步的改动：${r.unsynced.join("、")}。本机的副本会放进废纸篓。`, `These projects have changes not synced yet: ${r.unsynced.join(", ")}. The copy here goes to the Trash.`),
          confirmLabel: t("移除", "Remove"),
          tone: "danger",
        })
        if (!go) return
        r = await b.remove(id, true)
      }
      if (r.ok) notify.success(r.text)
      else notify.error(r.text)
      if (signedIn) loadRepos()
    })
  const uploadTo = (id: string) =>
    run(id, async () => {
      const r = await b.upload(id)
      if (r.ok) {
        notify.success(r.text)
        onClose()
      } else notify.error(r.text)
    })
  // Being added, also when the dialog was closed and opened again meanwhile.
  const adding = state?.adding ?? null
  const spaces = state?.spaces ?? []
  const writable = spaces.filter((s) => !s.readOnly)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader
          title={upload ? t(`把「${project?.name ?? ""}」上传到共享空间`, `Upload “${project?.name ?? ""}” to a shared space`) : t("共享空间", "Shared spaces")}
          description={
            upload
              ? t("项目会连同历史移进这个空间并同步。", "The project moves into this space with its history, then syncs.")
              : t("一个空间是一个 GitHub 仓库，里面每个文件夹是一个项目，一个项目一个项目地同步。", "A space is a GitHub repository with one project per folder; each project syncs on its own.")
          }
        />
        <DialogBody className="space-y-4 pb-4">
          <Account state={state} />
          {upload ? (
            !project ? (
              <p className="text-body text-muted-foreground">{t("先打开一个项目。", "Open a project first.")}</p>
            ) : project.space ? (
              <p className="text-body text-muted-foreground">{t("这个项目已经在共享空间里了。", "This project is in a shared space already.")}</p>
            ) : writable.length === 0 ? (
              <p className="text-body text-muted-foreground">{t("还没有能写的空间：先在下面添加一个。", "No space you can write to yet: add one first.")}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {writable.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                    <Cloud className="size-4 shrink-0 text-faint-foreground" />
                    <span className="min-w-0 flex-1 truncate text-body">{s.name}</span>
                    <span className="truncate text-caption text-faint-foreground">{s.id}</span>
                    <Button size="sm" variant="primary" disabled={Boolean(busy) || !signedIn} loading={busy === s.id} onClick={() => void uploadTo(s.id)}>
                      {t("上传", "Upload")}
                    </Button>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <>
              {spaces.length > 0 && (
                <section aria-label={t("本机的空间", "Spaces here")}>
                  <h3 className="pb-1.5 text-caption text-faint-foreground">{t("本机的空间", "Spaces here")}</h3>
                  <ul className="flex flex-col gap-1">
                    {spaces.map((s) => (
                      <li key={s.id} className="rounded-md border px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-body font-medium">{s.name}</span>
                          {s.readOnly && <span className="text-caption text-faint-foreground">{t("只读", "Read-only")}</span>}
                          {busy === s.id && <LoaderCircle className="size-3.5 animate-spin text-faint-foreground" />}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <IconButton label={t(`「${s.name}」的操作`, `Actions for “${s.name}”`)} tooltip={false} size="icon-sm" disabled={Boolean(busy)}>
                                <Ellipsis />
                              </IconButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem disabled={s.missing} onSelect={() => void turnery.reveal(s.dir)}>
                                {turnery.platform === "darwin" ? t("在访达中显示", "Show in Finder") : t("在文件夹中显示", "Show in folder")}
                              </DropdownMenuItem>
                              <DropdownMenuItem disabled={s.missing} onSelect={() => setIncluding(s)}>
                                {t("同步的文件…", "Files it syncs…")}
                              </DropdownMenuItem>
                              {!s.readOnly && (
                                <DropdownMenuItem disabled={s.missing || !signedIn} onSelect={() => void pickProjects(s)}>
                                  {t("上传多个项目…", "Upload several projects…")}
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              {/* A copy the person put somewhere stays where it is; only Turnery's own goes to the Trash. */}
                              <DropdownMenuItem tone="danger" onSelect={() => void remove(s.id, s.name)}>
                                {s.own || s.missing ? t("移除", "Remove") : t("移除，文件夹留着", "Remove, keep the folder")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        <p className="truncate text-caption text-faint-foreground" title={s.dir}>{`${s.id} · ${shortPath(s.dir)}`}</p>
                        {s.missing && <p className="text-caption text-warning">{t("找不到这个文件夹。挪走了的话，在下面用「添加到…」指向它的新位置。", "This folder is gone. If it moved, point to where it is now with “Add to…” below.")}</p>}
                        {s.projects.length > 0 && (
                          <ul className="mt-1.5 flex flex-col">
                            {s.projects.map((p) => (
                              <li key={p.root} className="group/project flex items-center gap-1">
                                <button
                                  type="button"
                                  className="flex min-w-0 flex-1 items-center gap-2 rounded-sm px-1 py-1 text-left text-small hover:bg-accent focus-inset"
                                  onClick={async () => {
                                    if (await turnery.openProjectAt(p.root).catch(() => false)) onClose()
                                  }}
                                >
                                  <Folder className="size-3.5 shrink-0 text-faint-foreground" />
                                  <span className="truncate">{p.name}</span>
                                </button>
                                {busy === `${s.id}/${p.name}` && <LoaderCircle className="size-3.5 animate-spin text-faint-foreground" />}
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <IconButton label={t(`项目「${p.name}」的操作`, `Actions for the project “${p.name}”`)} tooltip={false} size="icon-sm" disabled={Boolean(busy)} className="opacity-0 group-hover/project:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
                                      <Ellipsis />
                                    </IconButton>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem onSelect={() => void turnery.reveal(p.root)}>
                                      {turnery.platform === "darwin" ? t("在访达中显示", "Show in Finder") : t("在文件夹中显示", "Show in folder")}
                                    </DropdownMenuItem>
                                    {!s.readOnly && (
                                      <>
                                        <DropdownMenuItem disabled={!signedIn} onSelect={() => setRenaming({ space: s, project: p.name })}>
                                          {t("改名…", "Rename…")}
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem tone="danger" disabled={!signedIn} onSelect={() => void removeProject(s, p.name)}>
                                          {t("从空间删除…", "Remove from the space…")}
                                        </DropdownMenuItem>
                                      </>
                                    )}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {signedIn && (
                <section aria-label={t("添加空间", "Add a space")}>
                  <h3 className="pb-1.5 text-caption text-faint-foreground">{t("装了 Turnery Spaces 的仓库", "Repositories with Turnery Spaces")}</h3>
                  {repos === null ? (
                    <p className="text-small text-faint-foreground">{t("正在读取…", "Loading…")}</p>
                  ) : repos.filter((r) => !r.added).length === 0 ? (
                    <p className="text-small text-muted-foreground">{t("没有别的仓库了。在 GitHub 上把 Turnery Spaces 装到仓库上，回来就能添加。", "No other repositories. Install Turnery Spaces on a repository on GitHub, then add it here.")}</p>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {repos
                        .filter((r) => !r.added)
                        .map((r) => (
                          <li key={r.id} className="flex items-center gap-2 px-1 py-1">
                            <span className="min-w-0 flex-1 truncate text-body">{r.id}</span>
                            {r.readOnly && <span className="text-caption text-faint-foreground">{t("只读", "Read-only")}</span>}
                            {adding?.id === r.id && <span className="shrink-0 text-caption text-faint-foreground tabular-nums">{addingLine(adding)}</span>}
                            <Button size="sm" disabled={Boolean(busy || adding)} loading={busy === r.id || adding?.id === r.id} onClick={() => void add(r.id)}>
                              <Plus />
                              {t("添加", "Add")}
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <IconButton label={t(`添加「${r.id}」的其他方式`, `Other ways to add “${r.id}”`)} tooltip={false} size="icon-sm" disabled={Boolean(busy || adding)}>
                                  <Ellipsis />
                                </IconButton>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onSelect={() => void add(r.id, true)}>{t("添加到…", "Add to…")}</DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </li>
                        ))}
                    </ul>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => void b.github("install")}>
                      {t("在 GitHub 上添加仓库…", "Add repositories on GitHub…")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void b.github("new")}>
                      {t("新建仓库…", "New repository…")}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={loadRepos}>
                      {t("刷新", "Refresh")}
                    </Button>
                  </div>
                </section>
              )}
            </>
          )}
        </DialogBody>
        {confirmEl}
        {including && <IncludeDialog key={including.id} space={including} onClose={() => setIncluding(null)} />}
        {renaming && <RenameDialog key={`${renaming.space.id}/${renaming.project}`} {...renaming} onClose={() => setRenaming(null)} />}
        {uploading && <UploadManyDialog key={uploading.folder} {...uploading} onClose={() => setUploading(null)} />}
      </DialogContent>
    </Dialog>
  )
}

/** A new name for a project of a space: here and in the space, the others' copies follow. */
function RenameDialog({ space, project, onClose }: { space: SpaceHere; project: string; onClose: () => void }) {
  const [name, setName] = React.useState(project)
  const [saving, setSaving] = React.useState(false)
  const save = async () => {
    if (saving || !name.trim()) return
    setSaving(true)
    try {
      const r = await turnery.spaces!.renameProject(space.id, project, name.trim())
      if (r.ok) {
        if (r.text) notify.success(r.text)
        onClose()
      } else notify.error(r.text)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader title={t(`给「${project}」改名`, `Rename “${project}”`)} description={t("空间里和本机一起改，同事同步后他们那边也跟着改，没同步的改动都留着。", "Renamed here and in the space; teammates’ copies follow when they sync, with what they haven’t synced kept.")} />
        <DialogBody>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label={t("新名字", "New name")} onFocus={(e) => e.currentTarget.select()} />
          </form>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" loading={saving} disabled={!name.trim() || name.trim() === project} onClick={() => void save()}>
            {t("改名", "Rename")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Why a folder found can't go into the space. */
const problemText = (c: UploadCandidate) =>
  c.problem === "name"
    ? t("文件夹名在别的系统上用不了", "The folder name doesn’t work on every system")
    : c.problem === "in-space"
      ? t("已经在共享空间里", "Already in a shared space")
      : c.problem === "open"
        ? t("正打开着，先关掉", "Open in a window: close it first")
        : c.problem === "outside"
          ? t(`用到了项目外的文件：${(c.outside ?? []).slice(0, 2).join("、")}`, `Uses files outside the project: ${(c.outside ?? []).slice(0, 2).join(", ")}`)
          : ""

/** The projects found in a folder, checked to go: confirmed, they move into the space, one push each (#184). */
function UploadManyDialog({ space, folder, items, onClose }: { space: SpaceHere; folder: string; items: UploadCandidate[]; onClose: () => void }) {
  const ok = items.filter((c) => !c.problem)
  const [chosen, setChosen] = React.useState<Set<string>>(() => new Set(ok.map((c) => c.dir)))
  const [going, setGoing] = React.useState(false)
  const toggle = (dir: string, on: boolean) =>
    setChosen((x) => {
      const next = new Set(x)
      if (on) next.add(dir)
      else next.delete(dir)
      return next
    })
  const go = async () => {
    setGoing(true)
    try {
      const r = await turnery.spaces!.uploadMany(space.id, [...chosen])
      if (r.ok) notify.success(r.text)
      else notify.error(r.text)
      onClose()
    } finally {
      setGoing(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !going && onClose()}>
      <DialogContent size="md">
        <DialogHeader
          title={t(`上传到「${space.name}」`, `Upload to “${space.name}”`)}
          description={t(`勾上的项目会从 ${shortPath(folder)} 连同历史移进这个空间，各同步一次。`, `The projects checked move from ${shortPath(folder)} into this space with their history, each synced once.`)}
        />
        <DialogBody>
          <ul className="flex flex-col divide-y">
            {items.map((c) => (
              <li key={c.dir} className="flex items-center gap-2.5 py-2">
                <Checkbox checked={chosen.has(c.dir)} disabled={Boolean(c.problem) || going} onCheckedChange={(v) => toggle(c.dir, v === true)} aria-label={c.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body">{c.name}</p>
                  <p className={cn("truncate text-caption", c.problem ? "text-warning" : "text-faint-foreground")}>{c.problem ? problemText(c) : t(`${c.models} 个模型`, `${c.models} model(s)`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" disabled={going} onClick={onClose}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" loading={going} disabled={!chosen.size} onClick={() => void go()}>
            <Upload />
            {t(`上传 ${chosen.size} 个项目`, `Upload ${chosen.size} project(s)`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** What a space syncs besides Turnery's files: file name patterns, the same for everyone in the space. */
function IncludeDialog({ space, onClose }: { space: SpaceHere; onClose: () => void }) {
  const [text, setText] = React.useState(space.include.join(", "))
  const [saving, setSaving] = React.useState(false)
  const save = async () => {
    if (saving || space.readOnly) return
    setSaving(true)
    try {
      const r = await turnery.spaces!.setInclude(
        space.id,
        text.split(/[,，\s]+/).filter(Boolean),
      )
      if (r.ok) {
        notify.success(r.text)
        onClose()
      } else notify.error(r.text)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader
          title={t(`「${space.name}」同步哪些文件`, `What “${space.name}” syncs`)}
          description={t("模型、参数、备注、导入的 STEP 和图片、.md 文档总会同步。这里再加别的，空间里每个人都一样。", "Models, parameters, notes, imported STEP files and images, and .md documents always sync. Add more here, for everyone in the space.")}
        />
        <DialogBody>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <Input autoFocus disabled={space.readOnly} value={text} onChange={(e) => setText(e.target.value)} placeholder="*.py, *.sh" aria-label={t("另外同步的文件", "Also sync")} />
          </form>
          <p className="mt-2 text-caption text-faint-foreground">
            {space.readOnly
              ? t("这个空间你只能读，改不了。", "You can only read this space: this can’t be changed.")
              : t("按文件名，* 代表任意字符，用逗号隔开。点开头的文件、exports 和 node_modules 不同步。", "By file name, * for any characters, separated by commas. Hidden files, exports and node_modules never sync.")}
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" disabled={space.readOnly} loading={saving} onClick={() => void save()}>
            {t("保存", "Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Who is signed in, the code while a sign-in waits, or the button that starts one. */
function Account({ state }: { state: SpacesState | null }) {
  const b = turnery.spaces!
  const [starting, setStarting] = React.useState(false)
  if (!state) return null
  if (state.account)
    return (
      <div className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-body">{t(`GitHub：${state.account.login}`, `GitHub: ${state.account.login}`)}</span>
        {!state.remembered && <span className="text-caption text-faint-foreground">{t("退出 Turnery 后要重新登录", "Sign in again after quitting")}</span>}
        <Button size="sm" variant="ghost" onClick={() => void b.signOut()}>
          {t("退出登录", "Sign out")}
        </Button>
      </div>
    )
  if (state.pending)
    return (
      <Callout
        tone="info"
        action={
          <Button size="sm" variant="primary" asChild>
            <a href={state.pending.url} target="_blank" rel="noreferrer">
              {t("打开 GitHub", "Open GitHub")}
            </a>
          </Button>
        }
      >
        <p>{t("在 GitHub 的页面上输入这个码，确认以后这里会自动登录：", "Enter this code on GitHub’s page; this signs in by itself once you confirm:")}</p>
        <p className="mt-1 flex items-center gap-2">
          <span className="font-mono text-title tracking-wider select-all">{state.pending.code}</span>
          <CopyButton value={state.pending.code} iconOnly size="icon-sm" />
        </p>
        {state.pending.offline && <p className="mt-1 text-caption text-warning">{t("连不上 GitHub，正在重试…", "Can’t reach GitHub: trying again…")}</p>}
      </Callout>
    )
  return (
    <div className="space-y-2">
      {state.error && <Callout tone="warning">{state.error}</Callout>}
      <div className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2">
        <span className="min-w-0 flex-1 text-small text-muted-foreground">{t("用 GitHub 登录。Turnery 只能碰装了 Turnery Spaces 的仓库。", "Sign in with GitHub. Turnery can only touch repositories Turnery Spaces is installed on.")}</span>
        <Button
          size="sm"
          variant="primary"
          loading={starting}
          onClick={async () => {
            setStarting(true)
            try {
              await b.signIn()
            } catch (e) {
              notify.error(t(`没能开始登录：${(e as Error).message}`, `Couldn’t start the sign-in: ${(e as Error).message}`))
            } finally {
              setStarting(false)
            }
          }}
        >
          {t("登录 GitHub", "Sign in to GitHub")}
        </Button>
      </div>
    </div>
  )
}
