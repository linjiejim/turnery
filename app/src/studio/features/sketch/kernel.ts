import { Blueprints, CompoundBlueprint, draw, Drawing, drawCircle, drawPolysides, drawRoundedRectangle, type Blueprint } from "replicad"
import type { FeatureOf, SketchShape } from "../../dsl"
import { num, type Scope } from "../../expr"
import { agentLang, ta } from "../../../lib/agent-lang"
import { framePoint, planeOffset } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { pathPoints } from "../../kernel/features2"
import { normalizeText, textDrawing } from "../../kernel/fonts"
import { meshEdges } from "../../kernel/mesh"
import { frameOf, sketchOn } from "../../kernel/plane"
import { evalPoints, penTo, sketchFaces, type V2 } from "../../kernel/sketch"
import { count } from "../../kernel/tool-body"
import { add, mul, type V3 } from "../../kernel/vec"
import { listed } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const sketch: OpKernel<FeatureOf<"sketch">> = {
  build(f, ctx) {
    const plane = ctx.plane(f.on)
    const { drawing, paths } = sketchDrawing(f.shapes, ctx.scope, plane.flipped)
    let lines: number[] = []
    if (drawing) {
      const sk = sketchOn(drawing.clone(), plane)
      const faceShape = sketchFaces(sk)
      lines = Array.from(meshEdges(faceShape).lines)
      faceShape.delete?.()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(sk as any).delete?.()
    }
    // Open paths drawn as their segments, on the plane.
    const at = (p: [number, number]) => add(plane.origin, add(mul(plane.x, p[0]), mul(plane.y, p[1])))
    const pathLines = paths.flatMap((pts) => pts.slice(1).flatMap((p, i) => [...at(pts[i]), ...at(p)]))
    return { sketch: { drawing, paths, plane, lines: Float32Array.from([...lines, ...pathLines]) }, geom: { op: "sketch", plane: frameOf(plane) }, summary: `${plane.label} · ${listed(f.shapes.map(shapeName))}` }
  },

  dims(f, g, d) {
    if (g.op !== "sketch") return
    const { n, push, line, leader, off } = d
    const P = framePoint(g.plane)
    const { x, y } = g.plane
    planeOffset(f.on, g.plane, ["on", "offset"], d)
    // The same number on the same axis is drawn once (a profile has many points at x = R).
    const seen = new Set<string>()
    const coord = (path: (string | number)[], raw: number | string, axis: "x" | "y", p: V2) => {
      const v = n(raw)
      if (Math.abs(v) < 1e-9) return
      const key = `${axis}:${typeof raw === "string" ? raw.trim() : v}`
      if (seen.has(key)) return
      seen.add(key)
      const label = `${path.includes("center") ? ta("中心", "Center") : path[0] === "at" ? ta("孔位", "Hole position") : ta("轮廓点", "Outline point")} ${axis}`
      if (axis === "x") push(path, "linear", raw, line(P(0, p[1]), P(p[0], p[1]), mul(y, 0.4 * off * Math.sign(p[1] || 1))), { label })
      else push(path, "linear", raw, line(P(p[0], 0), P(p[0], p[1]), mul(x, 0.4 * off * Math.sign(p[0] || 1))), { label })
    }
    f.shapes.forEach((s, i) => {
      const base = ["shapes", i]
      const c: V2 = "center" in s && s.center ? [n(s.center[0]), n(s.center[1])] : [0, 0]
      const center = () => {
        if (!("center" in s) || !s.center) return
        coord([...base, "center", 0], s.center[0], "x", [c[0], 0])
        coord([...base, "center", 1], s.center[1], "y", c)
      }
      switch (s.type) {
        case "rect": {
          const w = n(s.w)
          const h = n(s.h)
          const [x0, x1, y0, y1] = [c[0] - w / 2, c[0] + w / 2, c[1] - h / 2, c[1] + h / 2]
          push([...base, "w"], "linear", s.w, line(P(x0, y0), P(x1, y0), mul(y, -off)))
          push([...base, "h"], "linear", s.h, line(P(x1, y0), P(x1, y1), mul(x, off)))
          if (s.r !== undefined) {
            const r = n(s.r)
            push([...base, "r"], "radius", s.r, leader(P(x1 - r * (1 - Math.SQRT1_2), y1 - r * (1 - Math.SQRT1_2)), add(x, y)))
          }
          center()
          break
        }
        case "circle":
        case "polygon": {
          const r = n(s.d) / 2
          push([...base, "d"], "diameter", s.d, leader(P(c[0] + r * Math.SQRT1_2, c[1] + r * Math.SQRT1_2), add(x, y)), {
            words: s.type === "polygon" ? ta(`${n(s.sides)} 边 `, `${n(s.sides)} sides `) : undefined,
          })
          center()
          break
        }
        case "slot": {
          const len = n(s.length)
          const a = s.angle !== undefined ? (n(s.angle) * Math.PI) / 180 : 0
          const u: V2 = [Math.cos(a), Math.sin(a)]
          const v: V2 = [-u[1], u[0]]
          const wid = n(s.width)
          const end = (k: number, side: number): V2 => [c[0] + (u[0] * len * k) / 2 + (v[0] * wid * side) / 2, c[1] + (u[1] * len * k) / 2 + (v[1] * wid * side) / 2]
          const dir3 = (d: V2): V3 => add(mul(x, d[0]), mul(y, d[1]))
          push([...base, "length"], "linear", s.length, line(P(...end(-1, -1)), P(...end(1, -1)), mul(dir3(v), -off)), { words: ta("长 ", "Length ") })
          push([...base, "width"], "linear", s.width, line(P(...end(1, -1)), P(...end(1, 1)), mul(dir3(u), off)), { words: ta("宽 ", "Width ") })
          center()
          break
        }
        case "text":
          push([...base, "size"], "callout", s.size, leader(P(c[0], c[1]), y), { words: ta("字号 ", "Size ") })
          center()
          break
        case "polyline":
          s.points.forEach((pt, j) => {
            // A spline's points have no single coordinate to label: its end point carries no dimension.
            if (!Array.isArray(pt) && "spline" in pt) return
            const xy = Array.isArray(pt) ? pt : pt.to
            const path = Array.isArray(pt) ? [...base, "points", j] : [...base, "points", j, "to"]
            const p: V2 = [n(xy[0]), n(xy[1])]
            coord([...path, 0], xy[0], "x", p)
            coord([...path, 1], xy[1], "y", p)
          })
          break
      }
    })
  },
}

/** `mirrorText`: the sketch is seen from behind its datum plane, so text is mirrored to read right from outside. */
function sketchDrawing(shapes: SketchShape[], scope: Scope, mirrorText = false): { drawing: Drawing | null; paths: [number, number][][] } {
  const n = (v: number | string) => num(v, scope)
  let parts: Drawing[] = []
  const paths: [number, number][][] = []
  for (const s of shapes) {
    if (s.type === "path") {
      paths.push(pathPoints(evalPoints(s.points, n)))
      continue
    }
    const c = s.type !== "polyline" && s.center ? [n(s.center[0]), n(s.center[1])] : [0, 0]
    let d: Drawing
    switch (s.type) {
      case "rect": {
        const w = n(s.w)
        const h = n(s.h)
        const r = s.r !== undefined ? n(s.r) : 0
        if (!(w > 0 && h > 0)) throw new InputError(ta("矩形的宽和高必须大于 0", "The rectangle's width and height must be greater than 0"))
        if (r < 0 || r >= Math.min(w, h) / 2) throw new InputError(ta("矩形圆角半径要小于短边的一半", "The rectangle's corner radius must be less than half its shorter side"))
        d = drawRoundedRectangle(w, h, r).translate(c[0], c[1])
        break
      }
      case "circle": {
        const dd = n(s.d)
        if (!(dd > 0)) throw new InputError(ta("圆的直径必须大于 0", "The circle's diameter must be greater than 0"))
        d = drawCircle(dd / 2).translate(c[0], c[1])
        break
      }
      case "polygon": {
        const dd = n(s.d)
        if (!(dd > 0)) throw new InputError(ta("多边形的外接圆直径必须大于 0", "The polygon's circumscribed diameter must be greater than 0"))
        d = drawPolysides(dd / 2, count(n(s.sides), 3, ta("边数", "number of sides")))
        if (s.rotate !== undefined) d = d.rotate(n(s.rotate), [0, 0])
        d = d.translate(c[0], c[1])
        break
      }
      case "slot": {
        const L = n(s.length)
        const W = n(s.width)
        if (!(W > 0 && L > W)) throw new InputError(ta("长圆孔的总长必须大于宽", "The slot's overall length must be greater than its width"))
        const a = (L - W) / 2
        d = draw([-a, -W / 2])
          .lineTo([a, -W / 2])
          .threePointsArcTo([a, W / 2], [a + W / 2, 0])
          .lineTo([-a, W / 2])
          .threePointsArcTo([-a, -W / 2], [-a - W / 2, 0])
          .close()
        if (s.angle !== undefined) d = d.rotate(n(s.angle), [0, 0])
        d = d.translate(c[0], c[1])
        break
      }
      case "text": {
        const size = n(s.size)
        if (!(size > 0)) throw new InputError(ta("字号必须大于 0", "The text size must be greater than 0"))
        d = textDrawing(normalizeText(s.text), size)
        if (s.angle !== undefined) d = d.rotate(n(s.angle), [0, 0])
        if (mirrorText) d = d.mirror([0, 1], [0, 0], "plane")
        d = d.translate(c[0], c[1])
        break
      }
      case "polyline": {
        const pts = evalPoints(s.points, n)
        const first = pts[0].to
        const last = pts[pts.length - 1]
        if (!last.via && !last.spline && Math.hypot(last.to[0] - first[0], last.to[1] - first[1]) < 1e-9) pts.pop()
        if (pts.length < 3 && !pts.some((p) => p.via || p.spline)) throw new InputError(ta("轮廓至少要 3 个点才能围成面", "An outline needs at least 3 points to enclose a region"))
        let pen = draw(first)
        pts.slice(1).forEach((p, i) => (pen = penTo(pen, pts[i].to, p)))
        try {
          d = pen.close()
        } catch {
          throw new InputError(ta("轮廓画不出来：拐角圆角太大（大于相邻的边），或者样条自己交叉了", "Can't draw the outline: a corner radius is too big (bigger than the neighboring edges), or a spline crosses itself"))
        }
        break
      }
    }
    // 2D booleans only between shapes that overlap: separate shapes (a circle beside a
    // text) stay separate regions. replicad's 2D boolean can fail on glyph outlines.
    const hit = parts.filter((p) => overlaps(p.boundingBox.bounds, d.boundingBox.bounds))
    if (s.cut) {
      if (!parts.length) throw new InputError(ta("「挖掉」的图形前面要先有图形", "A shape that cuts (cut) needs a shape before it"))
      for (const p of hit) parts[parts.indexOf(p)] = p.cut(d)
    } else {
      const merged = hit.reduce((acc, p) => acc.fuse(p), d)
      parts = [...parts.filter((p) => !hit.includes(p)), merged]
    }
  }
  if (!parts.length) return { drawing: null, paths }
  if (parts.length === 1) return { drawing: parts[0], paths }
  // Drawing keeps its shape private; disjoint regions are just listed together.
  const inner = (x: Drawing) => (x as unknown as { innerShape: Blueprint | Blueprints | CompoundBlueprint | null }).innerShape
  return { drawing: new Drawing(new Blueprints(parts.flatMap((p) => { const i = inner(p); return !i ? [] : i instanceof Blueprints ? i.blueprints : [i] }))), paths }
}

const overlaps = (a: [number[], number[]], b: [number[], number[]]) => a[0][0] <= b[1][0] && b[0][0] <= a[1][0] && a[0][1] <= b[1][1] && b[0][1] <= a[1][1]

function shapeName(s: SketchShape) {
  if (agentLang() === "en") return shapeNameEn(s)
  const tag = "cut" in s && s.cut ? "（挖）" : ""
  switch (s.type) {
    case "rect":
      return `矩形 ${s.w}×${s.h}${tag}`
    case "circle":
      return `圆 ⌀${s.d}${tag}`
    case "polygon":
      return `正${s.sides}边形${tag}`
    case "slot":
      return `长圆孔 ${s.length}×${s.width}${tag}`
    case "polyline":
      return `轮廓 ${s.points.length} 点${tag}`
    case "path":
      return `开放的线 ${s.points.length} 点`
    case "text":
      return `文字「${s.text.replace(/\n/g, " ")}」${tag}`
  }
}

function shapeNameEn(s: SketchShape) {
  const tag = "cut" in s && s.cut ? " (cut)" : ""
  switch (s.type) {
    case "rect":
      return `Rectangle ${s.w}×${s.h}${tag}`
    case "circle":
      return `Circle ⌀${s.d}${tag}`
    case "polygon":
      return `${s.sides}-sided polygon${tag}`
    case "slot":
      return `Slot ${s.length}×${s.width}${tag}`
    case "polyline":
      return `Outline of ${s.points.length} points${tag}`
    case "path":
      return `Open line of ${s.points.length} points`
    case "text":
      return `Text “${s.text.replace(/\n/g, " ")}”${tag}`
  }
}
