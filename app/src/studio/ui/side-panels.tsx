import * as React from "react"
import { Check, ChevronRight, CircleHelp, TriangleAlert, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { applyEdit } from "../apply"
import { Input } from "@/components/ui/input"
import { CodeBlock } from "@/components/code-block"
import { toBuild123d } from "../codegen"
import { displayName, type Tree } from "../dsl"
import { drivenFeatures, paramDependents, paramUses, describeUse } from "../param-uses"
import type { Hover } from "../scene"
import type { Studio } from "../studio"
import type { Annotations } from "../use-annotations"
import type { CheckResult } from "../kernel/check"
import { Hint } from "@/components/hint"
import { useWords } from "./host-words"

/**
 * Named parameters: edit a number and the whole tree rebuilds, no model
 * involved. Each says what it is (the note the model wrote) and where it's
 * used; pointing at one lights up the features it drives.
 */
export function ParamsPanel({
  studio,
  onHover,
  annotations,
  canAdd = true,
  shownElsewhere,
}: {
  studio: Studio
  onHover: (h: Hover | null) => void
  annotations?: Annotations
  canAdd?: boolean
  /** Check ids another panel already lists (a practice's card): left out here, not shown twice. */
  shownElsewhere?: readonly string[]
}) {
  const { tree } = studio
  const entries = Object.entries(tree.params)
  const checks = (studio.report?.checks ?? []).filter((c) => !shownElsewhere?.includes(c.id))
  const words = useWords()
  if (!entries.length && !checks.length)
    return (
      <div className="px-2 py-3">
        <p className="flex items-center gap-1 px-2 text-body text-muted-foreground">
          {t("还没有参数", "No parameters yet")}
          <Hint tips={[words.noParams]} />
        </p>
        {canAdd && <NewParam studio={studio} />}
      </div>
    )
  return (
    <div className="space-y-1 px-2 py-3" onMouseLeave={() => onHover(null)}>
      {checks.length > 0 && <Checklist rows={checks} baseline={studio.checkBaseline} rolledBack={!!studio.rollback} onHover={onHover} onFix={annotations?.startMessage} />}
      {entries.length > 0 && (
        <div className="flex h-6 items-center gap-1 px-2 text-caption text-faint-foreground">
          {t(`${entries.length} 个参数`, `${entries.length} ${entries.length === 1 ? "parameter" : "parameters"}`)}
          <Hint label={t("参数怎么用", "How parameters work")} tips={byLocale(["改完按 Enter，整棵特征树按新参数重算。", "指向一个参数，模型上会标出它的尺寸。"], ["Press Enter after a change: the whole feature tree rebuilds with the new value.", "Point at a parameter to see its dimensions on the model."])} />
        </div>
      )}
      {studio.report?.paramError && <p className="px-2 text-small text-destructive">{studio.report.paramError}</p>}
      {entries.map(([k, v]) => {
        const uses = paramUses(tree, k)
        const deps = paramDependents(tree, k)
        const driven = drivenBy(tree, k)
        const { note, shared } = sharedNote(tree, tree.paramNotes?.[k])
        return (
          <ParamRow
            key={k}
            name={k}
            value={v}
            note={note}
            shared={shared}
            uses={[
              ...uses.map((u) => ({ name: displayName(tree, u.feature), detail: describeUse(tree, u) })),
              ...deps.map((d) => t(`参数 ${d}`, `parameter ${d}`)).map((name) => ({ name, detail: name })),
            ]}
            computed={studio.report?.params[k]}
            onCommit={(x) => studio.setParam(k, x)}
            onPoint={(row) => onHover({ ids: driven, label: t(`受 ${k} 影响的特征`, `Features driven by ${k}`), param: k, row })}
          />
        )
      })}
      {canAdd && <NewParam studio={studio} />}
    </div>
  )
}

/** 「＋ 新参数」: a name, a value (a number or an expression of the others) and what it is. One undo step. */
function NewParam({ studio }: { studio: Studio }) {
  const [open, setOpen] = React.useState(false)
  const [name, setName] = React.useState("")
  const [value, setValue] = React.useState("")
  const [note, setNote] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  if (!open)
    return (
      <Button size="sm" variant="ghost" className="mt-1 text-muted-foreground" onClick={() => setOpen(true)}>
        {t("＋ 新参数", "＋ New parameter")}
      </Button>
    )
  const add = async () => {
    const k = name.trim()
    if (!k) return setError(t("要有名字", "It needs a name"))
    if (k in studio.tree.params) return setError(t(`已经有参数「${k}」了`, `There is already a parameter “${k}”`))
    const raw = value.trim()
    if (!raw) return setError(t("要有值", "It needs a value"))
    const v = Number.isFinite(Number(raw)) ? Number(raw) : raw
    const err = await studio.editTree((tree) => applyEdit(tree, "set_params", { set: { [k]: v }, ...(note.trim() ? { notes: { [k]: note.trim() } } : {}) }).tree)
    if (err) return setError(err)
    setOpen(false)
    setName("")
    setValue("")
    setNote("")
    setError(null)
  }
  return (
    <form
      aria-label={t("新参数", "New parameter")}
      className="mt-1 space-y-2 rounded-md border px-2 py-2"
      onSubmit={(e) => {
        e.preventDefault()
        void add()
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Input autoFocus aria-label={t("参数名", "Parameter name")} className="font-mono" placeholder={t("名字，如 L", "Name, e.g. L")} value={name} onChange={(e) => setName(e.target.value)} />
        <Input aria-label={t("参数值", "Parameter value")} className="font-mono tabular" placeholder={t("值，如 60 或 L/2", "Value, e.g. 60 or L/2")} value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <Input aria-label={t("参数说明", "Parameter note")} placeholder={t("说明（可以不写）", "What it is (optional)")} value={note} onChange={(e) => setNote(e.target.value)} />
      {error && <p className="text-caption text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => (setOpen(false), setError(null))}>
          {t("取消", "Cancel")}
        </Button>
        <Button type="submit" size="sm" variant="primary">
          {t("加上", "Add")}
        </Button>
      </div>
    </form>
  )
}

type CheckState = "pass" | "drift" | "fail" | "invalid"

/**
 * 「要求核对 4/5」: the learner's numbers re-measured after every rebuild.
 * A requirement the assistant met that the learner's own edit moved is
 * 「已偏离」 (warning), not an error. What can't be measured is neither, and is said beside the count.
 * Opens by itself when something doesn't hold or can't be measured.
 */
function Checklist({
  rows,
  baseline,
  rolledBack,
  onHover,
  onFix,
}: {
  rows: CheckResult[]
  baseline: Record<string, boolean>
  rolledBack: boolean
  onHover: (h: Hover | null) => void
  /** Hand a failed check over (the desktop's 「给 agent 留备注」); the site has nobody to hand it to. */
  onFix?: (text: string) => void
}) {
  const words = useWords()
  const state = (r: CheckResult): CheckState => (r.pass ? "pass" : r.invalid ? "invalid" : baseline[r.id] ? "drift" : "fail")
  const states = rows.map(state)
  const passed = states.filter((x) => x === "pass").length
  const counted = states.filter((x) => x !== "invalid").length
  const [open, setOpen] = React.useState<boolean | null>(null)
  const unmeasured = rows.length - counted
  const shown = open ?? passed < rows.length
  return (
    <section aria-label={t("要求核对", "Checks")} className="mb-2 rounded-md border px-2 py-1.5">
      <button type="button" className="flex w-full items-center gap-2 text-left text-small" aria-expanded={shown} onClick={() => setOpen(!shown)}>
        <ChevronRight className={cn("size-3.5 shrink-0 transition-transform duration-(--duration-fast)", shown && "rotate-90")} />
        <span className="font-medium">{t("要求核对", "Checks")}</span>
        {counted > 0 && (
          <span className={cn("tabular", passed === counted ? "text-success" : "text-muted-foreground")}>
            {passed}/{counted}
          </span>
        )}
        {unmeasured > 0 && <span className="text-warning">{t(`${unmeasured} 项量不了`, `${unmeasured} can’t be measured`)}</span>}
        {rolledBack && <span className="ml-auto text-caption text-muted-foreground">{t("按最新一步核对", "Checked at the latest step")}</span>}
      </button>
      {shown && (
        <ul className="mt-1 space-y-1">
          {rows.map((r, i) => {
            const st = states[i]
            return (
              <li
                key={r.id}
                className="rounded-sm px-1 py-0.5 text-small hover:bg-accent"
                onMouseEnter={() => onHover(r.faces.length || r.edges.length ? { ids: [], label: t("核对量的位置", "Where the check measures"), faces: r.faces, edges: r.edges } : null)}
              >
                <div className="flex items-start gap-1.5">
                  {st === "pass" ? (
                    <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-label={t("满足", "Met")} />
                  ) : st === "invalid" ? (
                    <CircleHelp className="mt-0.5 size-3.5 shrink-0 text-faint-foreground" aria-label={t("量不了", "Can’t measure")} />
                  ) : st === "drift" ? (
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-label={t("已偏离", "Drifted")} />
                  ) : (
                    <X className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-label={t("不满足", "Not met")} />
                  )}
                  <span className="min-w-0 flex-1">
                    {t(`「${r.said}」`, `“${r.said}”`)}
                    <span className="text-muted-foreground">
                      {st === "pass"
                        ? t(` 实际 ${r.actual}`, ` actual ${r.actual}`)
                        : st === "invalid"
                          ? r.tooComplex
                            ? ` ${r.actual}`
                            : t(` 量不了：${r.actual}`, ` can’t measure: ${r.actual}`)
                          : st === "drift"
                            ? t(` 已偏离：要求 ${r.expected}，现在 ${r.actual}（你改过参数）`, ` drifted: wants ${r.expected}, now ${r.actual} (you changed a parameter)`)
                            : t(` 要求 ${r.expected}，实际 ${r.actual}`, ` wants ${r.expected}, actual ${r.actual}`)}
                    </span>
                  </span>
                </div>
                {st === "fail" && onFix && words.fixCheck && (
                  <Button size="sm" variant="ghost" className="mt-0.5 ml-5 h-6 px-2 text-caption" onClick={() => onFix(t(`核对没通过：「${r.said}」要求 ${r.expected}，现在是 ${r.actual}，请修正。`, `Check failed: “${r.said}” wants ${r.expected}, now ${r.actual}. Please fix it.`))}>
                    {words.fixCheck}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Features a parameter drives, directly or through parameters computed from it. */
function drivenBy(tree: Tree, name: string): string[] {
  const names = new Set([name])
  for (let grew = true; grew; ) {
    grew = false
    for (const n of [...names])
      for (const d of paramDependents(tree, n))
        if (!names.has(d)) {
          names.add(d)
          grew = true
        }
  }
  return [...new Set([...names].flatMap((n) => drivenFeatures(tree, paramUses(tree, n))))]
}

/** How many steps 「用在」 names before 「等 N 处」; the whole list is in its title. */
const USES_SHOWN = 3

/**
 * The desktop marks a parameter from the shared file by ending its note with where it comes from
 * (「（共享：../x.params.json）」, or 「 (shared: …)」 in English): that becomes a badge, the file its title.
 */
function sharedNote(tree: Tree, note: string | undefined): { note?: string; shared?: string } {
  const file = tree.uses
  if (!file || !note) return { note }
  for (const tail of [`（共享：${file}）`, `(shared: ${file})`])
    if (note.endsWith(tail)) return { note: note.slice(0, -tail.length).trim() || undefined, shared: file }
  return { note }
}

function ParamRow({
  name,
  value,
  note,
  shared,
  uses,
  computed,
  onCommit,
  onPoint,
}: {
  name: string
  value: number | string
  note?: string
  /** The shared parameter file it comes from. */
  shared?: string
  /** Each place it's used: the step (or parameter) and, in `detail`, which of its fields. */
  uses: Place[]
  computed?: number
  onCommit: (v: number | string) => Promise<string | null>
  onPoint: (row: HTMLElement) => void
}) {
  const [draft, setDraft] = React.useState(String(value))
  const [error, setError] = React.useState<string | null>(null)
  const [shown, setShown] = React.useState(value)
  if (shown !== value) {
    setShown(value)
    setDraft(String(value))
  }
  const commit = async () => {
    if (draft === String(value)) return
    const n = Number(draft)
    setError(await onCommit(draft.trim() !== "" && Number.isFinite(n) ? n : draft.trim()))
  }
  const isExpr = typeof value === "string"
  return (
    <div className="rounded-md px-2 py-2 transition-colors duration-(--duration-fast) hover:bg-accent focus-within:bg-accent" onMouseEnter={(e) => onPoint(e.currentTarget)} onFocus={(e) => onPoint(e.currentTarget)}>
      <label className="block">
        <span className="flex items-baseline gap-2">
          <span className="font-mono text-small font-medium">{name}</span>
          {note && <span className="min-w-0 truncate text-small text-muted-foreground">{note}</span>}
          {shared && (
            <Badge tone="outline" className="self-center" title={shared}>
              {t("共享", "Shared")}
            </Badge>
          )}
          {isExpr && computed !== undefined && <span className="ml-auto shrink-0 text-caption tabular text-faint-foreground">= {Math.round(computed * 100) / 100}</span>}
        </span>
        <Input
          className="mt-1 font-mono tabular"
          value={draft}
          inputMode={isExpr ? "text" : "decimal"}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") void commit()
            if (e.key === "Escape") setDraft(String(value))
          }}
          aria-invalid={error ? true : undefined}
          aria-label={name}
          aria-description={note}
        />
      </label>
      {error && <span className="mt-1 block text-small text-destructive">{error}</span>}
      <UsedIn uses={uses} />
    </div>
  )
}

type Place = { name: string; detail: string }

/**
 * 「用在：…」: each step once (a sketch's width and height are one place), the first few, then how
 * many in all. Pointed at, the whole list with each step's fields.
 */
function UsedIn({ uses }: { uses: Place[] }) {
  if (!uses.length) return <p className="mt-1 text-caption text-faint-foreground">{t("还没有特征用到它", "No feature uses it yet")}</p>
  const sep = t("、", ", ")
  const names = [...new Set(uses.map((u) => u.name))]
  const details = [...new Set(uses.map((u) => u.detail))].join(sep)
  // Four take no more room than three and 「等 4 处」: only five or more are cut.
  const head = names.length > USES_SHOWN + 1 ? names.slice(0, USES_SHOWN) : names
  return (
    <p className="mt-1 text-caption text-faint-foreground" title={details !== head.join(sep) ? details : undefined}>
      {head.length < names.length
        ? t(`用在：${head.join("、")} 等 ${names.length} 处`, `Used in: ${head.join(", ")} and ${names.length - head.length} more`)
        : t(`用在：${head.join("、")}`, `Used in: ${head.join(", ")}`)}
    </p>
  )
}

/** The same model as build123d code: what the teardowns show, for the learner's own part. */
export function CodePanel({ studio }: { studio: Studio }) {
  const code = React.useMemo(() => toBuild123d(studio.tree, { body: true }), [studio.tree])
  if (!studio.tree.features.length) return <p className="px-4 py-4 text-body text-muted-foreground">{t("建出特征后，这里会显示等价的 build123d 代码。", "Once there are features, the same model shows here as build123d code.")}</p>
  return (
    <div className="px-3 py-3">
      <p className="mb-2 px-1 text-small text-muted-foreground">{t("同一棵特征树写成 build123d 代码。能直接运行的完整文件（含辅助函数）在右上角「导出」里。", "The same feature tree as build123d code. The full runnable file (with helpers) is under Export, top right.")}</p>
      <CodeBlock code={code} className="text-caption" />
    </div>
  )
}
