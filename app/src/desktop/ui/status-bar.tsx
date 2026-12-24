import * as React from "react"
import { StatusDot } from "@/components/ui/badge"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import type { SelectionSize } from "../use-sizes"
import type { DocState, PickRequest, Snapshot } from "../core/protocol"
import { SettingsButton } from "./settings"
import { AgentStatus } from "./title-bar"
import { agentActive, ago, useNow } from "./words"

/** Where a status item leads: a panel, the first step that didn't build, or how to plug an agent in. */
export type StatusTarget = "activity" | "failed" | "params" | "notes" | "setup"

/**
 * The strip along the bottom: how things stand, with view and settings pinned on the right. Who is working on the model, whether
 * it built, how many of the stated requirements hold, notes waiting, and whether the latest changes are in a saved version.
 * Each item says itself in a few words; the panels hold the detail, and an item with one clear place to
 * go (the activity, the failed step, the checks, the notes) goes there when clicked.
 */
export function StatusBar({ snapshot, restoring, onCancel, doc, pick, size, onGo, agentSeen = true, sheet = false, onSheet }: {
  snapshot: Snapshot | null
  restoring?: boolean
  onCancel?: () => void
  doc: DocState | null
  pick: PickRequest | null
  /** How big what is selected is (null: nothing, or not measured yet). */
  size?: SelectionSize | null
  onGo: (to: StatusTarget) => void
  agentSeen?: boolean
  /** 「工程图」 over the 3D view: switched now and then, so it lives down here, at the far right. */
  sheet?: boolean
  onSheet?: (on: boolean) => void
}) {
  const now = useNow()
  const kernel = snapshot?.kernel
  const loading = snapshot?.loading
  const report = doc?.report
  const failed = report?.features.filter((f) => f.state === "error").length ?? 0
  const all = report?.checks ?? []
  const checks = all.filter((c) => !c.invalid)
  const passed = checks.filter((c) => c.pass).length
  // Neither met nor failed: said beside the count, or 「4/4」 reads as all of them.
  const unmeasured = all.length - checks.length
  const openNotes = doc?.notes.filter((n) => n.status === "open").length ?? 0
  const last = doc?.changes[0]
  // The desktop app keeps the project's versions: the strip says whether what is on screen is saved. The website's workbench has none.
  const history = snapshot?.history && snapshot.project ? snapshot.history : null
  return (
    // Under the model only (the panels beside it run the full height): as it narrows, the less useful items give way first.
    <footer className="@container flex h-7 shrink-0 items-center gap-2 border-t pr-1.5 pl-3 text-caption whitespace-nowrap text-muted-foreground select-none" aria-label={t("状态", "Status")}>
      <div className="flex min-w-0 flex-1 items-center gap-4 overflow-x-auto px-1 [scrollbar-width:none] @max-xl:gap-2">
        {agentActive(snapshot, pick) && (
          <Go label={agentSeen ? t("看动态", "Show activity") : t("接入 Agent", "Connect an agent")} onClick={() => onGo(agentSeen ? "activity" : "setup")}>
            <AgentStatus snapshot={snapshot} pick={pick} className="text-caption" />
          </Go>
        )}
        {/* With a model opening, its card in the view already says it's loading. */}
        {kernel?.phase === "loading" && !doc && !loading && <Item><Spinner className="size-3" />{t("正在准备建模", "Getting modeling ready")}</Item>}
        {kernel?.phase === "error" && <StatusDot className="text-caption" tone="danger">{t("建模出错", "Modeling error")}</StatusDot>}
        {doc && (
          <>
            {restoring ? (
              <Item>
                <Spinner className="size-3" />
                {t("正在加载完整模型", "Loading the full model")}
                {loading?.progress && loading.progress.total > 0 && <span className="tabular">{loading.progress.completed}/{loading.progress.total}</span>}
                {onCancel && <button type="button" className="ml-1 text-foreground hover:underline" data-testid="cancel-load" onClick={onCancel}>{t("取消加载", "Cancel loading")}</button>}
              </Item>
            ) : loading ? (
              <Item>
                <Spinner className="size-3" />
                {loading.progress?.stage === "checks" ? t("正在核对", "Checking") : t("正在重建", "Rebuilding")}
              </Item>
            ) : doc.error ? (
              <StatusDot className="text-caption" tone="danger">{t("文件读不了，显示的是上一版", "Can’t read the file; showing the last version")}</StatusDot>
            ) : failed ? (
              <Go label={t("到没建成的那一步", "Go to the failed step")} onClick={() => onGo("failed")}>
                <StatusDot className="text-caption" tone="danger">{t(`${failed} 步没建成`, failed === 1 ? "1 step failed" : `${failed} steps failed`)}</StatusDot>
              </Go>
            ) : report ? (
              <StatusDot className={cn("text-caption", all.length > 0 && "@max-md:hidden")} tone="success">
                {t("已重建", "Rebuilt")}
              </StatusDot>
            ) : null}
            {all.length > 0 && !loading && !restoring && (
              <Go label={t("看核对", "Show checks")} onClick={() => onGo("params")}>
                <StatusDot className="text-caption" tone={passed < checks.length ? "danger" : unmeasured ? "warning" : "success"}>
                  {checks.length > 0 && t(`核对 ${passed}/${checks.length}`, `Checks ${passed}/${checks.length}`)}
                  {checks.length > 0 && unmeasured > 0 && " · "}
                  {unmeasured > 0 && (checks.length > 0 ? t(`${unmeasured} 项量不了`, `${unmeasured} can’t be measured`) : t(`${unmeasured} 项核对量不了`, `${unmeasured} ${unmeasured === 1 ? "check" : "checks"} can’t be measured`))}
                </StatusDot>
              </Go>
            )}
            {report?.checksPending && !restoring && <Item><Spinner className="size-3" />{t("后台核对中", "Checking in the background")}</Item>}
            {openNotes > 0 && (
              <span className="contents @max-lg:hidden">
                <Go label={t("看备注", "Show notes")} onClick={() => onGo("notes")}>
                  {t(`${openNotes} 条备注待处理`, openNotes === 1 ? "1 open note" : `${openNotes} open notes`)}
                </Go>
              </span>
            )}
            <span className="flex-1" />
            {(history || last) && (
              <span className="contents @max-2xl:hidden">
                <Go label={history ? t("看存下的版本", "Show saved versions") : t("看动态", "Show activity")} onClick={() => onGo("activity")}>
                  <span className="tabular">
                    {history
                      ? // The files themselves are always saved; what this tells is whether the latest changes are in a version yet.
                        history.unsaved ? t("有改动还没存成版本", "Changes since the last version") : history.saved ? t(`已存版本 · ${ago(history.saved, now)}`, `Version saved · ${ago(history.saved, now)}`) : t("还没存过版本", "No version saved yet")
                      : // No saved versions here: just when it last changed (the revision count isn't a version one could go back to).
                        last && t(`${ago(last.at, now)}改过`, `Changed ${ago(last.at, now)}`)}
                  </span>
                </Go>
              </span>
            )}
            {size && <span className="contents @max-xl:hidden"><SizeItem size={size} assembly={doc.kind === "assembly"} /></span>}
          </>
        )}
      </div>
      {doc && onSheet && (
        <div role="radiogroup" aria-label={t("视图", "View")} className="flex shrink-0 items-center gap-0.5">
          {([["3D", false], [t("工程图", "Drawing"), true]] as const).map(([label, on]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={sheet === on}
              className={cn("h-5 rounded-sm px-1.5 hover:text-foreground focus-inset", sheet === on && "bg-selected text-primary")}
              onClick={() => onSheet(on)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <SettingsButton />
    </footer>
  )
}

/** A status item that leads somewhere: looks like the others until pointed at. */
function Go({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} className="-mx-1 flex items-center rounded px-1 hover:bg-accent hover:text-foreground focus-inset" onClick={onClick}>
      {children}
    </button>
  )
}

function Item({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("flex items-center gap-1.5", className)}>{children}</span>
}

const mm = (v: readonly number[]) => v.join(" × ")

/**
 * The selection's size: one part in its own file's frame (turned in an assembly or not, it is the number the
 * part's own size check gives), several parts as the box round them in the model's frame. Click to copy.
 */
function SizeItem({ size, assembly }: { size: SelectionSize; assembly: boolean }) {
  const [copied, setCopied] = React.useState(false)
  const timer = React.useRef<number | undefined>(undefined)
  React.useEffect(() => () => window.clearTimeout(timer.current), [])
  const one = size.asked.length === 1 && size.parts.length === 1 ? size.parts[0] : null
  const many = size.asked.length > 1
  const dims = one ? one.own : size.total
  const text = `${mm(dims)} mm`
  const turned = one && mm(one.own) !== mm(one.now)
  const what = one
    ? assembly
      ? t("这个零件在它自己文件里的外形尺寸（X × Y × Z），在装配里转过方向也不变", "Overall size of this part in its own file (X × Y × Z), however it is turned in the assembly")
      : t("这个零件的外形尺寸（X × Y × Z）", "Overall size of this part (X × Y × Z)")
    : many
      ? t("选中的零件合起来，在装配坐标里的外包尺寸（X × Y × Z）", "Box round the selected parts together, in the assembly’s coordinates (X × Y × Z)")
      : assembly
        ? t("整个装配的外包尺寸（X × Y × Z）", "Overall size of the whole assembly (X × Y × Z)")
        : t("整个零件的外形尺寸（X × Y × Z）", "Overall size of the whole part (X × Y × Z)")
  const aside = turned ? t(`；在装配里的外包是 ${mm(one.now)} mm`, `; in the assembly its box is ${mm(one.now)} mm`) : ""
  return (
    <button
      type="button"
      title={`${what}${aside}。${t("点一下复制数字", "Click to copy the numbers")}`}
      className="-mx-1 flex items-center rounded px-1 tabular hover:bg-accent hover:text-foreground focus-inset"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(mm(dims))
          setCopied(true)
        } catch {
          return
        }
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? t("已复制", "Copied") : many ? t(`${size.parts.length} 个零件 · ${text}`, `${size.parts.length} parts · ${text}`) : text}
    </button>
  )
}
