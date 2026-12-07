// Exporting a body: STEP (a named solid per part, coloured where a colour is set), STL (one file, or a
// zip of one per part) and 3MF for a slicer.
import { getOC, type Shape3D } from "replicad"
import { colorName, hexOf, type Appearance, type Look } from "../appearance"
import { stepAscii, zipStore } from "../zip"
import { ta } from "../../lib/agent-lang"
import { describeError } from "./errors"
import { meshShape } from "./mesh"
import type { Step } from "./types"

/**
 * STEP or STL of the body; after a split, one STEP with a named solid per part, or a zip of one STL per
 * part. STEP and 3MF carry the colours set on the parts (STL has none). `parts`: each part's body and
 * look (one entry for an unsplit body).
 */
export async function exportStep(format: "step" | "stl" | "3mf", step: Step, parts: { name: string; body: Shape3D; look: Look }[]): Promise<Blob> {
  const split = !!step.parts && step.parts.length > 1
  // A STEP part with nothing set is exported in its file's main colour.
  const looks = parts.map((l) => (l.look.color || !l.look.fileColor ? l : { ...l, look: { ...l.look, color: l.look.fileColor } }))
  if (format === "3mf") return threeMF(looks)
  if (!split && format === "step" && !hexOf(looks[0].look.color)) return step.body!.blobSTEP()
  if (!split && format === "stl") return stlOf(step.body!, step.mainName ?? "零件")
  if (format === "step") return new Blob([stepAscii(new TextDecoder().decode(stepWithLooks(looks)))], { type: "application/STEP" })
  const files = await Promise.all(
    looks.map(async (p) => ({ name: `${p.name.replace(/[\\/:*?"<>|]/g, "_")}.stl`, data: new Uint8Array(await stlOf(p.body, p.name).arrayBuffer()) })),
  )
  return zipStore(files)
}

/**
 * 3MF for a slicer: one object per part in one file, millimetres, meshed as finely as the STL.
 * A zip of three XML files (stored, like the STL zip).
 */
function threeMF(parts: { name: string; body: Shape3D; look?: Appearance }[]): Blob {
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!)
  const num = (x: number) => String(Math.round(x * 1e4) / 1e4)
  const colored = parts.filter((p) => hexOf(p.look?.color))
  // Resource ids: the materials first, the objects after them (ids are unique across resources).
  const MATERIALS = parts.length + 1
  const objects = parts.map((p, i) => {
    let m
    try {
      m = meshShape(p.body, 0.01, 0.1)
    } catch (e) {
      throw new Error(ta(`「${p.name}」没能三角化成 3MF（${describeError(e).message}）；可以先导出 STEP`, `Couldn't triangulate “${p.name}” for 3MF (${describeError(e).message}); you can export STEP for now`))
    }
    // Each face is meshed with its own copy of its border: one vertex per point as written (0.1 µm),
    // so faces share their edges, and no triangle left with two corners on one point (at a pole).
    const v: string[] = []
    const ids = new Map<string, number>()
    const id = new Uint32Array(m.vertices.length / 3)
    for (let k = 0; k < m.vertices.length; k += 3) {
      const at = `x="${num(m.vertices[k])}" y="${num(m.vertices[k + 1])}" z="${num(m.vertices[k + 2])}"`
      let n = ids.get(at)
      if (n === undefined) {
        ids.set(at, (n = v.length))
        v.push(`<vertex ${at}/>`)
      }
      id[k / 3] = n
    }
    const t: string[] = []
    for (let k = 0; k < m.triangles.length; k += 3) {
      const [a, b, c] = [id[m.triangles[k]], id[m.triangles[k + 1]], id[m.triangles[k + 2]]]
      if (a !== b && b !== c && c !== a) t.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`)
    }
    const k = colored.indexOf(p)
    const material = k >= 0 ? ` pid="${MATERIALS}" pindex="${k}"` : ""
    return `<object id="${i + 1}" type="model" name="${esc(p.name)}"${material}><mesh><vertices>${v.join("")}</vertices><triangles>${t.join("")}</triangles></mesh></object>`
  })
  // The core spec's base materials: one per coloured part, its display colour sRGB (clear ones see-through).
  const bases = colored.map((p) => `<base name="${esc(colorName(p.look!.color))}" displaycolor="${hexOf(p.look!.color)!.toUpperCase()}${p.look!.finish === "clear" ? "66" : "FF"}"/>`)
  const resources = (bases.length ? `<basematerials id="${MATERIALS}">${bases.join("")}</basematerials>` : "") + objects.join("")
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Turnery</metadata><resources>${resources}</resources><build>${parts.map((_, i) => `<item objectid="${i + 1}"/>`).join("")}</build></model>\n`
  const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n`
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n`
  const enc = new TextEncoder()
  return zipStore([
    { name: "[Content_Types].xml", data: enc.encode(types) },
    { name: "_rels/.rels", data: enc.encode(rels) },
    { name: "3D/3dmodel.model", data: enc.encode(model) },
  ])
}

/** sRGB 0–1 → linear: OpenCascade keeps colours linear and writes them to STEP as sRGB again. */
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/**
 * STEP with a named solid per part, coloured where a colour is set (clear ones partly see-through).
 * replicad's exportSTEP colours every part, red when none is given; here an unset part stays unset.
 */
function stepWithLooks(parts: { name: string; body: Shape3D; look?: Appearance }[]): Uint8Array {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any
  const made: { delete(): void }[] = []
  const keep = <T extends { delete(): void }>(x: T) => (made.push(x), x)
  const text = (s: string) => keep(new oc.TCollection_ExtendedString(s, true))
  const file = `/turnery-export-${Math.random().toString(36).slice(2)}.step`
  try {
    const doc = keep(new oc.TDocStd_Document(text("XmlOcaf")))
    oc.XCAFDoc_ShapeTool.SetAutoNaming(false)
    const main = keep(doc.Main())
    const shapes = oc.XCAFDoc_DocumentTool.ShapeTool(main)
    const colors = oc.XCAFDoc_DocumentTool.ColorTool(main)
    for (const p of parts) {
      const node = keep(shapes.NewShape())
      shapes.SetShape(node, p.body.wrapped)
      oc.TDataStd_Name.Set(node, text(p.name))
      const hex = hexOf(p.look?.color)
      if (!hex) continue
      const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255))
      colors.SetColor(node, keep(new oc.Quantity_ColorRGBA(r, g, b, p.look?.finish === "clear" ? 0.4 : 1)), oc.XCAFDoc_ColorType.XCAFDoc_ColorSurf)
    }
    shapes.UpdateAssemblies()
    const writer = keep(new oc.STEPCAFControl_Writer(keep(new oc.XSControl_WorkSession()), false))
    writer.SetColorMode(true)
    writer.SetNameMode(true)
    writer.SetLayerMode(true)
    oc.Interface_Static.SetIVal("write.surfacecurve.mode", 1)
    oc.Interface_Static.SetIVal("write.precision.mode", 0)
    oc.Interface_Static.SetIVal("write.step.assembly", 2)
    oc.Interface_Static.SetIVal("write.step.schema", 5)
    if (!writer.Perform(doc, file, keep(new oc.Message_ProgressRange()))) throw new Error(ta("STEP 文件没能写出来", "Couldn't write the STEP file"))
    return oc.FS.readFile(file) as Uint8Array
  } finally {
    try {
      getOC().FS.unlink(file)
    } catch {
      /* never written */
    }
    for (const x of made.reverse()) {
      try {
        x.delete()
      } catch {
        /* owned by the document */
      }
    }
  }
}

/**
 * Binary STL of a body. Chords stay within 0.01 mm of the surface, ten times finer than a 0.1 mm print
 * layer; replicad's default of 0.001 mm made a 1.9 mm O-ring 5 MB and a whole assembly 160 MB.
 */
function stlOf(body: Shape3D, name: string): Blob {
  try {
    return body.blobSTL({ binary: true, tolerance: 0.01, angularTolerance: 0.1 }) as Blob
  } catch (e) {
    throw new Error(ta(`「${name}」没能三角化成 STL（${describeError(e).message}）；可以先导出 STEP`, `Couldn't triangulate “${name}” for STL (${describeError(e).message}); you can export STEP for now`))
  }
}
