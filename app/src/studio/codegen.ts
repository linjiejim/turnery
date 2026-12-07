// Feature tree → build123d (algebra mode) Python. The same model as code-CAD,
// one block per feature (features/<op>/codegen.ts), so learners can carry it to
// a real toolchain and compare it with the teardowns' code. Selectors become
// build123d filters; `of` (provenance) is approximated by "lies on that
// feature's tool body".
//
// A tree may come from someone else (a shared link, an imported file), and the
// learner runs the exported file: build123d.ts writes every value safely, and
// what can't be printed safely becomes None, listed at the top of the file.
import { ta } from "../lib/agent-lang"
import { hexOf, lookText, ownLook, rgbOf, type Appearance } from "./appearance"
import { clip, finishCode, isBadParam, oneLine, problem, py, startCode, writing } from "./build123d"
import { addsMaterial, displayName, Tree, type Feature } from "./dsl"
import { CONST_NAMES, FUNC_NAMES, namesIn } from "./expr"
import { CODEGEN, type OpCode } from "./features/codegen"

/** Python keywords and the names the file's own helpers live under: not usable as parameter names. */
const RESERVED = new Set([
  ...FUNC_NAMES,
  ...CONST_NAMES,
  ..."math part parts joined split_plane rib on_face on_feature round_corners onto_band show_object".split(" "),
  ..."False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(
    " ",
  ),
])
const safeName = (k: string) => /^[A-Za-z_一-龥][A-Za-z0-9_一-龥]*$/.test(k) && !k.startsWith("__") && !RESERVED.has(k)

/** One feature's block: a comment naming it, then its lines (features/<op>/codegen.ts). */
function feature(f: Feature, tree: Tree): string[] {
  const head = [`# ${oneLine(ta(`${displayName(tree, f)}（${f.id}）${f.intent ? `：${f.intent}` : ""}`, `${displayName(tree, f)} (${f.id})${f.intent ? `: ${f.intent}` : ""}`))}`]
  return [...head, ...(CODEGEN[f.op] as OpCode<Feature>)(f, tree)]
}

/** Parameters in dependency order, as Python assignments. */
function params(tree: Tree) {
  const out: string[] = []
  const done = new Set<string>()
  const visit = (k: string) => {
    if (done.has(k) || !Object.hasOwn(tree.params, k)) return
    done.add(k)
    const v = tree.params[k]
    if (typeof v === "string") {
      try {
        namesIn(v).forEach(visit)
      } catch {
        /* py() reports it */
      }
    }
    writing(ta(`参数「${clip(oneLine(k))}」`, `Parameter “${clip(oneLine(k))}”`), null)
    if (isBadParam(k)) return void problem(ta("名字不能用作 Python 变量名，没有导出", "the name can't be a Python variable name; not exported"))
    const note = tree.paramNotes?.[k]
    out.push(`${k} = ${py(v)}${note ? `  # ${oneLine(note).trim()}` : ""}`)
  }
  Object.keys(tree.params).forEach(visit)
  return out
}

/** The code plus what could not be written safely (field by field); those spots read None. */
export function buildCode(raw: Tree, opts: { title?: string; body?: boolean } = {}): { code: string; problems: string[] } {
  const parsed = Tree.safeParse(raw)
  if (!parsed.success) return { code: ta("# 特征树格式不对，没有生成代码", "# The feature tree is malformed; no code was generated"), problems: [ta("特征树格式不对", "The feature tree is malformed")] }
  const tree = parsed.data
  const names = Object.keys(tree.params)
  // The lip helper's name is taken only where a split calls it.
  const lip = tree.features.some((f) => f.op === "split" && !!f.lip)
  const usable = (k: string) => safeName(k) && !(lip && k === "inner_lip")
  startCode(new Set(names.filter(usable)), new Set(names.filter((k) => !usable(k))))
  const head = params(tree)
  const body: string[] = []
  // After a split, body features act on the parts dict (see onParts).
  let partNames: string[] = []
  // Material added under a new part name starts a part of its own (kernel: newPart); the first one names the body.
  let mainName: string | undefined
  let hasBody = false
  for (const f of tree.features) {
    writing(ta(`特征「${clip(oneLine(displayName(tree, f)))}」（${f.id}）`, `Feature “${clip(oneLine(displayName(tree, f)))}” (${f.id})`), f)
    const out = feature(f, tree)
    const adds = addsMaterial(f)
    const main = mainName ?? "主体"
    if (adds && f.part && hasBody && !partNames.includes(f.part) && !(partNames.length === 0 && f.part === main)) {
      const pre = partNames.length ? [] : [`parts = {${JSON.stringify(main)}: part}`]
      if (!partNames.length) partNames = [main]
      partNames.push(f.part)
      const tool = out[out.length - 1].match(/^part = (tool_\w+) if part is None/)?.[1]
      body.push(
        ...pre,
        ...out.slice(0, -1),
        ta(`# 新零件「${oneLine(f.part)}」：不和别的零件合并`, `# New part “${oneLine(f.part)}”: not merged with the other parts`),
        tool ? `parts[${JSON.stringify(f.part)}] = ${tool}` : ta("# （这一步没有生成工具体）", "# (this step made no tool body)"),
        "part = Compound(list(parts.values()))",
        "",
      )
      continue
    }
    if (adds && !hasBody && f.part) mainName = f.part
    if (adds) hasBody = true
    if (f.op === "split") partNames = partNames.filter((n) => n !== f.of).concat(f.parts)
    body.push(...(partNames.length && f.op !== "split" && f.op !== "sketch" ? onParts(out, f, partNames) : out), "")
  }
  const problems = finishCode()
  const warn = problems.length
    ? [
        ta(`# 有 ${problems.length} 处没能导出，代码里写成了 None，运行前要先改好：`, `# ${problems.length} ${problems.length === 1 ? "place" : "places"} couldn't be exported and read None in the code; fix them before running:`),
        ...problems.map((p) => `#   ${p}`),
        "",
      ]
    : []
  const paramsHead = ta("# 参数", "# Parameters")
  const colours = lookLines(tree, partNames)
  if (opts.body) return { code: [...warn, paramsHead, ...head, "", "part = None", "", ...body, ...colours].join("\n").trimEnd(), problems }
  return { code: [...prelude(opts.title ?? ta("Turnery 工作台导出", "Exported from the Turnery workbench")), ...warn, paramsHead, ...head, "", "part = None", "", ...body, ...colours, "show_object(part) if 'show_object' in globals() else None", ""].join("\n"), problems }
}

/**
 * The colours set in Turnery, as build123d colours (viewers such as OCP CAD Viewer show them; STEP export
 * from build123d writes them). Per part after a split; finish clear as a half see-through colour.
 */
function lookLines(tree: Tree, partNames: string[]): string[] {
  const colour = (l: Appearance) => {
    const hex = hexOf(l.color)
    if (!hex) return null
    const [r, g, b] = rgbOf(hex).map((x) => Math.round(x * 1000) / 1000)
    return `Color(${r}, ${g}, ${b}${l.finish === "clear" ? ", 0.4" : ""})  # ${lookText(l)}`
  }
  if (!partNames.length) {
    const c = colour(ownLook(tree.appearance))
    return c ? [colorsHead(), `part.color = ${c}`, ""] : []
  }
  const lines = partNames.flatMap((name) => {
    const c = colour(ownLook(tree.appearance, name))
    return c ? [`parts[${JSON.stringify(name)}].color = ${c}`] : []
  })
  return lines.length ? [colorsHead(), ...lines, "part = Compound(list(parts.values()))", ""] : []
}

const colorsHead = () => ta("# 颜色（在 Turnery 里设的）", "# Colors (set in Turnery)")

/** `body: true` = just parameters and features (for reading); otherwise a runnable file. */

/**
 * A feature's lines rewritten for a split body: `part` names one entry of
 * `parts`; a cut goes through every part; an addition joins the part it
 * touches; anything else runs on each part. Then `part` is the compound again.
 */
function onParts(lines: string[], f: Feature, names: string[]): string[] {
  const on = (name: string) => lines.map((l) => l.replace(/\bpart\b/g, `parts[${JSON.stringify(name)}]`))
  const whole = "part = Compound(list(parts.values()))"
  if (f.part) return [...on(f.part), whole]
  const last = lines[lines.length - 1]
  const cut = last.match(/^part = part - (tool_\w+)$/)
  if (cut) return [...lines.slice(0, -1), `parts = {k: v - ${cut[1]} for k, v in parts.items()}`, whole]
  const add = last.match(/^part = (tool_\w+) if part is None else part \+ \1$/)
  if (add)
    return [...lines.slice(0, -1), ta("# 加料接在它碰到的那个零件上", "# Added material joins the part it touches"), `joined = next(k for k, v in parts.items() if v.distance_to(${add[1]}) < 1e-6)`, `parts[joined] = parts[joined] + ${add[1]}`, whole]
  return [...names.flatMap(on), whole]
}

export function toBuild123d(tree: Tree, opts: { title?: string; body?: boolean } = {}): string {
  return buildCode(tree, opts).code
}

function prelude(title: string): string[] {
  // A docstring: one line, and nothing that could close it.
  const safeTitle = oneLine(title).replace(/\\/g, "\\\\").replace(/"/g, '\\"')
  return [
    ta(
      `"""${safeTitle}

由 Turnery 工作台的特征树生成（build123d 代数写法）。
Z 轴朝上，单位毫米。选择器按语义转成 build123d 的过滤；「来自某特征」按「落在该特征的工具体表面上」近似。
"""`,
      `"""${safeTitle}

Generated from a Turnery workbench feature tree (build123d algebra mode).
Z up, millimeters. Selectors become build123d filters by meaning; “made by a feature” is approximated as “lies on that feature's tool body surface”.
"""`,
    ),
    "import math",
    "from build123d import *",
    "",
    "",
    "def sin(d): return math.sin(math.radians(d))",
    "def cos(d): return math.cos(math.radians(d))",
    "def tan(d): return math.tan(math.radians(d))",
    "def atan(x): return math.degrees(math.atan(x))",
    "sqrt, pi, floor, ceil = math.sqrt, math.pi, math.floor, math.ceil",
    "",
    "",
    "def on_face(face, flat, offset=0):",
    '    """Sketch plane on a face: `flat` when the face is parallel to the datum; an inclined face gets its own (origin at its center, x level, y up the slope)."""',
    "    n = face.normal_at()",
    "    if abs(n.dot(flat.z_dir)) > 0.9999:",
    "        return flat",
    "    x = Vector(0, 0, 1).cross(n) if abs(n.Z) < 0.999 else Vector(1, 0, 0)",
    "    return Plane(origin=face.center() + n * offset, x_dir=x.normalized(), z_dir=n)",
    "",
    "",
    "def rib(part, plane, pts, t, flip=False):",
    ta(
      '    """筋：线的两端延长到很远，取被实体围住的那一侧，在草图平面两侧各 t/2。"""',
      '    """Rib: extend both ends of the line far out, keep the side the solid encloses, t/2 on each side of the sketch plane."""',
    ),
    "    far = 10 * part.bounding_box().diagonal",
    "    p = [Vector(*q) for q in pts]",
    "    a = p[0] - (p[1] - p[0]).normalized() * far",
    "    b = p[-1] + (p[-1] - p[-2]).normalized() * far",
    "    side = Vector(-(b - a).Y, (b - a).X).normalized() * far",
    "    bb = part.bounding_box()",
    "    box = Pos(bb.center()) * Box(bb.size.X, bb.size.Y, bb.size.Z)",
    "    inside = lambda s: all(lo > lo0 + 1e-3 and hi < hi0 - 1e-3 for lo, hi, lo0, hi0 in zip(s.bounding_box().min, s.bounding_box().max, bb.min, bb.max))",
    "    for s in ([-1, 1] if flip else [1, -1]):",
    "        outline = make_face(Polyline(a, *p[1:-1], b, b + side * s, a + side * s, close=True))",
    "        slab = extrude(plane * outline, amount=t / 2, both=True)",
    "        kept = [x for x in ((slab & box) - part).solids() if inside(x)]",
    "        if kept:",
    "            return Compound(kept)",
    ta('    raise ValueError("筋碰不到实体")', `    raise ValueError("The rib doesn't reach the solid")`),
    "",
    "",
    "def round_corners(face, corners):",
    '    """Round an outline\'s corners at these points: [((x, y), r), …]."""',
    "    for (x, y), r in corners:",
    "        face = fillet(face.vertices().sort_by_distance(Vector(x, y, 0))[0], radius=r)",
    "    return face",
    "",
    "",
    "def onto_band(face, depth, cut, plane, big=1000):",
    '    """The layer `depth` thick under (cut) or over (add) a planar or cylindrical face; on a cylinder, the side the sketch plane is on (both when it passes through the axis)."""',
    "    if face.geom_type == GeomType.PLANE:",
    "        n = face.normal_at()",
    "        return extrude(Plane(origin=face.center(), z_dir=n) * Rectangle(2 * big, 2 * big), amount=depth, dir=-n if cut else n)",
    "    axis, r = face.axis_of_rotation, face.radius",
    "    p = face.position_at(0.5, 0.5)",
    "    radial = (p - axis.position) - axis.direction * (p - axis.position).dot(axis.direction)",
    "    convex = face.normal_at(p).dot(radial) > 0",
    "    inner, outer = (r - depth, r) if cut == convex else (r, r + depth)",
    "    base = Plane(origin=axis.position - axis.direction * big, z_dir=axis.direction)",
    "    up = (Align.CENTER, Align.CENTER, Align.MIN)",
    "    band = base * (Cylinder(outer, 2 * big, align=up) - Cylinder(inner, 2 * big, align=up))",
    "    side = (plane.origin - axis.position).dot(plane.z_dir)",
    "    if abs(side) < 1e-6:",
    "        return band",
    "    return band & (Plane(origin=axis.position, z_dir=plane.z_dir * (1 if side > 0 else -1)) * Box(4 * big, 4 * big, 2 * big, align=up))",
    "",
    "",
    "def on_feature(items, tool):",
    '    """Faces / edges lying on a feature\'s tool body: an approximation of "made by that feature"."""',
    "    skin = tool.faces()",
    "    return ShapeList(i for i in items if min(f.distance_to(i.center()) for f in skin) < 1e-3)",
    "",
    "def inner_lip(holder, other, whole, plane, into, w, h, fit, lead):",
    '    """A lid\'s inner lip (Turnery split\'s lip): a ring round the inside of other\'s opening at the cut, fit in',
    "    from it and w thick, h into other; above the cut a 40-degree slope joins it to holder's wall.\"\"\"",
    "    origin = plane.origin",
    "    cut = [f for f in other.faces() if f.geom_type == GeomType.PLANE and abs(f.normal_at().dot(into)) > 0.999 and abs((f.center() - origin).dot(into)) < 1e-6]",
    "    holes = [(wire, Face(wire).area) for f in cut for wire in f.inner_wires()]",
    "    if not holes:",
    '        raise ValueError("no opening at the cut: an inner lip is for parts with a cavity")',
    "    big = max(a for _, a in holes)",
    "    def screw_hole(wire, area):  # a round hole no wider than 8: a screw's or a pin's",
    "        return area <= math.pi * 4 ** 2 and all(e.geom_type == GeomType.CIRCLE for e in wire.edges()) and abs(wire.length ** 2 / (4 * math.pi) - area) < 0.01 * area",
    "    box = whole.bounding_box()",
    "    reach = box.diagonal + (box.center() - origin).length",
    "    def through(wire):  # runs straight out of the part one way or the other: a bore, not a compartment",
    "        return any((whole & extrude(Face(wire), amount=reach, dir=d)).volume < 1e-3 for d in (into, -into))",
    "    openings = [wire for wire, a in holes if a == big or (a >= 0.1 * big and not screw_hole(wire, a) and not through(wire))]",
    "    def moved(wire, d, smaller):",
    "        if smaller and d <= 1e-9:",
    "            return Face(wire)",
    "        area = Face(wire).area",
    "        for s in (-1, 1) if smaller else (1, -1):",
    "            try:",
    "                f = Face(wire.offset_2d(s * d, kind=Kind.ARC))",
    "                if (1e-9 < f.area < area - 1e-9) if smaller else f.area > area + 1e-9:",
    "                    return f",
    "            except Exception:",
    "                pass",
    '        raise ValueError("the opening is too small for this lip")',
    "    width = fit + w",
    "    rise = width / math.tan(math.radians(40)) * 1.02",
    "    up = -into",
    "    body = holder",
    "    for wire in openings:",
    "        outer, inner = moved(wire, fit, True), moved(wire, fit + w, True)",
    "        ring = extrude(outer, amount=h, dir=into) - extrude(inner, amount=h, dir=into)",
    "        if lead > 0:",
    "            tip = ring.faces().group_by(Axis(origin, into))[-1]",
    "            ring = chamfer(tip.edges(), lead)",
    "        gusset = extrude(moved(wire, 0.3, False), amount=rise, dir=up) - extrude(inner, amount=rise, dir=up)",
    "        top = gusset.faces().sort_by(Axis(origin, up))[-1]",
    "        gusset = chamfer(top.inner_wires()[0].edges(), length=width, length2=rise * 0.999, reference=top)",
    "        # Of the band, what's outside the part is the bit in the cavity (touching the lip) and whatever pokes out",
    "        # through a lid that narrows above the cut (not touching it): that goes.",
    "        for loose in [s for s in (gusset - whole).solids() if s.distance_to(ring) > 1e-3]:",
    "            gusset = gusset - loose",
    "        body = body + ring + gusset",
    "    return body",
    "",
    "",
  ]
}
