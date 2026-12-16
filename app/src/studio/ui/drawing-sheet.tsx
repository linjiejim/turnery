import * as React from "react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { ChevronLeft, ChevronRight, Download, Printer } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { StateView } from "@/components/ui/state"
import { Switch } from "@/components/ui/switch"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { PRINCIPAL, type DrawingPage, type SheetView, type ViewName } from "../kernel/drawing"
import { ARROW, FONT, layoutSheet, MARGIN, NOTE_LINE, TITLE, toPaper, type PlacedDim, type SheetLayout, type V2, type ViewLayout } from "../drawing-layout"
import type { Studio } from "../studio"

/* The sheet is paper: white, black lines and grey notes on either theme, as it prints and exports
 * (docs/DESIGN.md「工程图」). Text sizes are millimetres on the sheet. */
const PAPER = "white"
const INK = "black"
const NOTE_INK = "dimgray"
const TEXT_MM = { note: 3, small: 2.2, title: 2.6 }

const LABEL: Record<ViewName, string> = { front: t("主视图", "Front view"), top: t("俯视图", "Top view"), left: t("左视图", "Left view"), iso: t("轴测图", "Isometric") }

const scaleText = (s: number) => (s >= 1 ? `${s}:1` : `1:${Math.round(1 / s)}`)

/** The first page: the open model itself (an assembly's overall views). Later pages go by their id (kernel/drawing.ts). */
const OVERALL = ""
/** The page picker's value for the first page (an empty value reads as nothing picked). */
const OVERALL_PICK = "@overall"

/** What's been drawn of one page so far. `empty`: nothing solid there. */
type PageData = { views: Partial<Record<ViewName, SheetView>>; note?: string; empty?: boolean }
/** Everything drawn for one build of the model: thrown away when it rebuilds. */
type Drawn = { report: unknown; pages: Map<string, PageData>; list: DrawingPage[]; listed: boolean }
type Step = { done: number; total: number; label: string }

const wanted = (iso: boolean): ViewName[] => (iso ? [...PRINCIPAL, "iso"] : PRINCIPAL)
const complete = (p: PageData | undefined, iso: boolean) => !!p && (p.empty || wanted(iso).every((n) => p.views[n]))

/**
 * Draw what's missing of a page, a call per view (the sheet shows how far it's got): the first call
 * builds the page (a part of an assembly is built again for its own dimensions) and says what it is.
 */
async function fill(drawing: Studio["drawing"], drawn: Drawn, id: string, iso: boolean, step: (s: Step) => void, live: () => boolean): Promise<void> {
  let page = drawn.pages.get(id)
  const missing = wanted(iso).filter((n) => !page?.views[n])
  if (page?.empty || !missing.length) return
  const total = missing.length + (page ? 0 : 1)
  let done = 0
  const req = id === OVERALL ? {} : { page: id }
  if (!page) {
    step({ done, total, label: id === OVERALL ? t("准备", "Preparing") : t("建零件", "Building the part") })
    const d = await drawing(iso, { ...req, views: [] })
    if (!live()) return
    // Another run (printing while the person turns to this page) may have started it meanwhile: one page object, shared.
    page = drawn.pages.get(id) ?? (d ? { views: {}, ...(d.note ? { note: d.note } : {}) } : { views: {}, empty: true })
    if (id === OVERALL) {
      drawn.list = d?.pages ?? []
      drawn.listed = true
    }
    if (!drawn.pages.has(id)) drawn.pages.set(id, page)
    done++
    if (page.empty) return
  }
  for (const name of missing) {
    if (page.views[name]) continue
    step({ done, total, label: LABEL[name] })
    const d = await drawing(iso, { ...req, views: [name] })
    if (!live()) return
    if (!d?.views[0]) {
      page.empty = true
      return
    }
    page.views[name] = d.views[0]
    done++
  }
}

/** What the model's pages are (the first page's first call, no views drawn), for turning to a later page first. */
async function list(drawing: Studio["drawing"], drawn: Drawn): Promise<void> {
  const d = await drawing(false, { views: [] })
  drawn.list = d?.pages ?? []
  drawn.listed = true
  if (!drawn.pages.has(OVERALL)) drawn.pages.set(OVERALL, d ? { views: {}, ...(d.note ? { note: d.note } : {}) } : { views: {}, empty: true })
}

/** A page's layout: the scale and paper, where each view and dimension goes. */
function layoutOf(page: PageData, iso: boolean, names: boolean): SheetLayout {
  const views = wanted(iso).flatMap((n) => (page.views[n] ? [page.views[n]] : []))
  return layoutSheet(views, {
    names,
    iso,
    notes: page.note ? [page.note] : [],
    omittedNote: (n) => t(`另有 ${n} 个尺寸这里放不下，没有标出；零件的 3D 视图里都有`, `${n} more dimension${n > 1 ? "s" : ""} didn’t fit and ${n > 1 ? "are" : "is"} left out; the part’s 3D view has them all`),
  })
}

/**
 * The drawing sheet: first-angle views (top view under the front view, left view to its right),
 * hidden lines dashed, centre lines, dimensions placed so none crosses another (drawing-layout.ts),
 * a title block. An assembly's sheet has pages: its overall views first, then one per part file it
 * places, drawn when turned to. Recomputed when the model changes while it is open.
 */
export function DrawingSheet({ studio, title }: { studio: Studio; title: string }) {
  const [iso, setIso] = React.useState(false)
  const [names, setNames] = React.useState(false)
  const [page, setPage] = React.useState(OVERALL)
  const [step, setStep] = React.useState<Step | null>(null)
  /** What went wrong, and for which drawing (a later one starts clean). */
  const [failed, setFailed] = React.useState<{ at: unknown[]; message: string } | null>(null)
  const [printing, setPrinting] = React.useState<Step | null>(null)
  const [, bump] = React.useReducer((x: number) => x + 1, 0)
  const [retry, again] = React.useReducer((x: number) => x + 1, 0)
  // The local date (sv-SE writes it as YYYY-MM-DD), not UTC: a sheet printed at 1 a.m. in China carries today.
  const [date] = React.useState(() => new Date().toLocaleDateString("sv-SE"))
  const svg = React.useRef<SVGSVGElement>(null)
  const stopPrint = React.useRef<(() => void) | null>(null)
  const { report, drawing } = studio
  // What's drawn so far, filled in place by the calls below (each followed by a re-render).
  const [drawn, setDrawn] = React.useState<Drawn>(() => ({ report, pages: new Map(), list: [], listed: false }))
  // A rebuild throws the pages away (the list stays up until the new one comes, so the pager doesn't flicker).
  if (drawn.report !== report) setDrawn({ report, pages: new Map(), list: drawn.list, listed: false })
  // The print run below checks it's still printing what it started on (a rebuild makes a new `drawn`).
  const drawnNow = React.useRef(drawn)
  React.useLayoutEffect(() => {
    drawnNow.current = drawn
  }, [drawn])
  // Closing the sheet stops a print run that's still drawing pages (no dialog for a sheet that's gone).
  React.useEffect(() => () => stopPrint.current?.(), [])
  const at = [drawn, page, iso, retry]
  const error = failed && failed.at.every((x, i) => x === at[i]) ? failed.message : null

  React.useEffect(() => {
    if (drawn.report !== report) return
    let live = true
    const timer = window.setTimeout(() => {
      // The first page's first call says what the later ones are.
      const first = page === OVERALL || drawn.listed ? Promise.resolve() : list(drawing, drawn)
      void first
        .then(() => {
          if (!live) return
          // Turned to a page the model no longer has: back to the first.
          if (page !== OVERALL && !drawn.list.some((p) => p.id === page)) return setPage(OVERALL)
          return fill(drawing, drawn, page, iso, (s) => live && setStep(s), () => live)
        })
        .then(() => {
          if (!live) return
          setStep(null)
          bump()
        })
        .catch((e: unknown) => {
          if (!live) return
          setStep(null)
          setFailed({ at: [drawn, page, iso, retry], message: String((e as Error)?.message ?? e) })
        })
    }, 150)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [drawn, report, drawing, iso, page, retry])

  const d = drawn
  const data = d.pages.get(page)
  const ready = complete(data, iso)
  const layout = React.useMemo(() => (data && ready && !data.empty ? layoutOf(data, iso, names) : null), [data, ready, iso, names])
  const pages = d.list
  const index = page === OVERALL ? 0 : pages.findIndex((p) => p.id === page) + 1
  const info = index > 0 ? pages[index - 1] : null
  const no = `AR-${hash(JSON.stringify(studio.tree)).slice(0, 6).toUpperCase()}`
  const meta = (i: number) => ({
    title: i === 0 ? title : pages[i - 1].name,
    count: i === 0 ? undefined : pages[i - 1].count,
    no: pages.length ? `${no}-${String(i + 1).padStart(2, "0")}` : no,
    page: pages.length ? ([i + 1, pages.length + 1] as V2) : undefined,
    date,
  })
  const go = (i: number) => setPage(i <= 0 ? OVERALL : pages[Math.min(i, pages.length) - 1].id)

  const exportSvg = () => {
    if (!svg.current) return
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg.current.outerHTML}`], { type: "image/svg+xml" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    const name = index > 0 && info ? `${title || "turnery"}-${info.name}` : title || "turnery"
    a.download = t(`${name}-工程图.svg`, `${name}-drawing.svg`)
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  /**
   * Every page, each on a sheet of its own: the pages not drawn yet are drawn first. All of one model:
   * a rebuild while it runs (or the sheet closing) stops it. A page that can't be drawn is left out and said.
   */
  const print = async () => {
    if (printing) return stopPrint.current?.()
    const run = { live: true }
    const live = () => run.live && drawnNow.current === drawn
    stopPrint.current = () => {
      run.live = false
      stopPrint.current = null
      setPrinting(null)
    }
    const ids = [OVERALL, ...pages.map((p) => p.id)]
    const missed: string[] = []
    try {
      for (const [i, id] of ids.entries()) {
        const label = i === 0 ? title : pages[i - 1].name
        setPrinting({ done: i, total: ids.length, label })
        try {
          if (!complete(drawn.pages.get(id), iso)) await fill(drawing, drawn, id, iso, () => {}, live)
        } catch {
          missed.push(label)
        }
        if (!live()) return
      }
      const kept = ids.flatMap((id, i) => {
        const p = drawn.pages.get(id)
        return p && !p.empty && complete(p, iso) ? [{ p, i }] : []
      })
      // Numbered as printed: a page left out leaves no gap in 「第 k 页 共 n 页」.
      const sheets = kept.map(({ p, i }, k) => {
        const lay = layoutOf(p, iso, names)
        const m = meta(i)
        return { size: lay.sheet.name, svg: markup(<SheetSvg layout={lay} {...m} page={m.page && kept.length > 1 ? ([k + 1, kept.length] as V2) : undefined} />) }
      })
      if (missed.length) notify(t(`${missed.length} 页没有画出来，打印里没有它们：${missed.join("、")}`, `${missed.length} page(s) couldn’t be drawn and are left out: ${missed.join(", ")}`))
      printSheets(sheets, t(`${title} 工程图`, `${title} drawing`))
    } catch (e) {
      notify(t(`没能打印：${String((e as Error)?.message ?? e)}`, `Couldn’t print: ${String((e as Error)?.message ?? e)}`))
    } finally {
      if (run.live) stopPrint.current?.()
    }
  }

  const body = (() => {
    if (error) return <StateView kind="error" className="h-full" title={t("工程图没有画出来", "The drawing couldn’t be made")} description={error} onRetry={again} />
    if (!ready || !data)
      return (
        <div className="grid h-full place-items-center">
          <div className="flex w-64 flex-col items-center gap-3 text-small text-muted-foreground" role="status">
            <Spinner className="size-5" />
            {step ? (
              <>
                <span>{t(`正在出图：${step.label}（${step.done + 1}/${step.total}）`, `Drawing: ${step.label} (${step.done + 1}/${step.total})`)}</span>
                <Progress value={step.done} max={step.total} aria-label={t("出图进度", "Drawing progress")} />
              </>
            ) : (
              <span>{t("正在出图", "Drawing")}</span>
            )}
          </div>
        </div>
      )
    if (data.empty || !layout)
      return (
        <p className="grid h-full place-items-center text-body text-muted-foreground">
          {page === OVERALL ? t("还没有实体，建出零件后这里会出三视图。", "Nothing solid yet. Build a part and its three views show here.") : t("这个零件还没有实体。", "This part has nothing solid yet.")}
        </p>
      )
    return (
      <div className="min-h-0 flex-1 overflow-auto bg-muted p-4">
        <SheetSvg ref={svg} layout={layout} {...meta(index)} className="mx-auto h-auto max-h-full w-full max-w-[1200px] shadow-popover" />
      </div>
    )
  })()

  const options = [
    { value: OVERALL_PICK, label: t(`1 · ${title}（总图）`, `1 · ${title} (overall)`) },
    ...pages.map((p, i) => ({ value: p.id, label: `${i + 2} · ${p.name}`, hint: p.count > 1 ? `×${p.count}` : undefined })),
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-background px-3 py-2 text-small">
        {pages.length > 0 && (
          <div className="flex items-center gap-1">
            <IconButton label={t("上一页", "Previous page")} size="icon-sm" disabled={index === 0} onClick={() => go(index - 1)}>
              <ChevronLeft />
            </IconButton>
            <Combobox
              className="w-56"
              options={options}
              value={page === OVERALL ? OVERALL_PICK : page}
              onValueChange={(v) => setPage(v === OVERALL_PICK ? OVERALL : v)}
              searchPlaceholder={t("找零件", "Find a part")}
            />
            <IconButton label={t("下一页", "Next page")} size="icon-sm" disabled={index >= pages.length} onClick={() => go(index + 1)}>
              <ChevronRight />
            </IconButton>
            <span className="text-muted-foreground tabular-nums">{t(`第 ${index + 1} / ${pages.length + 1} 页`, `Page ${index + 1} of ${pages.length + 1}`)}</span>
          </div>
        )}
        {layout && (
          <span className="text-muted-foreground">
            {t(`${layout.sheet.name} 横版 · 比例 ${scaleText(layout.s)} · 第一角投影`, `${layout.sheet.name} landscape · Scale ${scaleText(layout.s)} · First-angle projection`)}
            {layout.omitted > 0 && t(` · 省略 ${layout.omitted} 个尺寸`, ` · ${layout.omitted} dimension${layout.omitted > 1 ? "s" : ""} left out`)}
            {layout.isoLeftOut && t(" · 轴测图放不下", " · No room for the isometric view")}
          </span>
        )}
        <label className="ml-auto flex items-center gap-1.5">
          <Switch checked={names} onCheckedChange={setNames} aria-label={t("显示参数名", "Show parameter names")} />
          {t("显示参数名", "Show parameter names")}
        </label>
        <label className="flex items-center gap-1.5">
          <Switch checked={iso} onCheckedChange={setIso} aria-label={t("轴测图", "Isometric")} />
          {t("轴测图", "Isometric")}
        </label>
        <Button size="sm" variant="secondary" onClick={exportSvg} disabled={!layout}>
          <Download /> {pages.length ? t("导出本页 SVG", "Export page as SVG") : t("导出 SVG", "Export SVG")}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void print()} disabled={!layout && !printing}>
          {printing ? (
            <>
              <Spinner /> {t(`准备第 ${printing.done + 1}/${printing.total} 页 · 停止`, `Page ${printing.done + 1} of ${printing.total} · Stop`)}
            </>
          ) : (
            <>
              <Printer /> {pages.length ? t(`打印 / 存 PDF（${pages.length + 1} 页）`, `Print / save PDF (${pages.length + 1} pages)`) : t("打印 / 存 PDF", "Print / save PDF")}
            </>
          )}
        </Button>
      </div>
      {body}
    </div>
  )
}

/** A sheet's SVG as text, rendered off the page. */
function markup(node: React.ReactNode): string {
  const div = document.createElement("div")
  const root = createRoot(div)
  flushSync(() => root.render(node))
  const html = div.innerHTML
  root.unmount()
  return html
}

/** Each sheet on a page of its own, the page the size of its paper, printed from a frame of this window (the app opens no windows). */
/** The frame the last print went through: a new print takes its place (its dialog never came back, say). */
let printFrame: HTMLIFrameElement | null = null

function printSheets(sheets: { size: string; svg: string }[], title: string) {
  if (!sheets.length) return
  printFrame?.remove()
  const frame = document.createElement("iframe")
  printFrame = frame
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"
  document.body.appendChild(frame)
  const doc = frame.contentDocument!
  const sizes = [...new Set(sheets.map((s) => s.size))]
  doc.open()
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>` +
      `@page{size:${sheets[0].size} landscape;margin:0}` +
      sizes.map((s) => `@page sheet-${s}{size:${s} landscape;margin:0}.sheet-${s}{page:sheet-${s}}`).join("") +
      `html,body{margin:0}.sheet{break-after:page}.sheet:last-child{break-after:auto}svg{display:block}</style></head><body>` +
      sheets.map((s) => `<div class="sheet sheet-${s.size}">${s.svg}</div>`).join("") +
      `</body></html>`,
  )
  doc.close()
  const win = frame.contentWindow!
  const done = () =>
    setTimeout(() => {
      frame.remove()
      if (printFrame === frame) printFrame = null
    }, 1000)
  win.addEventListener("afterprint", done, { once: true })
  // Fonts first, or the words print in the fallback face.
  void (doc.fonts?.ready ?? Promise.resolve())
    .then(() => {
      win.focus()
      win.print()
    })
    .catch((e: unknown) => {
      done()
      notify(t(`没能打印：${String((e as Error)?.message ?? e)}`, `Couldn’t print: ${String((e as Error)?.message ?? e)}`))
    })
}

type SheetProps = { layout: SheetLayout; title: string; count?: number; no: string; page?: V2; date: string; className?: string }

/** One sheet as an SVG: views, dimensions, notes, title block. Paper is white in every theme: it is what gets printed and exported. */
function SheetSvg({ layout, title, count, no, page, date, className, ref }: SheetProps & { ref?: React.Ref<SVGSVGElement> }) {
  const { sheet, s } = layout
  const notes = layout.notes
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${sheet.w} ${sheet.h}`}
      width={`${sheet.w}mm`}
      height={`${sheet.h}mm`}
      role="img"
      aria-label={t(`${title} 工程图`, `${title} drawing`)}
      className={className}
      fontFamily="'Noto Sans SC', 'PingFang SC', sans-serif"
    >
      <rect width={sheet.w} height={sheet.h} fill={PAPER} />
      <rect x={5} y={5} width={sheet.w - 10} height={sheet.h - 10} fill="none" stroke={INK} strokeWidth={0.7} />
      {layout.views.map((v) => (
        <ViewLines key={v.view.name} v={v} />
      ))}
      {layout.views.flatMap((v) => v.dims.map((d, i) => <DimMark key={`${v.view.name}-${i}`} d={d} />))}
      {notes.map((n, i) => (
        <text key={i} x={sheet.w - MARGIN - TITLE.w} y={sheet.h - MARGIN - TITLE.h - 2.5 - (notes.length - 1 - i) * NOTE_LINE} fontSize={TEXT_MM.note}>
          {t("注：", "Note: ")}
          {n}
        </text>
      ))}
      <TitleBlock x={sheet.w - MARGIN - TITLE.w} y={sheet.h - MARGIN - TITLE.h} title={title} scale={scaleText(s)} date={date} no={no} count={count} page={page} />
    </svg>
  )
}

/** One view's lines at its place on the paper. */
function ViewLines({ v }: { v: ViewLayout }) {
  const P = toPaper(v)
  const path = (segs: number[]) => {
    let d = ""
    for (let i = 0; i < segs.length; i += 4) {
      const a = P(segs[i], segs[i + 1])
      const b = P(segs[i + 2], segs[i + 3])
      d += `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${b[0].toFixed(2)} ${b[1].toFixed(2)}`
    }
    return d
  }
  const { view } = v
  const label = P((view.bbox[0][0] + view.bbox[1][0]) / 2, view.bbox[0][1])
  return (
    <g>
      {view.hidden.length > 0 && <path d={path(view.hidden)} fill="none" stroke={INK} strokeWidth={0.25} strokeDasharray="2.5 1" />}
      {view.centre.length > 0 && <path d={path(view.centre)} fill="none" stroke={INK} strokeWidth={0.18} strokeDasharray="8 1.5 1 1.5" />}
      <path d={path(view.visible)} fill="none" stroke={INK} strokeWidth={0.5} strokeLinecap="round" />
      {view.name === "iso" && (
        <text x={label[0]} y={label[1] + 6} fontSize={TEXT_MM.note} textAnchor="middle" fill={NOTE_INK}>
          {LABEL[view.name]}
        </text>
      )}
    </g>
  )
}

const f2 = (x: number) => Math.round(x * 100) / 100
const segPath = (segs: [V2, V2][]) => segs.map(([a, b]) => `M${f2(a[0])} ${f2(a[1])}L${f2(b[0])} ${f2(b[1])}`).join("")

/** A dimension as placed: extension lines, dimension line with arrow heads, or a leader with its dot; the words. */
function DimMark({ d }: { d: PlacedDim }) {
  const stroke = { stroke: "black", strokeWidth: 0.18, fill: "none" }
  const arrows = d.arrows
    .map(({ tip, dir }) => {
      const base: V2 = [tip[0] + dir[0] * ARROW, tip[1] + dir[1] * ARROW]
      const n: V2 = [-dir[1] * 0.6, dir[0] * 0.6]
      return `M${f2(tip[0])} ${f2(tip[1])}L${f2(base[0] + n[0])} ${f2(base[1] + n[1])}L${f2(base[0] - n[0])} ${f2(base[1] - n[1])}Z`
    })
    .join("")
  const { at, angle, anchor } = d.label
  return (
    <g>
      {d.circle && <circle cx={f2(d.circle.c[0])} cy={f2(d.circle.c[1])} r={f2(d.circle.r)} {...stroke} strokeDasharray="8 1.5 1 1.5" />}
      {d.ext.length > 0 && <path d={segPath(d.ext)} {...stroke} />}
      <path d={segPath(d.lines)} {...stroke} />
      {arrows && <path d={arrows} fill={INK} />}
      {d.dot && <circle cx={f2(d.dot[0])} cy={f2(d.dot[1])} r={0.4} fill={INK} />}
      <text x={f2(at[0])} y={f2(at[1])} fontSize={FONT} textAnchor={anchor} transform={angle ? `rotate(${f2(angle)} ${f2(at[0])} ${f2(at[1])})` : undefined}>
        {d.text}
      </text>
    </g>
  )
}

/** A simplified GB title block with the first-angle projection symbol; a part page's quantity, and the page number when there are pages. */
function TitleBlock({ x, y, title, scale, date, no, count, page }: { x: number; y: number; title: string; scale: string; date: string; no: string; count?: number; page?: V2 }) {
  const cell = (cx: number, cy: number, cw: number, ch: number, label: string, value: string, big = false) => (
    <g>
      <rect x={x + cx} y={y + cy} width={cw} height={ch} fill="none" stroke={INK} strokeWidth={0.35} />
      <text x={x + cx + 1.5} y={y + cy + 3.2} fontSize={TEXT_MM.small} fill={NOTE_INK}>
        {label}
      </text>
      <text x={x + cx + cw / 2} y={y + cy + ch / 2 + (big ? 3 : 2)} fontSize={big ? (title.length > 14 ? 3.6 : 5) : 3.2} textAnchor="middle">
        {value}
      </text>
    </g>
  )
  return (
    <g>
      <rect x={x} y={y} width={TITLE.w} height={TITLE.h} fill={PAPER} stroke={INK} strokeWidth={0.7} />
      {cell(0, 0, 80, 18, t("名称", "Name"), title, true)}
      {cell(0, 18, 40, 10, t("日期", "Date"), date)}
      {cell(40, 18, 40, 10, t("设计", "Drawn by"), "")}
      {cell(80, 0, 30, 9, t("比例", "Scale"), scale)}
      {count !== undefined ? cell(80, 9, 30, 9, t("数量", "Quantity"), String(count)) : cell(80, 9, 30, 9, t("材料", "Material"), t("未注", "Not specified"))}
      {cell(80, 18, 30, 10, t("单位", "Unit"), "mm")}
      {cell(110, 0, 70, 18, t("图号", "Drawing no."), no)}
      {page && (
        <text x={x + 178} y={y + 16.5} fontSize={TEXT_MM.small} textAnchor="end" fill={NOTE_INK}>
          {t(`第 ${page[0]} 页 共 ${page[1]} 页`, `Sheet ${page[0]} of ${page[1]}`)}
        </text>
      )}
      <g transform={`translate(${x + 118} ${y + 19.5})`} stroke={INK} strokeWidth={0.3} fill="none" aria-label={t("第一角投影", "First-angle projection")}>
        {/* First angle: the cone's end view sits to the right of its side view. */}
        <path d="M0 1L10 0L10 7L0 6Z" />
        <path d="M-1 3.5H11" strokeDasharray="2 0.6 0.4 0.6" strokeWidth={0.18} />
        <circle cx={18} cy={3.5} r={3.5} />
        <circle cx={18} cy={3.5} r={2.5} />
      </g>
      <text x={x + 157} y={y + 25} fontSize={TEXT_MM.title} textAnchor="middle">
        {t("第一角投影", "First-angle projection")}
      </text>
    </g>
  )
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(16).padStart(8, "0")
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
