import * as React from "react"
import { ArrowDown, ArrowUp, Check, Cloud, CloudOff, Folder, LoaderCircle, Plus, TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Callout } from "@/components/ui/callout"
import { CopyButton } from "@/components/ui/copy-button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { RadioGroup } from "@/components/ui/radio-group"
import { notify } from "@/components/ui/toast"
import { useConfirm } from "@/components/ui/confirm-dialog"
import { turnery } from "../bridge"
import type { SpaceRepo, SpacesState, SpaceView } from "../core/protocol"
import type { SyncConflict } from "../core/space"
import { ago, useNow } from "./words"

// Shared spaces in the window (#175): the row at the top of the left panel for a project in a space, the
// dialog for conflicts, and the dialog that signs in to GitHub and adds, removes and uploads to spaces.

/** The engine fetches the space this often while the window is in front. */
const FETCH_EVERY_MS = 5 * 60_000
const FOCUS_FETCH_MS = 60_000
const OPEN = "turnery:open-spaces"
type Mode = "manage" | "upload"

/** Open the spaces dialog from anywhere: the settings, the File menu, the start page. */
export function openSpaces(mode: Mode = "manage") {
  window.dispatchEvent(new CustomEvent(OPEN, { detail: mode }))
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

const plain = (text: string) => text.replace(/^✗ /, "")

/** Sync the open project; a sync that went through says so in a toast. */
async function sync(input: Record<string, unknown> = {}) {
  const r = await turnery.call("space_sync", input).catch((e: Error) => ({ ok: false, text: e.message }))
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

/** What the row says about the project: one word or two, and whether it wants attention. */
function statusOf(s: SpaceView): { text: string; icon: React.ReactNode; tone: "quiet" | "busy" | "warn" } {
  if (s.syncing) return { text: t("正在同步…", "Syncing…"), icon: <LoaderCircle className="animate-spin" />, tone: "busy" }
  if (!s.signedIn) return { text: t("没有登录", "Not signed in"), icon: <CloudOff />, tone: "warn" }
  if (s.gone) return { text: t("空间里已删除", "Removed from the space"), icon: <TriangleAlert />, tone: "warn" }
  if (s.problems.length) return { text: t("空间的文件有问题", "The space’s files fail the checks"), icon: <TriangleAlert />, tone: "warn" }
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
  // A sync the person started that stopped at conflicts asks about them at once, no toast (the snapshot that
  // has them arrives before the answer); any other stop is said in one.
  const [stopped, setStopped] = React.useState<string | null>(null)
  React.useEffect(() => {
    if (stopped === null) return
    if (conflicts) setConflictsOpen(true)
    else notify.error(stopped)
    setStopped(null)
  }, [stopped, conflicts])
  if (!space) return null
  const status = statusOf(space)
  const counts = (space.readOnly ? 0 : space.local) || space.remote
  const label = [space.name, status.text || t(`本机改了 ${space.local} 个，空间有 ${space.remote} 个新改动`, `${space.local} changed here, ${space.remote} new in the space`)].join(" · ")
  const syncNow = async () => {
    const r = await sync()
    if (!r.ok) setStopped(plain(r.text))
  }
  return (
    <div className="mx-2 mb-2 flex h-7 shrink-0 items-center gap-1 rounded-md bg-muted/60 pr-0.5 pl-2 text-small">
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" aria-label={label} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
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
          <Button size="sm" variant="ghost" className="h-6 px-2" disabled={space.syncing} onClick={() => void syncNow()} title={counts ? undefined : t("从空间抓取并同步", "Fetch from the space and sync")}>
            {t("同步", "Sync")}
          </Button>
        )
      )}
      <ConflictDialog open={conflictsOpen} onOpenChange={setConflictsOpen} conflicts={space.conflicts} />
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
      {space.readOnly && line(t("这个空间你只能读：能拉取，不能推送。", "You can only read this space: changes come in, none go out."))}
      {!space.signedIn && (
        <Callout tone="warning" action={<Button size="sm" onClick={() => openSpaces()}>{t("登录", "Sign in")}</Button>}>
          {t("登录 GitHub 才能同步。", "Sign in to GitHub to sync.")}
        </Callout>
      )}
      {space.offline && <Callout tone="neutral">{t(`上次抓取没成功：${space.offline}`, `The last fetch failed: ${space.offline}`)}</Callout>}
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
          {t("空间里这个项目的文件没通过检查，同步不会写入任何文件：", "The space’s files for this project fail the checks, so a sync writes nothing:")}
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
      {!space.readOnly && space.local > 0 && line(t(`本机改了 ${space.local} 个文件，还没推送。`, `${space.local} file(s) changed here, not pushed yet.`))}
      {space.remote > 0 && line(space.authors.length ? t(`${space.authors.join("、")} 改了 ${space.remote} 个文件。`, `${space.authors.join(", ")} changed ${space.remote} file(s).`) : t(`空间里有 ${space.remote} 个文件改了。`, `${space.remote} file(s) changed in the space.`))}
      {space.tooBig.length > 0 && (
        <p className="text-muted-foreground">
          {t("太大，不同步：", "Too big, not synced: ")}
          <span className="break-all">{space.tooBig.slice(0, 5).join(t("、", ", "))}</span>
        </p>
      )}
      <p className="text-caption text-faint-foreground">
        {[space.syncedAt ? t(`上次同步 ${ago(space.syncedAt, now)}`, `Synced ${ago(space.syncedAt, now)}`) : t("还没同步过", "Never synced"), space.fetchedAt ? t(`抓取于 ${ago(space.fetchedAt, now)}`, `fetched ${ago(space.fetchedAt, now)}`) : ""].filter(Boolean).join(t("，", ", "))}
      </p>
    </>
  )
}

type Choice = "mine" | "theirs" | "both"

/** Both sides changed these files: for each, keep this machine's, take the space's, or keep both; then sync. */
function ConflictDialog({ open, onOpenChange, conflicts }: { open: boolean; onOpenChange: (open: boolean) => void; conflicts: SyncConflict[] }) {
  const [choices, setChoices] = React.useState<Record<string, Choice>>({})
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    if (open) setChoices({})
  }, [open])
  const all = conflicts.every((c) => choices[c.path])
  const options = (c: SyncConflict): { value: Choice; label: string }[] =>
    c.kind === "both"
      ? [
          { value: "mine", label: t("用我的", "Mine") },
          { value: "theirs", label: t("用对方的", "Theirs") },
          { value: "both", label: t("两份都留", "Keep both") },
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
    c.kind === "both" ? t("两边都改了", "Changed on both sides") : c.kind === "gone-there" ? t("空间里删了，你这里改了", "Deleted in the space, changed here") : t("你这里删了，空间里改了", "Deleted here, changed in the space")
  const apply = async () => {
    setBusy(true)
    try {
      const r = await sync({ resolve: choices })
      if (r.ok) onOpenChange(false)
      else notify.error(plain(r.text))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader title={t("两边都改了的文件", "Files changed on both sides")} description={t("每个文件选一边。两份都留时，对方的用原名，你的那份名字后面带上你的 GitHub 名。", "Choose a side for each. Keeping both: theirs keeps the name, yours gets your GitHub name after it.")} />
        <DialogBody>
          <ul className="flex flex-col divide-y">
            {conflicts.map((c) => (
              <li key={c.path} className="flex flex-col gap-1.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-body" title={c.path}>
                    {c.path}
                  </p>
                  <p className="text-caption text-faint-foreground">{why(c)}</p>
                </div>
                <RadioGroup<Choice> aria-label={c.path} className="flex-row flex-wrap gap-x-5" value={choices[c.path]} onValueChange={(v) => setChoices((x) => ({ ...x, [c.path]: v }))} options={options(c)} />
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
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

/** Rendered once: the spaces dialog, opened by openSpaces(). `project`: the window's project, for uploading. */
export function SpacesHost({ project }: { project: { root: string; name: string; space: boolean } | null }) {
  const [mode, setMode] = React.useState<Mode | null>(null)
  React.useEffect(() => {
    const on = (e: Event) => setMode(((e as CustomEvent).detail as Mode) ?? "manage")
    window.addEventListener(OPEN, on)
    return () => window.removeEventListener(OPEN, on)
  }, [])
  if (!turnery.spaces) return null
  return <SpacesDialog mode={mode} onClose={() => setMode(null)} project={project} />
}

function SpacesDialog({ mode, onClose, project }: { mode: Mode | null; onClose: () => void; project: { root: string; name: string; space: boolean } | null }) {
  const state = useSpaces()
  const [repos, setRepos] = React.useState<SpaceRepo[] | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const { confirm, element: confirmEl } = useConfirm()
  const b = turnery.spaces!
  const signedIn = Boolean(state?.account)
  const open = mode !== null
  const upload = mode === "upload"
  const loadRepos = React.useCallback(() => {
    setRepos(null)
    void b
      .repos()
      .then(setRepos)
      .catch((e: Error) => {
        setRepos([])
        notify.error(t(`读不到仓库：${e.message}`, `Couldn’t list the repositories: ${e.message}`))
      })
  }, [b])
  React.useEffect(() => {
    if (open && signedIn && !upload) loadRepos()
  }, [open, signedIn, upload, loadRepos])
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try {
      await fn()
    } finally {
      setBusy(null)
    }
  }
  const add = (id: string) =>
    run(id, async () => {
      const r = await b.add(id)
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
  const spaces = state?.spaces ?? []
  const writable = spaces.filter((s) => !s.readOnly)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader
          title={upload ? t(`把「${project?.name ?? ""}」上传到共享空间`, `Upload “${project?.name ?? ""}” to a shared space`) : t("共享空间", "Shared spaces")}
          description={
            upload
              ? t("项目会搬进空间的文件夹，本机历史跟着走，然后同步一次。本机只留空间里这一份。", "The project moves into the space’s folder with its history, then syncs. The copy in the space is the only one here afterwards.")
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
                          <Button size="sm" variant="ghost" disabled={Boolean(busy)} loading={busy === s.id} onClick={() => void remove(s.id, s.name)}>
                            {t("移除", "Remove")}
                          </Button>
                        </div>
                        <p className="truncate text-caption text-faint-foreground">{s.id}</p>
                        {s.projects.length > 0 && (
                          <ul className="mt-1.5 flex flex-col">
                            {s.projects.map((p) => (
                              <li key={p.root}>
                                <button
                                  type="button"
                                  className="flex w-full items-center gap-2 rounded-sm px-1 py-1 text-left text-small outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                                  onClick={async () => {
                                    if (await turnery.openProjectAt(p.root).catch(() => false)) onClose()
                                  }}
                                >
                                  <Folder className="size-3.5 shrink-0 text-faint-foreground" />
                                  <span className="truncate">{p.name}</span>
                                </button>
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
                            <Button size="sm" disabled={Boolean(busy)} loading={busy === r.id} onClick={() => void add(r.id)}>
                              <Plus />
                              {t("添加", "Add")}
                            </Button>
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
