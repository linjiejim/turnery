import { Plus, Trash2 } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { t } from "@/lib/i18n"
import { SHAPE_FIELDS, type FormShape } from "../form"
import { NumField, PlaneField, PointsField, Row, SwitchRow, Vec2Field, type FormCtx } from "../../ui/form-fields"

export function SketchFields({ ctx }: { ctx: FormCtx }) {
  return (
    <>
      <PlaneField ctx={ctx} path={["on"]} label={t("画在哪里", "Where it’s drawn")} />
      <ShapesField ctx={ctx} />
    </>
  )
}

const SHAPE_LABELS = (): Record<FormShape, string> => ({
  rect: t("矩形", "Rectangle"),
  circle: t("圆", "Circle"),
  polygon: t("正多边形", "Polygon"),
  slot: t("槽", "Slot"),
  text: t("文字", "Text"),
  polyline: t("折线", "Polyline"),
})

const NEW_SHAPE: Record<FormShape, Record<string, unknown>> = {
  rect: { type: "rect", w: 20, h: 10 },
  circle: { type: "circle", d: 10 },
  polygon: { type: "polygon", sides: 6, d: 20 },
  slot: { type: "slot", length: 30, width: 8 },
  text: { type: "text", text: "ABC", size: 6 },
  polyline: { type: "polyline", points: [[0, 0], [20, 0], [0, 20]] },
}

/** The shapes of a sketch, one card each; a later shape marked 「挖掉」 cuts out of the ones before. */
function ShapesField({ ctx }: { ctx: FormCtx }) {
  const shapes = (ctx.draft.shapes as Record<string, unknown>[] | undefined) ?? []
  const labels = SHAPE_LABELS()
  return (
    <div className="space-y-3">
      <span className="text-caption text-muted-foreground">{t("图形", "Shapes")}</span>
      {shapes.map((s, i) => {
        const type = s.type as string
        const known = type in SHAPE_FIELDS && !(type === "polyline" && (s.points as unknown[]).some((pt) => !Array.isArray(pt)))
        const p = (...k: (string | number)[]) => ["shapes", i, ...k]
        return (
          <div key={i} className="space-y-3 rounded-md border p-3">
            <div className="flex items-center gap-2">
              <span className="text-small font-medium">{labels[type as FormShape] ?? type}</span>
              {known && type !== "path" && <SwitchRow label={t("挖掉", "Cut out")} checked={Boolean(s.cut)} onChange={(on) => ctx.set(p("cut"), on || undefined)} />}
              <span className="flex-1" />
              <IconButton label={t("删掉这个图形", "Remove this shape")} size="icon-sm" disabled={shapes.length <= 1} onClick={() => ctx.set(["shapes"], shapes.filter((_, j) => j !== i))}>
                <Trash2 />
              </IconButton>
            </div>
            {!known ? (
              <p className="text-caption text-faint-foreground">{t("这个图形有圆弧、样条或是开放的线：表单里不改，原样保留。", "This shape has arcs or splines, or is an open line: kept as it is, the form doesn’t change it.")}</p>
            ) : type === "rect" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <NumField ctx={ctx} path={p("w")} label={t("宽（x）", "Width (x)")} />
                  <NumField ctx={ctx} path={p("h")} label={t("高（y）", "Height (y)")} />
                </div>
                <Vec2Field ctx={ctx} path={p("center")} label={t("中心", "Center")} />
                <NumField ctx={ctx} path={p("r")} label={t("四角圆角", "Corner radius")} optional placeholder="0" />
              </>
            ) : type === "circle" ? (
              <>
                <NumField ctx={ctx} path={p("d")} label={t("直径", "Diameter")} />
                <Vec2Field ctx={ctx} path={p("center")} label={t("中心", "Center")} />
              </>
            ) : type === "polygon" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <NumField ctx={ctx} path={p("sides")} label={t("边数", "Sides")} />
                  <NumField ctx={ctx} path={p("d")} label={t("外接圆直径", "Across corners")} />
                </div>
                <Vec2Field ctx={ctx} path={p("center")} label={t("中心", "Center")} />
                <NumField ctx={ctx} path={p("rotate")} label={t("旋转", "Rotation")} optional placeholder="0" />
              </>
            ) : type === "slot" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <NumField ctx={ctx} path={p("length")} label={t("总长", "Length")} />
                  <NumField ctx={ctx} path={p("width")} label={t("宽", "Width")} />
                </div>
                <Vec2Field ctx={ctx} path={p("center")} label={t("中心", "Center")} />
                <NumField ctx={ctx} path={p("angle")} label={t("角度", "Angle")} optional placeholder="0" />
              </>
            ) : type === "text" ? (
              <>
                <Row label={t("文字", "Text")}>
                  <Input aria-label={t("文字", "Text")} maxLength={60} value={String(s.text ?? "")} onChange={(e) => e.target.value.trim() && ctx.set(p("text"), e.target.value)} />
                </Row>
                <NumField ctx={ctx} path={p("size")} label={t("字号", "Size")} />
                <Vec2Field ctx={ctx} path={p("center")} label={t("中心", "Center")} />
                <NumField ctx={ctx} path={p("angle")} label={t("角度", "Angle")} optional placeholder="0" />
              </>
            ) : (
              <PointsField ctx={ctx} path={p("points")} label={t("顶点（依次连起来，自动闭合）", "Corners (joined in order, closed)")} min={3} />
            )}
          </div>
        )
      })}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="secondary">
            <Plus />
            {t("加一个图形", "Add a shape")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {(Object.keys(NEW_SHAPE) as FormShape[]).map((k) => (
            <DropdownMenuItem key={k} onSelect={() => ctx.set(["shapes"], [...shapes, structuredClone(NEW_SHAPE[k])])}>
              {labels[k]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
