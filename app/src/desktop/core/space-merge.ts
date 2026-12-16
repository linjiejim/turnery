// Merging Turnery's own files when both sides of a shared space changed one (#176). A part, an assembly and a
// shared parameter file are merged by what they hold: parameters by name, steps and requirements by id, the
// part info field by field. Only two changes to the same thing (or two different orders of the steps) wait for
// the person, who can choose for each of them. Notes are merged by id and never wait: two people each add theirs.
//
// What merges here may still not build (one side removed a parameter a step of the other uses): the engine
// rebuilds what merged and takes it back to the person when a step fails or a requirement stops passing.
import { FORMAT, headerOf, HEADER, treeFileText, withoutHeader } from "../../studio/format"
import { Tree } from "../../studio/dsl"
import type { PartNote } from "./protocol"
import { NOTES_EXT, partExtOf } from "./protocol"
import { asmExtOf, PARAMS_EXT } from "./sources"

/** One thing of a file the merge looks at, and what each side made of it. */
export type MergeItem = {
  /** `param:W`, `paramNote:W`, `feature:fillet1`, `check:size`, `info:material`, `appearance:color`, `field:uses`, `order:features`, `order:checks`. */
  key: string
  kind: "param" | "paramNote" | "feature" | "check" | "info" | "appearance" | "field" | "order"
  /** What people call it: the parameter's name, a step's name and id, a field. */
  name: string
  /** Each side's value in short (null: it isn't there, removed or never added). */
  base: string | null
  mine: string | null
  theirs: string | null
  /** Both sides changed it, each its own way: it waits for a choice. */
  clash: boolean
}

/** For items of a file: take this machine's value or the space's. */
export type ItemPicks = Record<string, "mine" | "theirs">

export type MergeOutcome =
  /** `items`: what changed on either side (none clash, or each was picked). */
  | { kind: "merged"; text: string; items: MergeItem[] }
  /** Some items clash and weren't picked: `items` lists every change, the clashing ones marked. */
  | { kind: "conflict"; items: MergeItem[] }
  /** A side was written by a newer Turnery: this one can't tell what all of it means, so it doesn't merge it. */
  | { kind: "newer"; format: number; app?: string }
  /** Not a file this knows how to merge (not one of Turnery's, or not JSON as it should be): the whole file is chosen. */
  | { kind: "opaque" }

const isNotes = (rel: string) => rel.toLowerCase().endsWith(NOTES_EXT)
const isParams = (rel: string) => rel.toLowerCase().endsWith(PARAMS_EXT)
const isModel = (rel: string) => partExtOf(rel) !== null || asmExtOf(rel) !== null

/** Files merged by what they hold rather than chosen whole. */
export const mergeable = (rel: string) => isModel(rel) || isParams(rel) || isNotes(rel)

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v)

const keysInOrder = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(keysInOrder) : isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, keysInOrder(v[k])])) : v
/** A value as compared: the same whatever its key order. undefined: not there. */
const canon = (v: unknown) => (v === undefined ? undefined : JSON.stringify(keysInOrder(v)))

/** A value in short, for the person choosing. */
function shown(v: unknown, kind: MergeItem["kind"]): string | null {
  if (v === undefined) return null
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v)
  let body = v
  // A step's or a requirement's id and name are said already, in its name.
  if (isObject(v) && (kind === "feature" || kind === "check")) {
    const { id: _id, name: _name, intent: _intent, ...rest } = v
    void _id
    void _name
    void _intent
    body = rest
  }
  const text = JSON.stringify(body)
  return text.length > 240 ? `${text.slice(0, 239)}…` : text
}

function parse(bytes: Uint8Array | string | null): unknown {
  if (bytes === null) return {}
  try {
    return JSON.parse(typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes))
  } catch {
    return undefined
  }
}

const CLASH = Symbol("clash")

class Merger {
  items: MergeItem[] = []
  clashed = false
  private picks: ItemPicks
  constructor(picks: ItemPicks) {
    this.picks = picks
  }

  /** One thing, three ways. undefined: it isn't there afterwards. */
  one(key: string, kind: MergeItem["kind"], name: string, b: unknown, m: unknown, t: unknown): unknown {
    const [cb, cm, ct] = [canon(b), canon(m), canon(t)]
    if (cm === cb && ct === cb) return m
    const clash = cm !== cb && ct !== cb && cm !== ct
    this.items.push({ key, kind, name, base: shown(b, kind), mine: shown(m, kind), theirs: shown(t, kind), clash })
    const pick = this.picks[key]
    if (pick) return pick === "mine" ? m : t
    if (cm === ct || ct === cb) return m
    if (cm === cb) return t
    this.clashed = true
    return CLASH
  }

  /** A map of named things (parameters, their notes, the part info): each name on its own. */
  record(kind: MergeItem["kind"], b: unknown, m: unknown, t: unknown): Json | undefined {
    const [rb, rm, rt] = [b, m, t].map((x) => (isObject(x) ? x : {}))
    const out: Json = {}
    for (const k of [...new Set([...Object.keys(rm), ...Object.keys(rt), ...Object.keys(rb)])]) {
      const v = this.one(`${kind}:${k}`, kind, k, rb[k], rm[k], rt[k])
      if (v !== undefined && v !== CLASH) out[k] = v
    }
    // Kept as the sides have it: there when either has it, even empty.
    return isObject(m) || isObject(t) || Object.keys(out).length ? out : undefined
  }

  /** A list of things with ids (steps, requirements): each by its id, and their order. null: a side's list has no ids to go by. */
  list(kind: "feature" | "check", b: unknown, m: unknown, t: unknown): Json[] | undefined | null {
    const sides = [b, m, t].map((x) => (x === undefined ? [] : x))
    if (!sides.every((x) => Array.isArray(x) && x.every((e) => isObject(e) && typeof e.id === "string"))) return null
    const [lb, lm, lt] = sides as Json[][]
    const ids = (l: Json[]) => l.map((e) => e.id as string)
    if ([lb, lm, lt].some((l) => new Set(ids(l)).size !== l.length)) return null
    const by = (l: Json[]) => new Map(l.map((e) => [e.id as string, e]))
    const [mb, mm, mt] = [by(lb), by(lm), by(lt)]
    const kept = new Map<string, Json>()
    for (const id of [...new Set([...ids(lm), ...ids(lt), ...ids(lb)])]) {
      const e = mm.get(id) ?? mt.get(id) ?? mb.get(id)!
      const label = typeof e.name === "string" && e.name ? `${e.name} · ${id}` : id
      const v = this.one(`${kind}:${id}`, kind, label, mb.get(id), mm.get(id), mt.get(id))
      if (v !== undefined && v !== CLASH) kept.set(id, v as Json)
    }
    const order = this.order(kind, ids(lb), ids(lm), ids(lt), kept)
    if (!order) return undefined
    return Array.isArray(m) || Array.isArray(t) || kept.size ? order.map((id) => kept.get(id)!) : undefined
  }

  /**
   * The order of a list. A side that only added or removed things kept the order; one that moved things
   * changed it. Both moving things, differently, is a clash (the person picks one side's order).
   */
  private order(kind: "feature" | "check", b: string[], m: string[], t: string[], kept: Map<string, unknown>): string[] | null {
    const inAll = (l: string[], ...others: string[][]) => l.filter((id) => others.every((o) => o.includes(id)))
    const same = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i])
    const movedM = !same(inAll(m, b), inAll(b, m))
    const movedT = !same(inAll(t, b), inAll(b, t))
    let lead = movedT && !movedM ? t : m
    if (movedM && movedT && !same(inAll(m, b, t), inAll(t, b, m))) {
      const names = (l: string[]) => l.join(" → ")
      this.items.push({ key: `order:${kind}s`, kind: "order", name: `${kind}s`, base: names(b), mine: names(m), theirs: names(t), clash: true })
      const pick = this.picks[`order:${kind}s`]
      if (!pick) {
        this.clashed = true
        return null
      }
      lead = pick === "mine" ? m : t
    }
    const other = lead === m ? t : m
    const out = lead.filter((id) => kept.has(id))
    // What only the other side has goes after what comes before it there (and after what the leading side added there).
    other.forEach((id, i) => {
      if (!kept.has(id) || out.includes(id)) return
      let at = 0
      for (let j = i - 1; j >= 0; j--) {
        const k = out.indexOf(other[j])
        if (k >= 0) {
          at = k + 1
          break
        }
      }
      while (at < out.length && !other.includes(out[at])) at++
      out.splice(at, 0, id)
    })
    for (const id of kept.keys()) if (!out.includes(id)) out.push(id)
    return out
  }

  /** Any other field of the file, as a whole. */
  field(k: string, b: Json, m: Json, t: Json): unknown {
    const v = this.one(`field:${k}`, "field", k, b[k], m[k], t[k])
    return v === CLASH ? undefined : v
  }
}

/** Fields a model file holds that are merged item by item; any other is merged whole. */
const MODEL_SECTIONS = ["params", "paramNotes", "features", "checks", "info", "appearance"]

/**
 * Merge a file both sides changed. `base`: the file as it last synced (null: there was none, both added it).
 * `picks`: what the person chose for items that clash (or for any other item, to take that side's).
 */
export function mergeFile(rel: string, base: Uint8Array | string | null, mine: Uint8Array | string, theirs: Uint8Array | string, picks: ItemPicks = {}): MergeOutcome {
  if (!mergeable(rel)) return { kind: "opaque" }
  const [b, m, t] = [parse(base), parse(mine), parse(theirs)]
  if (![b, m, t].every(isObject)) return { kind: "opaque" }
  const sides = [b, m, t] as Json[]
  if (isNotes(rel)) return mergeNotes(sides[0], sides[1], sides[2])
  const newest = sides.map(headerOf).reduce<{ format: number; app?: string } | null>((a, h) => (h && (!a || h.format > a.format) ? h : a), null)
  if (newest && newest.format > FORMAT) return { kind: "newer", format: newest.format, ...(newest.app ? { app: newest.app } : {}) }
  const [rb, rm, rt] = sides.map((s) => withoutHeader(s) as Json)
  const g = new Merger(picks)
  const out: Json = {}
  const put = (k: string, v: unknown) => {
    if (v !== undefined) out[k] = v
  }
  if (isParams(rel)) {
    put("params", g.record("param", rb.params, rm.params, rt.params) ?? {})
    const notes = g.record("paramNote", rb.paramNotes, rm.paramNotes, rt.paramNotes)
    if (notes && Object.keys(notes).length) out.paramNotes = notes
  } else {
    put("params", g.record("param", rb.params, rm.params, rt.params) ?? {})
    put("paramNotes", g.record("paramNote", rb.paramNotes, rm.paramNotes, rt.paramNotes))
    const features = g.list("feature", rb.features, rm.features, rt.features)
    const checks = g.list("check", rb.checks, rm.checks, rt.checks)
    if (features === null || checks === null) return { kind: "opaque" }
    put("features", features ?? [])
    put("checks", checks)
    put("info", g.record("info", rb.info, rm.info, rt.info))
    put("appearance", g.record("appearance", rb.appearance, rm.appearance, rt.appearance))
  }
  const skip = new Set([...MODEL_SECTIONS, HEADER])
  for (const k of [...new Set([...Object.keys(rm), ...Object.keys(rt), ...Object.keys(rb)])]) if (!skip.has(k)) put(k, g.field(k, rb, rm, rt))
  if (g.clashed) return { kind: "conflict", items: g.items }
  if (isParams(rel)) {
    // The layout Turnery writes a parameter file in (sources.ts sharedText), whatever else it holds after.
    const { params, paramNotes, ...rest } = out
    return { kind: "merged", text: `${JSON.stringify({ params, ...(paramNotes ? { paramNotes } : {}), ...rest }, null, 2)}\n`, items: g.items }
  }
  // Written as Turnery writes a model, so a merge that holds what a side holds reads as that side.
  const tree = Tree.safeParse(out)
  if (!tree.success) return { kind: "opaque" }
  return { kind: "merged", text: treeFileText(tree.data), items: g.items }
}

// ------------------------------------------------------------------ notes

/** When a note was last changed: written, edited, or handled or opened again. */
const touched = (n: PartNote) => Math.max(n.createdAt ?? 0, n.editedAt ?? 0, n.statusAt ?? n.resolvedAt ?? 0)

/**
 * Notes by id, everyone's kept: one only a side changed takes that side; one removed on a side and changed on
 * the other stays; both changed it, the later change wins. Two notes with the same number (written on two
 * machines at once) get new numbers, the later one moving.
 */
function mergeNotes(b: Json, m: Json, t: Json): MergeOutcome {
  const notesOf = (f: Json) => new Map((Array.isArray(f.notes) ? f.notes : []).filter((n): n is PartNote => isObject(n) && typeof n.id === "string" && typeof n.n === "number").map((n) => [n.id, n]))
  const [nb, nm, nt] = [notesOf(b), notesOf(m), notesOf(t)]
  const out: PartNote[] = []
  for (const id of new Set([...nm.keys(), ...nt.keys(), ...nb.keys()])) {
    const [x, y, z] = [nb.get(id), nm.get(id), nt.get(id)]
    const [cb, cm, ct] = [canon(x), canon(y), canon(z)]
    let keep: PartNote | undefined
    if (cm === ct || ct === cb) keep = y
    else if (cm === cb) keep = z
    // Removed on one side, changed on the other: the change is kept.
    else if (!y || !z) keep = y ?? z
    else keep = touched(z) > touched(y) ? z : y
    if (keep) out.push(keep)
  }
  out.sort((p, q) => (p.createdAt ?? 0) - (q.createdAt ?? 0) || (p.id < q.id ? -1 : p.id > q.id ? 1 : 0))
  const numbers = (f: Json) => (typeof f.next === "number" ? f.next : 1)
  let next = Math.max(numbers(m), numbers(t), ...out.map((n) => n.n + 1))
  const used = new Set<number>()
  const notes = out.map((n) => {
    if (!used.has(n.n)) {
      used.add(n.n)
      return n
    }
    const moved = { ...n, n: next++ }
    used.add(moved.n)
    return moved
  })
  return { kind: "merged", text: `${JSON.stringify({ next, notes }, null, 2)}\n`, items: [] }
}
