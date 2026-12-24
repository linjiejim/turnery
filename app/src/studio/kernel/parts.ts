// Several parts in one model: material added under a new part name starts a part of its own, and after
// a split (or with several parts) a body feature runs on each part.
import { measureShapeVolumeProperties, type Shape3D } from "replicad"
import { addsMaterial, OP_NAMES, type Feature, type Tree } from "../dsl"
import { ta } from "../../lib/agent-lang"
import { InputError } from "./errors"
import { relation, TooComplex } from "./pieces"
import { compoundOf, countOf } from "./topo"
import type { ApplyOut, Part, Step } from "./types"
import { fmt } from "./vec"
import { listed, unclosed } from "./words"

/** Warnings about the body as a whole, which a step run on one part drops (matched in either language). */
const APART = /不相连的实体|separate solids/
const MISSED = /没有碰到实体|doesn't touch the solid/
/** The part of APART that's news even on one part: the added material doesn't join it. */
const JOIN = /新加的料|The new material/

/** One feature on one body (Kernel.apply). */
type Apply = (f: Feature, prev: Step | null, warnings: string[]) => ApplyOut

/** Does `f` add material under a part name the model doesn't have yet (with a body already there)? */
export function startsPart(f: Feature, prev: Step | null) {
  if (!f.part || !addsMaterial(f) || !prev?.body) return false
  if (prev.parts && prev.parts.length > 1) return !prev.parts.some((p) => p.name === f.part)
  return f.part !== (prev.mainName ?? "主体")
}

/** A pattern or mirror of features that all went to one part goes to that part too. */
export function partOf(f: Feature, tree: Tree): string | undefined {
  if (f.part || !((f.op === "linear_pattern" || f.op === "circular_pattern" || f.op === "mirror") && f.features?.length)) return f.part
  const parts = new Set(f.features.map((id) => tree.features.find((x) => x.id === id)?.part))
  const [only] = parts
  return parts.size === 1 && only ? only : undefined
}

/**
 * Material added under a part name that doesn't exist yet: the tool body alone becomes a new part,
 * not merged with anything. The body that was there becomes a part too (its first name, or 「主体」).
 */
export function newPart(f: Feature, prev: Step, warnings: string[], apply: Apply): ApplyOut {
  const name = f.part!
  if ("until" in f && f.until)
    throw new InputError(
      ta(
        `新建零件「${name}」时不能用 until：新零件不和别的料合并，没有「碰到为止」。写 distance`,
        `A new part (“${name}”) can't use until: a new part doesn't merge with other material, so there is no “until it touches”. Write distance`,
      ),
    )
  const alone: Step = { ...prev, body: null, origins: [], parts: undefined, partOrigins: undefined }
  const w: string[] = []
  const out = apply(f, alone, w)
  warnings.push(...w.filter((x) => !APART.test(x)))
  if (!out.body) throw new InputError(ta("这一步没有生成实体", "This step made no solid"))
  const before: Part[] =
    prev.parts && prev.parts.length > 1
      ? prev.parts.map((p) => ({ ...p, owned: false }))
      : [{ name: prev.mainName ?? "主体", body: prev.body!, explode: [0, 0, 0], owned: false, auto: true }]
  for (const p of before) {
    try {
      const r = relation(out.body, p.body, true)
      if (r.overlap > 1e-6) warnings.push(ta(`新零件「${name}」和「${p.name}」重叠 ${fmt(r.overlap)} mm³`, `New part “${name}” overlaps “${p.name}” by ${fmt(r.overlap)} mm³`))
      else if (r.open.length) {
        const why = unclosed([{ name, body: out.body }, p].filter((x) => r.open.includes(x.body)).map((x) => x.name))
        warnings.push(ta(`没有查新零件「${name}」和「${p.name}」有没有重叠：${why}`, `Overlap between new part “${name}” and “${p.name}” not checked: ${why}`))
      }
    } catch (e) {
      if (!(e instanceof TooComplex)) throw e
      warnings.push(ta(`新零件「${name}」和「${p.name}」太复杂，没有查重叠：${e.message}`, `New part “${name}” and “${p.name}” are too complex; overlap not checked: ${e.message}`))
    }
  }
  const parts: Part[] = [...before, { name, body: out.body, explode: [0, 0, 0], owned: true, auto: true }]
  const named = prev.parts && prev.parts.length > 1 ? "" : prev.mainName ? "" : ta("；原来的实体叫作「主体」", "; the original solid is named “主体”")
  return { ...out, body: compoundOf(parts.map((p) => p.body)), parts, summary: `${out.summary} · ${ta(`新零件「${name}」`, `new part “${name}”`)}${named}` }
}

/**
 * A body feature after a split, run on the parts: `part` picks one; else a
 * cut changes every part it reaches, an addition must join exactly one part,
 * and shell / draft / whole-body mirror must say which part.
 */
export function onParts(f: Feature, prev: Step, parts: Part[], warnings: string[], apply: Apply): ApplyOut {
  const names = listed(parts.map((p) => p.name))
  const named = f.part ? parts.filter((p) => p.name === f.part) : parts
  if (f.part && !named.length) throw new InputError(ta(`没有叫「${f.part}」的零件：现在有 ${names}`, `No part named “${f.part}”: there are ${names}`))
  if (!f.part && (f.op === "shell" || f.op === "draft" || (f.op === "mirror" && !f.features?.length)))
    throw new InputError(ta(`拆件之后${OP_NAMES[f.op]}要写 part，指定作用在哪个零件上（${names}）`, `After a split, ${f.op} needs part to say which part it acts on (${names})`))
  const runs: { p: Part; out: ApplyOut; w: string[] }[] = []
  let firstError: unknown = null
  for (const p of named) {
    const k = parts.indexOf(p)
    const own: Step = { ...prev, body: p.body, origins: prev.partOrigins?.[k] ?? [], parts: undefined }
    const w: string[] = []
    try {
      runs.push({ p, out: apply(f, own, w), w })
    } catch (e) {
      firstError ??= e
    }
  }
  if (!runs.length) throw firstError
  const vol = (x: Shape3D) => measureShapeVolumeProperties(x).volume
  const changed = runs.filter((r) => r.out.body && Math.abs(vol(r.out.body) - vol(r.p.body)) > 1e-6 * Math.max(1, vol(r.p.body)))
  const adds = f.op === "rib" || (f.op === "import" && f.mode === "add") || runs.some((r) => r.out.tools?.some((t) => t.mode === "add"))
  let used = changed
  if (adds && !f.part) {
    used = changed.filter((r) => countOf(r.out.body!, "solid") === countOf(r.p.body, "solid"))
    if (used.length !== 1) {
      for (const r of runs) if (r.out.body && r.out.body !== r.p.body) r.out.body.delete()
      throw new InputError(
        used.length
          ? ta(`加的料碰到了 ${used.map((r) => r.p.name).join("、")}：写 part 指定加在哪个零件上`, `The added material touches ${used.map((r) => r.p.name).join(", ")}: write part to say which part it goes on`)
          : ta(`加的料没有接上任何零件：写 part 指定加在哪个零件上（${names}）`, `The added material doesn't join any part: write part to say which part it goes on (${names})`),
      )
    }
  }
  if (!used.length) warnings.push(ta("这一步没有改到任何零件", "This step didn't change any part"))
  // A run on one part drops what's about the whole body ("now N separate solids"), not that the material added
  // to a part it was named for doesn't join it.
  for (const r of used) warnings.push(...r.w.filter((w) => !MISSED.test(w) && !(APART.test(w) && !(f.part && JOIN.test(w)))))
  // Outputs not used, and the tools of all but the first run, are freed.
  for (const r of runs) if (!used.includes(r) && r.out.body && r.out.body !== r.p.body) r.out.body.delete()
  runs.slice(1).forEach((r) => r.out.tools?.forEach((t) => t.tool.delete()))
  const next: Part[] = parts.map((p) => {
    const r = used.find((x) => x.p === p)
    return r ? { ...p, body: r.out.body!, owned: true } : { ...p, owned: false }
  })
  const body = compoundOf(next.map((p) => p.body))
  const first = (used[0] ?? runs[0]).out
  return { ...first, body, parts: next, summary: `${first.summary} · ${used.length ? listed(used.map((r) => r.p.name)) : ta("没有改到零件", "no part changed")}` }
}
