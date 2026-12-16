// The fields a feature's form is built from (features/<op>/form.tsx): numbers and expressions, points,
// planes, axes, the features before it, and selections picked on the model.
import * as React from "react"
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Segmented } from "@/components/ui/segmented"
import { Select } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { OpIcon } from "@/components/op-icon"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { displayName, TOOL_OPS, type Feature, type Tree } from "../dsl"
import { ExprError, parse } from "../expr"
import type { Draft } from "../feature-forms"
import { iconOf } from "../feature-icon"
import { getIn, numText, parseNum } from "../features/form"
import { selectorWords } from "../selector-words"
import type { Studio } from "../studio"
import type { Reselect } from "../use-reselect"

/** What a form's fields work on: the draft, where it goes in the tree, and how to change it. */
export type FormCtx = {
  tree: Tree
  draft: Draft
  /** The feature's place in the tree (where it will go, before it's in). */
  at: number
  set: (path: (string | number)[], value: unknown) => void
  reselect?: Reselect
  studio: Studio
  busy: boolean
}

/** Settings an agent wrote that the form doesn't show: kept as they are. */
export function Kept({ names }: { names: string[] }) {
  return <p className="text-caption text-faint-foreground">{t(`还有 ${names.join("、")} 的设置：表单里不改，原样保留。`, `This step also sets ${names.join(", ")}: kept as it is, the form doesn’t change it.`)}</p>
}

export function Row({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-caption text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

export function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <label htmlFor={id} className="text-small">
        {label}
      </label>
    </div>
  )
}

/** A number or an expression of the parameters (`L/2`, `t*2`). Empty leaves an optional field out. */
export function NumField({ ctx, path, label, optional = false, placeholder, compact = false }: { ctx: FormCtx; path: (string | number)[]; label: string; optional?: boolean; placeholder?: string; compact?: boolean }) {
  const value = getIn(ctx.draft, path)
  const [text, setText] = React.useState(numText(value))
  const [shown, setShown] = React.useState(value)
  const [error, setError] = React.useState<string | null>(null)
  // Changed from elsewhere (the dimension on the model, undo): show the new value.
  if (shown !== value) {
    setShown(value)
    if (parseNum(text) !== value) setText(numText(value))
  }
  const change = (s: string) => {
    setText(s)
    const v = parseNum(s)
    if (v === undefined) {
      if (!optional) return setError(t("要填一个数", "Needs a number"))
      setError(null)
      setShown(undefined)
      return ctx.set(path, undefined)
    }
    if (typeof v === "string") {
      try {
        parse(v)
      } catch (e) {
        return setError(e instanceof ExprError ? e.message : String(e))
      }
    }
    setError(null)
    setShown(v)
    ctx.set(path, v)
  }
  const input = (
    <Input
      aria-label={label}
      className={cn("h-8 font-mono tabular", compact && "min-w-0")}
      inputMode="decimal"
      placeholder={placeholder}
      value={text}
      aria-invalid={Boolean(error)}
      onChange={(e) => change(e.target.value)}
    />
  )
  if (compact) return input
  return (
    <Row label={label}>
      {input}
      {error && <p className="text-caption text-destructive">{error}</p>}
    </Row>
  )
}

export function Vec2Field({ ctx, path, label }: { ctx: FormCtx; path: (string | number)[]; label: string }) {
  const v = getIn(ctx.draft, path) as unknown[] | undefined
  // Leaving a center out means [0, 0]: write both once either is typed.
  const sub: FormCtx = { ...ctx, draft: { ...ctx.draft, __v: v ?? [0, 0] } as Draft, set: (p, x) => ctx.set(path, Object.assign([...(v ?? [0, 0])], { [p[1] as number]: x ?? 0 })) }
  return (
    <Row label={label}>
      <div className="grid grid-cols-2 gap-2">
        <NumField ctx={sub} path={["__v", 0]} label={`${label} x`} compact />
        <NumField ctx={sub} path={["__v", 1]} label={`${label} y`} compact />
      </div>
    </Row>
  )
}

const PLANES = () => [
  { value: "XY", label: t("上视 XY", "Top XY") },
  { value: "XZ", label: t("前视 XZ", "Front XZ") },
  { value: "YZ", label: t("右视 YZ", "Right YZ") },
]

export function PlaneNameField({ ctx, path, label }: { ctx: FormCtx; path: (string | number)[]; label: string }) {
  return (
    <Row label={label}>
      <Segmented size="sm" aria-label={label} value={(getIn(ctx.draft, path) as string | undefined) ?? "XY"} options={PLANES()} onValueChange={(v) => ctx.set(path, v)} />
    </Row>
  )
}

export function AxisField({ ctx, path, label }: { ctx: FormCtx; path: (string | number)[]; label: string }) {
  return (
    <Row label={label}>
      <Segmented size="sm" aria-label={label} value={(getIn(ctx.draft, path) as string | undefined) ?? "Z"} options={["X", "Y", "Z"].map((a) => ({ value: a, label: a }))} onValueChange={(v) => ctx.set(path, v)} />
    </Row>
  )
}

export function DirField({ ctx, path, label }: { ctx: FormCtx; path: (string | number)[]; label: string }) {
  return (
    <Row label={label}>
      <Select aria-label={label} value={(getIn(ctx.draft, path) as string | undefined) ?? "+X"} options={["+X", "-X", "+Y", "-Y", "+Z", "-Z"].map((v) => ({ value: v, label: v }))} onValueChange={(v) => ctx.set(path, v)} />
    </Row>
  )
}

/** The sketch an extrude or a revolve is made from: one of the sketches before it. */
export function SketchField({ ctx }: { ctx: FormCtx }) {
  const sketches = ctx.tree.features.slice(0, ctx.at).filter((f) => f.op === "sketch")
  return (
    <Row label={t("草图", "Sketch")}>
      <Select
        aria-label={t("草图", "Sketch")}
        value={(ctx.draft.sketch as string | undefined) ?? ""}
        placeholder={t("选一个草图", "Choose a sketch")}
        options={sketches.map((s) => ({ value: s.id, label: displayName(ctx.tree, s) }))}
        onValueChange={(v) => ctx.set(["sketch"], v)}
      />
    </Row>
  )
}

/** Features to copy (a pattern, a mirror): the adds, cuts and holes before it. */
export function ToolsField({ ctx, optional = false }: { ctx: FormCtx; optional?: boolean }) {
  const choices = ctx.tree.features.slice(0, ctx.at).filter((f) => TOOL_OPS.includes(f.op))
  return <ListField ctx={ctx} path={["features"]} label={optional ? t("镜像哪些特征（不选就是整个实体）", "Which features (none: the whole solid)") : t("复制哪些特征", "Which features to copy")} choices={choices} optional={optional} />
}

/** Some of the steps before it, kept in the tree's order. */
export function ListField({ ctx, path, label, choices, optional = false }: { ctx: FormCtx; path: (string | number)[]; label: string; choices: Feature[]; optional?: boolean }) {
  const picked = (getIn(ctx.draft, path) as string[] | undefined) ?? []
  const toggle = (id: string, on: boolean) => {
    const next = choices.map((c) => c.id).filter((x) => (x === id ? on : picked.includes(x)))
    ctx.set(path, next.length || !optional ? next : undefined)
  }
  return (
    <Row label={label}>
      {choices.length ? (
        <ul className="space-y-1">
          {choices.map((c) => {
            const id = `${path.join(".")}-${c.id}`
            return (
              <li key={c.id} className="flex items-center gap-2">
                <Checkbox id={id} checked={picked.includes(c.id)} onCheckedChange={(on) => toggle(c.id, on === true)} />
                <label htmlFor={id} className="flex min-w-0 items-center gap-1.5">
                  <OpIcon op={iconOf(c)} className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{displayName(ctx.tree, c)}</span>
                </label>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("前面还没有可选的步骤", "No steps before this one to choose")}</p>
      )}
    </Row>
  )
}

/** Faces or edges, picked on the body this step starts from; the kernel finds the words for them. */
export function PickField({ ctx, path, kind, label, onPicked }: { ctx: FormCtx; path: (string | number)[]; kind: "face" | "edge"; label: string; onPicked?: (selector: Record<string, unknown>) => void }) {
  const { reselect, draft, tree } = ctx
  const value = getIn(draft, path)
  const state = reselect?.state
  const active = state && state.feature === draft.id && state.field.join(".") === path.join(".") ? state : null
  const start = () =>
    void reselect?.start(draft.id, path, kind, value, {
      index: ctx.at,
      onApply: (sel) => {
        ctx.set(path, sel)
        onPicked?.(sel)
      },
    })
  const what = kind === "edge" ? t("边", "edges") : t("面", "faces")
  return (
    <Row label={label}>
      {active ? (
        <div className="rounded-md border border-primary p-2.5">
          <p>
            {active.result === undefined
              ? t("正在找共同的描述…", "Finding a shared description…")
              : active.result
                ? selectorWords(active.result.selector, kind, tree, true)
                : active.hashes.length
                  ? t(`这 ${active.hashes.length} ${kind === "edge" ? "条边" : "个面"}找不到一句共同的描述：少选几个，或者分成两步`, `No single description fits these ${active.hashes.length} ${what}: pick fewer, or split it into two steps`)
                  : t(`在模型上点要选的${what}`, `Click the ${what} to pick on the model`)}
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={reselect!.cancel}>
              {t("取消", "Cancel")}
            </Button>
            <Button size="sm" variant="primary" disabled={!active.result} onClick={() => void reselect!.apply()}>
              {t("应用", "Apply")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-2">
          <p className={cn("min-w-0 flex-1", !value && "text-muted-foreground")}>{value ? selectorWords(value, kind, tree, true) : t(`还没选${what}`, `No ${what} picked yet`)}</p>
          <Button size="sm" variant="secondary" disabled={ctx.busy || !reselect || Boolean(state)} onClick={start}>
            {value ? t("在模型上重选", "Re-pick on the model") : t("在模型上选", "Pick on the model")}
          </Button>
        </div>
      )}
    </Row>
  )
}

/** A sketch plane, or the plane a hole opens on: a datum plane (moved, tilted), or a face of the solid. */
export function PlaneField({ ctx, path, label }: { ctx: FormCtx; path: (string | number)[]; label: string }) {
  const on = (getIn(ctx.draft, path) as Record<string, unknown> | undefined) ?? { plane: "XY" }
  const onFace = on.face !== undefined
  const tilt = on.tilt as { axis: string; angle: unknown } | undefined
  const p = (k: string) => [...path, k]
  // Where a face looks decides which datum plane's coordinates the sketch uses (parallel faces).
  const planeFor = (sel: Record<string, unknown>) => {
    const n = String(sel.normal ?? "")
    return n.endsWith("Z") ? "XY" : n.endsWith("Y") ? "XZ" : n.endsWith("X") ? "YZ" : undefined
  }
  return (
    <div className="space-y-3">
      <Row label={label}>
        <Segmented
          size="sm"
          aria-label={label}
          value={onFace ? "face" : "plane"}
          options={[
            { value: "plane", label: t("基准面", "Datum plane") },
            { value: "face", label: t("实体的面", "A face") },
          ]}
          onValueChange={(v) => ctx.set(path, v === "face" ? { plane: on.plane ?? "XY", face: { normal: "+Z", extreme: "+Z" } } : { plane: on.plane ?? "XY" })}
        />
      </Row>
      {onFace ? (
        <PickField
          ctx={ctx}
          path={p("face")}
          kind="face"
          label={t("贴在哪个面上", "Which face")}
          onPicked={(sel) => {
            const plane = planeFor(sel)
            if (plane) ctx.set(p("plane"), plane)
          }}
        />
      ) : (
        <>
          <PlaneNameField ctx={ctx} path={p("plane")} label={t("哪个基准面", "Which datum plane")} />
          <SwitchRow
            label={t("倾斜", "Tilted")}
            checked={Boolean(tilt)}
            onChange={(v) => ctx.set(p("tilt"), v ? { axis: on.plane === "YZ" ? "Y" : "X", angle: 30 } : undefined)}
          />
          {tilt && (
            <div className="grid grid-cols-2 gap-3">
              <AxisField ctx={ctx} path={p("tilt").concat("axis")} label={t("绕哪根轴转", "Turned about")} />
              <NumField ctx={ctx} path={p("tilt").concat("angle")} label={t("角度", "Angle")} />
            </div>
          )}
        </>
      )}
      <NumField ctx={ctx} path={p("offset")} label={onFace ? t("离这个面再偏移", "Offset from the face") : t("偏移", "Offset")} optional placeholder="0" />
    </div>
  )
}

/** A list of [x, y]: hole centers, a polyline's corners. */
export function PointsField({ ctx, path, label, min }: { ctx: FormCtx; path: (string | number)[]; label: string; min: number }) {
  const points = (getIn(ctx.draft, path) as unknown[][] | undefined) ?? []
  const move = (i: number, by: -1 | 1) => {
    const next = [...points]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    ctx.set(path, next)
  }
  return (
    <Row label={label}>
      <ol className="space-y-1.5">
        {points.map((_, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <span className="w-4 shrink-0 text-right text-caption text-faint-foreground tabular">{i + 1}</span>
            <NumField ctx={ctx} path={[...path, i, 0]} label={t(`第 ${i + 1} 点 x`, `Point ${i + 1} x`)} compact />
            <NumField ctx={ctx} path={[...path, i, 1]} label={t(`第 ${i + 1} 点 y`, `Point ${i + 1} y`)} compact />
            {points.length > 2 && min >= 3 && (
              <>
                <IconButton label={t("上移", "Move up")} size="icon-sm" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </IconButton>
                <IconButton label={t("下移", "Move down")} size="icon-sm" disabled={i === points.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </IconButton>
              </>
            )}
            <IconButton label={t(`删掉第 ${i + 1} 点`, `Remove point ${i + 1}`)} size="icon-sm" disabled={points.length <= min} onClick={() => ctx.set(path, points.filter((_, j) => j !== i))}>
              <Trash2 />
            </IconButton>
          </li>
        ))}
      </ol>
      <Button size="sm" variant="ghost" className="-ml-2 self-start" onClick={() => ctx.set(path, [...points, [...((points.at(-1) as unknown[]) ?? [0, 0])]])}>
        <Plus />
        {t("加一个点", "Add a point")}
      </Button>
    </Row>
  )
}
