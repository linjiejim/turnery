import * as React from "react"
import { X } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OpIcon } from "@/components/op-icon"
import { t } from "@/lib/i18n"
import { applyEdit, replaceFeature } from "../apply"
import { displayName, opLabel, type Feature } from "../dsl"
import { clean, insertAt, missing, setIn, startDraft, type Draft, type MenuItem } from "../feature-forms"
import { iconOf } from "../feature-icon"
import { FORMS } from "../features/forms"
import { UI, type OpForm } from "../features/ui"
import type { Studio } from "../studio"
import type { Reselect } from "../use-reselect"
import { Row, type FormCtx } from "./form-fields"

/** What opened the form: 「＋」 (a new feature, after the step rolled back to) or 「编辑」 on a step. */
export type FormRequest = { mode: "new"; item: MenuItem; after: string | null } | { mode: "edit"; id: string }

/** How long typing rests before the model rebuilds. */
const SETTLE_MS = 300

/** JSON with sorted keys: the tree's copy of a feature comes back in the schema's key order. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x))

/**
 * Making or editing a step by hand, in the side panel where a step's details show. Every change
 * rebuilds the model (after a short pause); all of one form's changes are one step to undo. 取消
 * takes them back; 完成 keeps them. A draft that still lacks something (a fillet's edges) stays out
 * of the tree until it has it.
 */
export function FeatureForm({ studio, request, reselect, busy, onDone }: { studio: Studio; request: FormRequest; reselect?: Reselect; busy: boolean; onDone: (id: string | null) => void }) {
  const [init] = React.useState(() => {
    const tree = studio.treeRef.current
    if (request.mode === "edit") {
      const at = tree.features.findIndex((f) => f.id === request.id)
      const f = tree.features[at]
      return { draft: structuredClone(f) as unknown as Draft, at, original: f as Feature | null }
    }
    const at = insertAt(tree, request.after)
    return { draft: startDraft(tree, studio.report, request.item, at), at, original: null as Feature | null }
  })
  const [group] = React.useState(() => `form-${Math.random().toString(36).slice(2, 10)}`)
  const [draft, setDraft] = React.useState<Draft>(init.draft)
  const [error, setError] = React.useState<string | null>(null)
  /** What the tree holds of this feature now, as `canon` (null: not in it yet); the ref is for the writes in flight. */
  const [committedNow, setCommittedNow] = React.useState<string | null>(init.original ? canon(init.original) : null)
  const committed = React.useRef(committedNow)
  React.useLayoutEffect(() => {
    committed.current = committedNow
  }, [committedNow])
  const inTree = committedNow !== null
  /** The write in flight, so its own echo from the engine isn't taken for a change from elsewhere. */
  const [sending, setSending] = React.useState<string | null>(null)
  /** The form wrote something itself (an outside change it only showed is not its to take back). */
  const wrote = React.useRef(false)
  const latest = React.useRef(draft)
  const studioRef = React.useRef(studio)
  React.useLayoutEffect(() => {
    latest.current = draft
    studioRef.current = studio
  })
  const closed = React.useRef(false)
  const queue = React.useRef<Promise<unknown>>(Promise.resolve())
  const after = request.mode === "new" ? request.after : null

  /** Write the latest draft (if it's complete and changed); resolves to why it didn't go in, or null. */
  const commit = React.useCallback((): Promise<string | null> => {
    const run = queue.current.then(async () => {
      const d = clean(latest.current)
      if (missing(d)) return null
      const json = canon(d)
      if (json === committed.current) return null
      const s = studioRef.current
      setSending(json)
      const err = await s.editTree(
        (tree) => {
          if (tree.features.some((f) => f.id === d.id)) return replaceFeature(tree, d)
          const { op, ...rest } = d
          return applyEdit(tree, op, { ...rest, ...(after ? { after } : {}) }).tree
        },
        { group },
      )
      setSending(null)
      if (err) {
        setError(err)
        return err
      }
      setError(null)
      const first = committed.current === null
      committed.current = json
      wrote.current = true
      setCommittedNow(json)
      // Put in among the steps: the view goes to it, not to the latest model.
      if (first && after) s.showFeature(d.id)
      return null
    })
    queue.current = run
    return run
  }, [group, after])

  React.useEffect(() => {
    if (closed.current) return
    const timer = window.setTimeout(() => void commit(), SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [draft, commit])
  // Closed some other way (another step clicked): what was typed last still counts. On a part switch the
  // host remounts the timeline, and `editTree` refuses a write made for the part no longer shown.
  React.useEffect(
    () => () => {
      if (!closed.current) void commit()
    },
    [commit],
  )

  // The feature changed from elsewhere (its dimension on the model, the agent, undo): the form shows that.
  // Gone altogether (undone, deleted): the form closes.
  const own = studio.tree.features.find((f) => f.id === draft.id)
  const ownJson = own ? canon(own) : null
  const [seenJson, setSeenJson] = React.useState(ownJson)
  const [gone, setGone] = React.useState(false)
  if (ownJson !== seenJson) {
    setSeenJson(ownJson)
    if (ownJson !== committedNow && ownJson !== sending) {
      if (ownJson === null) setGone(committedNow !== null)
      else {
        setCommittedNow(ownJson)
        setDraft(structuredClone(own) as unknown as Draft)
      }
    }
  }
  React.useEffect(() => {
    if (!gone) return
    closed.current = true
    onDone(null)
  }, [gone, onDone])

  const picking = reselect?.state?.feature === draft.id ? reselect.state : null
  const done = async () => {
    if (picking) reselect?.cancel()
    // The last edit didn't go in: say why and stay.
    if (await commit()) return
    closed.current = true
    onDone(committed.current !== null ? draft.id : null)
  }
  /**
   * The feature as it was before the form (gone, for a new one), written in the form's group: with nothing
   * else changed since, the engine is back where the form started and keeps no step for it at all; with
   * something in between (the agent's edit), that stays and this is a step of its own.
   */
  const cancel = async () => {
    if (picking) reselect?.cancel()
    closed.current = true
    await queue.current
    if (wrote.current && committed.current !== (init.original ? canon(init.original) : null)) {
      const original = init.original
      const err = await studioRef.current.editTree(
        (tree) => {
          const here = tree.features.some((f) => f.id === draft.id)
          if (!here) return tree
          if (original) return { ...tree, features: tree.features.map((f) => (f.id === original.id ? original : f)) }
          return applyEdit(tree, "delete_feature", { id: draft.id }).tree
        },
        { group },
      )
      if (err) {
        closed.current = false
        return setError(err)
      }
    }
    onDone(request.mode === "edit" ? request.id : null)
  }

  const tree = studio.tree
  const index = tree.features.findIndex((f) => f.id === draft.id)
  const at = index >= 0 ? index : init.at
  const result = index >= 0 ? studio.report?.features[index] : undefined
  const lack = missing(clean(draft))
  const set = (path: (string | number)[], value: unknown) => setDraft((d) => setIn(d, path, value))
  const ctx: FormCtx = { tree, draft, at, set, reselect, studio, busy }
  const name = inTree && index >= 0 ? displayName(tree, tree.features[index]) : (draft.name as string | undefined) || opLabel(draft.op)

  // Esc: done (the edits are already in the model); not while typing or picking.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || reselect?.state || (e.target as HTMLElement)?.closest?.("input, textarea, select, [role=menu], [role=listbox]")) return
      e.preventDefault()
      void done()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  // A selection to make before anything is built: its box is on from the start.
  const autoPick = React.useRef(request.mode === "new")
  React.useEffect(() => {
    if (!autoPick.current || !reselect) return
    autoPick.current = false
    const field = (UI[draft.op].form as OpForm).pickFirst ?? null
    if (field) void reselect.start(draft.id, [field], field === "edges" ? "edge" : "face", undefined, { index: init.at, onApply: (sel) => set([field], sel) })
  })

  return (
    <div role="dialog" aria-label={request.mode === "new" ? t(`新建${opLabel(draft.op)}`, `New ${opLabel(draft.op).toLowerCase()}`) : t(`编辑「${name}」`, `Edit “${name}”`)} className="pointer-events-auto absolute inset-0 flex flex-col bg-background text-small">
      <header className="shrink-0 border-b px-4 py-3">
        <div className="flex h-6 items-center gap-2 text-caption text-faint-foreground">
          <span className="tabular">{t(`第 ${at + 1} 步`, `Step ${at + 1}`)}</span>
          <span>{request.mode === "new" ? t("新建", "New") : t("编辑", "Editing")}</span>
          <span className="font-mono">{draft.id}</span>
          <IconButton label={t("取消", "Cancel")} size="icon-sm" className="-mr-2 ml-auto" onClick={() => void cancel()}>
            <X />
          </IconButton>
        </div>
        <h2 className="mt-1 flex items-center gap-2 text-title font-medium">
          <OpIcon op={iconOf(draft as unknown as Feature)} className="size-5 shrink-0 text-muted-foreground" />
          <Input
            aria-label={t("步骤名", "Step name")}
            className="h-8 min-w-0 flex-1 text-title font-medium"
            maxLength={40}
            placeholder={name}
            value={(draft.name as string | undefined) ?? ""}
            onChange={(e) => set(["name"], e.target.value || undefined)}
          />
        </h2>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <Fields ctx={ctx} />
        <Row label={t("设计意图", "Design intent")}>
          <Input aria-label={t("设计意图", "Design intent")} placeholder={t("为什么这样做（可以不写）", "Why it’s done this way (optional)")} value={(draft.intent as string | undefined) ?? ""} onChange={(e) => set(["intent"], e.target.value || undefined)} />
        </Row>
        <div aria-live="polite" className="space-y-1">
          {lack && !picking && <p className="text-muted-foreground">{lack}</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {!error && (result?.state === "error" || result?.state === "skipped") && (
            <div role="alert" className="text-destructive">
              {result.message ?? t("前面的步骤失败了，这一步没有重建", "An earlier step failed, so this one wasn’t rebuilt")}
              {result.hint && <div className="mt-0.5 text-muted-foreground">{result.hint}</div>}
            </div>
          )}
          {!error && result?.state === "ok" && result.summary && <p className="text-muted-foreground">{result.summary}</p>}
          {result?.warnings?.map((w) => (
            <p key={w} className="text-warning">
              {w}
            </p>
          ))}
        </div>
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t px-4 py-2.5">
        <span className="text-caption text-faint-foreground">{t("改动会直接重建；整张表单是一步撤销", "Changes rebuild right away; the whole form is one undo step")}</span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void cancel()}>
          {t("取消", "Cancel")}
        </Button>
        <Button size="sm" variant="primary" disabled={busy || (!inTree && Boolean(lack))} onClick={() => void done()}>
          {t("完成", "Done")}
        </Button>
      </footer>
    </div>
  )
}

/** The fields of each kind of step (features/<op>/form.tsx). */
function Fields({ ctx }: { ctx: FormCtx }) {
  const Own = FORMS[ctx.draft.op]
  return <Own ctx={ctx} />
}
