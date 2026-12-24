// The feature-tree interpreter. Rebuilds a Tree feature by feature with
// replicad (OpenCascade), caches every step by tree prefix so an edit only
// recomputes what follows it, and records for every face which feature first
// made it (face provenance) and whether this step made it new / modified it.
// How each kind of feature is built is its own module (features/<op>/kernel.ts);
// what the window and the agent ask about the model is in display.ts, inspect.ts
// and pick.ts; components, drawings, exports and the step store each have theirs.
//
// Runs unchanged in a Web Worker (the studio) and in Node (evals, tests).
import type { AnyShape, Face, Shape3D } from "replicad"
import type { PickInfo } from "../annotations"
import { ownLook, isSet, type Appearance, type Look } from "../appearance"
import { inputsOf } from "./dependencies"
import { geometryOnly } from "../info"
import { addsMaterial, componentName, displayName, EMPTY_TREE, type Feature, type PlaneRef, type Tree } from "../dsl"
import { num, resolveParams, type Scope } from "../expr"
import { kernelOf, type OpKernel } from "../features/kernel"
import { agentLang, ta } from "../../lib/agent-lang"
import { buildComponent, componentKey, hardwareOf, trailLook, rigidOf, unplace, withFileColor } from "./assembly"
import { boundsOf, FACE_IDS, faceIds, massOf, sizeOf, stats, volumeOf } from "./body"
import { runChecks, type CheckBodies, type CheckResult } from "./check"
import { packDisplay, assemblyDisplay, placeDisplay, displayFor } from "./component-display"
import { narrows, slivers } from "./diagnose"
import { dimensionsOf, type Dim, type StepGeom } from "./dims"
import { displayOf } from "./display"
import { DrawingJob, MESH_DRAWING_TRIANGLES, PRINCIPAL, type DrawingData, type DrawingPage, type DrawingRequest } from "./drawing"
import { drawingPages, pageDrawing, PAGE_SEP, type Pages } from "./drawing-pages"
import { describeError, explain, InputError } from "./errors"
import { exportStep } from "./export"
import { inspectText } from "./inspect"
import type { MeasureResult, MeasureSpec } from "./measure"
import { classifyFaces, faceSignatures, meshBody, meshFaces, type Mesh } from "./mesh"
import { newPart, onParts, partOf, startsPart } from "./parts"
import { faceEdges, locate, measureOn, pickInfo, selectorFor } from "./pick"
import { sizesOn, type SizesResult } from "./sizes"
import { openShapes, overlapVolume, Pieces, TooComplex } from "./pieces"
import { resolvePlane } from "./plane"
import { DIRTY, KEEP_AT_ONCE_MS, keepChecks, KEPT, keptChecks, recordOf, restoreMesh, restoreStep, STORE_VERSION } from "./store"
import { contentHash, readStep } from "./step-file"
import { suppressedOf } from "./suppressed"
import { count } from "./tool-body"
import { bounded, compoundOf, facesOf } from "./topo"
import type { ApplyOut, Asset, BodyStats, BuildHooks, BuildReport, CompiledComponent, ComponentSource, ContextSource, DisplayData, FeatureResult, OpContext, OverlapJob, Part, Ref, ResolvedPlane, SketchData, Step, StepStore, Tool, Trail } from "./types"
import { BuildStopped } from "./types"
import { applyR } from "./mates"
import { fmt, mul, type V3 } from "./vec"
import { quoted, unclosed } from "./words"

export type { BodyStats, BuildHooks, BuildProgress, BuildReport, CompiledComponent, ComponentSource, ContextSource, DisplayData, FaceColors, FeatureResult, Placement, StepStore, Trail } from "./types"
export { BuildStopped } from "./types"
export type { StepRecord } from "./store"
export { componentKey } from "./assembly"
export { mergeOverlaps } from "./tool-body"

const SKIPPED = () => ta("前面的特征失败了，这一步没有重建", "An earlier feature failed: this step wasn't rebuilt")
const suppressedBy = (name: string) => ta(`已压缩（它用到的「${name}」被压缩了）`, `Suppressed (“${name}”, which it uses, is suppressed)`)

export class Kernel {
  /** Component preparation needs exact geometry and selectors, not the part editor's diagnostics. */
  private readonly componentOnly: boolean
  /** Where built steps are kept between sessions (none: every session builds from scratch). */
  private readonly store: StepStore | null
  constructor(componentOnly = false, store: StepStore | null = null) {
    this.componentOnly = componentOnly
    this.store = componentOnly ? null : store
  }

  private steps: Step[] = []
  private invalidParams = false
  private scope: Scope = {}
  private tree: Tree = EMPTY_TREE
  /** Files the tree imports, by the name written in the feature. Empty on the site (no files to read). */
  private assets = new Map<string, Asset>()
  private assetsGiven = false
  /** Parsed files by content, so switching parts doesn't parse them again. */
  private parsed = new Map<string, AnyShape>()
  /** Editing a part inside an assembly: the other parts, placed in this part's frame, drawn see-through (read-only). */
  private context: Ref[] = []
  private contextSelfName: string | null = null
  private contextKey = ""
  /** The context the last rebuild measured its checks against (a restyle must not keep checks of an old one). */
  private builtContextKey = ""
  /** An assembly's components as the host read them, by the file name written in the feature, and their content keys. */
  private components = new Map<string, { source: ComponentSource; key: string }>()
  private componentsGiven = false
  private overlapJobs: OverlapJob[] = []
  private trackOrigins = true
  /** The requirements as last measured, on which step's body. */
  private checked: { step: Step; same: string; results: CheckResult[] } | null = null

  /** The host hands over what an assembly's `component` features read. Call before `rebuild`. */
  setComponents(list: ComponentSource[]) {
    this.componentsGiven = true
    this.components = new Map(list.map((c) => [c.file, { source: c, key: componentKey(c) }]))
    // A component file changed (or went): the drawing pages built from the old content go, kernels and all;
    // the others (by content, sub-assemblies' parts too) stay.
    if (!this.pages.size) return
    const now = new Set<string>()
    const reach = (l: ComponentSource[]) => l.forEach((c) => (now.add(componentKey(c)), reach(c.components ?? [])))
    reach(list)
    for (const [key, page] of this.pages)
      if (!now.has(key)) {
        page.dispose()
        this.pages.delete(key)
      }
  }

  /** Let go of the drawing pages' kernels (this model isn't the one shown any more). */
  releaseDrawings() {
    this.dropPages()
  }

  /** An assembly's later drawing pages, by component content: each holds the kernel its part was built in (the last few kept). */
  private pages: Pages = new Map()
  private dropPages() {
    for (const p of this.pages.values()) p.dispose()
    this.pages.clear()
  }

  /**
   * Editing a part inside an assembly: build the other components (cached) and place them in this part's
   * frame as see-through, read-only reference bodies. Null leaves the assembly.
   */
  setContext(ctx: ContextSource | null, open: Iterable<Kernel> = []) {
    // Context parts draw see-through and uncoloured: their colours never rebuild the context.
    const geometry = ctx && JSON.stringify(geometryOnly(ctx.tree))
    const sources = ctx?.components.map(c => [c.file, componentKey(c)] as const) ?? []
    const key = ctx ? JSON.stringify([ctx.self, geometry, sources]) : ""
    if (key === this.contextKey) return
    this.context.forEach((r) => r.shape.delete())
    this.context = []
    this.contextSelfName = null
    this.contextKey = key
    if (!ctx) return
    // Borrow only completed placements, never ownership of the assembly's
    // native shapes. A changed source, a partial build or an import falls back.
    const placed = ctx.tree.features.every(f => f.op === "component") && [...open].find(k =>
      k !== this && !k.contextKey && !k.assets.size && !k.invalidParams &&
      k.steps.length === ctx.tree.features.length && k.steps.every(s => s.result.state === "ok" || s.result.state === "suppressed") &&
      k.components.size === sources.length && sources.every(([file, hash]) => k.components.get(file)?.key === hash) &&
      JSON.stringify(geometryOnly(k.tree)) === geometry && k.keysOf(ctx.tree).every((key, i) => k.steps[i].key === key))
    const sub = placed || new Kernel()
    try {
      if (!placed) {
        sub.setComponents(ctx.components)
        // Placement needs no interference report. The assembly runs its own diagnostics.
        sub.rebuild(ctx.tree, { deferChecks: true })
      }
      const parts = sub.lastBuilt(Infinity)?.parts ?? []
      const comp = (id?: string) => ctx.tree.features.find((x) => x.id === id)
      const self = parts.find((p) => { const c = comp(p.component); return c?.op === "component" && c.file === ctx.self })
      // A part with nothing in it yet has no shape to place: it sits where its own rotate / at put it.
      let where = self?.placement
      let selfId = self?.component
      if (!where) {
        const f = ctx.tree.features.find((x): x is Extract<Feature, { op: "component" }> => x.op === "component" && x.file === ctx.self)
        if (!f) return
        // A placement that doesn't work out (an unknown parameter) just leaves the context empty.
        try {
          const scope = resolveParams(ctx.tree.params)
          where = { rotate: (f.rotate ?? []).map((r) => ({ axis: r.axis, angle: num(r.angle, scope) })), at: (f.at ?? [0, 0, 0]).map((v) => num(v, scope)) as V3 }
        } catch {
          return
        }
        selfId = f.id
      }
      this.contextSelfName = self?.name ?? (selfId ? componentName(comp(selfId) as Extract<Feature, { op: "component" }>) : null)
      const { R, t } = rigidOf(where)
      const inverse = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]
      const local = { R: inverse, t: applyR(inverse, mul(t, -1)) }
      for (const p of parts) {
        if (p.hidden || (p.component === selfId && (!self || p.name.split("/")[0] === self.name.split("/")[0]))) continue
        const shape = unplace(p.body.clone(), where)
        placeDisplay(p.body, shape, local)
        this.context.push({ id: p.name, name: p.name, shape, ...displayFor(shape), owned: true, standard: p.standard, bites: p.bites })
      }
    } finally {
      if (!placed) sub.dispose()
    }
  }

  /**
   * The host (the desktop app) hands over the files `import` features read: the bytes, or why it
   * couldn't read them. Call before `rebuild`; a changed file rebuilds from its import on.
   */
  setAssets(list: { name: string; bytes: Uint8Array | null; error?: string }[]) {
    this.assetsGiven = true
    const next = new Map<string, Asset>()
    for (const a of list) {
      if (!a.bytes) {
        next.set(a.name, { hash: `missing:${a.error ?? ""}`, shape: null, error: a.error ?? ta("读不到这个文件", "Can't read this file") })
        continue
      }
      const hash = contentHash(a.bytes)
      let shape = this.parsed.get(hash) ?? null
      let error: string | undefined
      if (!shape) {
        try {
          shape = readStep(a.bytes)
          this.parsed.set(hash, shape)
        } catch (e) {
          error = (e as Error).message
        }
      }
      next.set(a.name, { hash, shape, error })
    }
    // Keep a few parsed files beyond the ones in use (another open part may need them back).
    const used = new Set([...next.values()].map((a) => a.hash))
    for (const [hash, shape] of [...this.parsed]) {
      if (used.has(hash) || this.parsed.size <= used.size + 4) continue
      shape.delete()
      this.parsed.delete(hash)
    }
    this.assets = next
  }

  rebuild(tree: Tree, hooks: BuildHooks = {}): BuildReport {
    const t0 = performance.now()
    this.overlapJobs = []
    if (this.builtContextKey !== this.contextKey) this.disposeFrom(0)
    this.builtContextKey = this.contextKey
    // Purely geometric selectors never read feature provenance. Intermediate
    // tessellations then exist only for the part editor's colours, not geometry.
    const trackOrigins = !this.componentOnly || usesOrigins(tree.features)
    if (trackOrigins !== this.trackOrigins) this.disposeFrom(0)
    this.trackOrigins = trackOrigins
    this.tree = tree
    let paramError: string | undefined
    try {
      this.scope = resolveParams(tree.params)
    } catch (e) {
      paramError = (e as Error).message
      this.scope = {}
    }
    // A bad parameter table skips the entire tree. Never keep that skipped prefix
    // on recovery, or restore valid records while the table is invalid.
    if (paramError || this.invalidParams) this.disposeFrom(0)
    this.invalidParams = paramError !== undefined

    const off = suppressedOf(tree)
    const keys = this.keysOf(tree)
    let failed = paramError !== undefined
    let restored = 0
    for (let i = 0; i < tree.features.length; i++) {
      const f = tree.features[i]
      // Between features, never inside one: the steps built so far stay valid for the next rebuild.
      if (hooks.stop?.()) throw new BuildStopped()
      hooks.progress?.({ stage: "build", completed: i, total: tree.features.length, label: displayName(tree, f) })
      const key = keys[i]
      const cached = this.steps[i]
      if (cached && cached.key === key) {
        if (cached.result.state === "error" || cached.result.state === "skipped") failed = true
        continue
      }
      this.disposeFrom(i)
      const prev = this.lastBuilt(i)
      const kept = failed ? null : this.restore(f, key, prev)
      // A suppressed feature passes the body through untouched; what depends on it fails on its own.
      const step =
        kept ??
        (off.has(f.id)
          ? this.base(f, key, prev, tree, { state: "suppressed", summary: off.get(f.id) ? suppressedBy(displayName(tree, tree.features.find((x) => x.id === off.get(f.id))!)) : ta("已压缩", "Suppressed") })
          : failed
            ? this.skip(f, key, prev, tree)
            : this.run(f, key, prev, tree))
      if (kept) restored++
      else DIRTY.add(step)
      if (step.result.state === "error" || step.result.state === "skipped") failed = true
      step.pendingOverlaps = this.overlapJobs.filter((job) => job.id === f.id)
      this.steps.push(step)
      // A slow step is kept as soon as it is built (with what came before it): when this rebuild is stopped,
      // its thread ended or the app quits, opening the part again starts from here. The last feature is
      // kept when the host is idle, with the display mesh.
      if (!kept && this.store && step.result.ms > KEEP_AT_ONCE_MS && i < tree.features.length - 1) this.persist(Infinity, false)
    }
    this.disposeFrom(tree.features.length)
    // Before the checks, which can't stop half way: every step is built and kept for the next rebuild.
    if (hooks.stop?.()) throw new BuildStopped()

    // The geometry is now stable: show it while exact interference/check results
    // are deferred to an independent worker or calculated below for explicit checks.
    if (hooks.preview && tree.features.some((f) => f.op === "component")) {
      hooks.progress?.({ stage: "mesh", completed: 0, total: 1 })
      hooks.preview(this.display())
    }
    this.overlapJobs = this.steps.flatMap((s) => s.pendingOverlaps ?? [])
    const known = new Map(hooks.interferences?.map((r) => [JSON.stringify([r.feature, r.a, r.b]), r.volume]))
    // Parts taken apart into solids once for all the pairs (a vendor's board is in most of them).
    const pieces = new Pieces()
    // Per step, the pairs an open shell leaves unsaid: one warning for them all.
    const unsaid = new Map<string, Unsaid[]>()
    try {
      for (let i = 0; i < this.overlapJobs.length && !hooks.deferChecks; i++) {
        const { id, a, b } = this.overlapJobs[i]
        hooks.progress?.({ stage: "checks", completed: i, total: this.overlapJobs.length, label: `${a.name} · ${b.name}` })
        const step = this.steps.find((s) => s.feature.id === id)
        const result = step?.result
        if (!result || result.state !== "ok") continue
        try {
          const overlap = known.get(JSON.stringify([id, a.name, b.name])) ?? overlapVolume(a.body, b.body, pieces)
          const open = overlap > 1e-6 ? [] : openShapes(a.body, b.body, pieces)
          if (open.length) {
            unsaid.set(id, [...(unsaid.get(id) ?? []), { a, b, open }])
            continue
          }
          const measured = step!.interferences ??= []
          measured.push({ feature: id, a: a.name, b: b.name, volume: overlap })
          if (overlap > 1e-6) (result.warnings ??= []).push(ta(`「${a.name}」和「${b.name}」重叠 ${fmt(overlap)} mm³`, `“${a.name}” and “${b.name}” overlap by ${fmt(overlap)} mm³`))
        } catch (e) {
          (result.warnings ??= []).push(
            e instanceof TooComplex
              ? ta(
                  `「${a.name}」和「${b.name}」太复杂，没有查干涉：${e.message}。可以换成精简的模型（例如外购件只留包络盒）再查`,
                  `“${a.name}” and “${b.name}” are too complex; interference not checked: ${e.message}. You can swap in simplified models (e.g. only a bounding box for a purchased part) and check again`,
                )
              : ta(`「${a.name}」和「${b.name}」的干涉检查失败：${describeError(e)}`, `Interference check between “${a.name}” and “${b.name}” failed: ${describeError(e)}`),
          )
        }
      }
    } finally {
      pieces.dispose()
    }
    for (const [id, pairs] of unsaid) (this.steps.find((s) => s.feature.id === id)!.result.warnings ??= []).push(unsaidText(pairs))
    if (!hooks.deferChecks) this.steps.forEach((s) => { s.pendingOverlaps = undefined })
    this.overlapJobs = []
    hooks.progress?.({ stage: "checks", completed: 0, total: tree.checks?.length ?? 0, label: ta("装配要求", "Assembly requirements") })

    let last = this.lastBuilt(this.steps.length)
    let body: BodyStats | null = null
    while (!this.componentOnly && last?.body) {
      try {
        body = stats(last.body)
        break
      } catch (e) {
        // A body the kernel can't measure (a profile revolved about an axis outside its plane) is the error of
        // the step that made it, not the whole rebuild's; what was built on it is skipped. Measured here, on
        // the last body only: measuring every step's took over a second a step on a lofted part.
        const shape = last.body
        const at = this.steps.findIndex((s) => s.ownsBody && (KEPT.get(s)?.body ? KEPT.get(s)!.body!.shape : s.body) === shape)
        const maker = at >= 0 ? at : this.steps.indexOf(last)
        const ex = explain(describeError(e), kernelOf(this.steps[maker].feature.op).failed)
        Object.assign(this.steps[maker].result, { state: "error", message: ex.message, hint: ex.hint })
        for (const s of this.steps.slice(maker + 1)) if (s.result.state === "ok") Object.assign(s.result, { state: "skipped", message: SKIPPED() })
        last = this.lastBuilt(maker)
      }
    }
    const features = this.steps.map((s) => s.result)
    let lastOk = -1
    features.forEach((r, i) => {
      if (r.state === "ok") lastOk = i
    })
    return {
      checksPending: hooks.deferChecks || undefined,
      params: this.scope,
      paramError,
      features,
      interferences: this.steps.flatMap((s) => s.interferences ?? []),
      lastOk,
      body,
      checks: !hooks.deferChecks && !this.componentOnly && tree.checks?.length && last?.body ? this.checksOf(last, tree) : undefined,
      refs: last?.refs?.length || this.context.length ? [...(last?.refs ?? []), ...this.context].map((r) => ({ id: r.id, name: r.name, size: sizeOf(r.shape) })) : undefined,
      parts: !this.componentOnly && last?.parts && last.parts.length > 1 ? last.parts.map((p) => ({ name: p.name, volume: stats(p.body).volume, size: stats(p.body).size })) : undefined,
      ...(restored ? { kept: restored } : {}),
      ms: performance.now() - t0,
    }
  }

  /**
   * Each step's cache key: everything its result depends on (parameters, the features up to it, the files
   * they read), never colours or finishes.
   */
  private keysOf(tree: Tree): string[] {
    const off = suppressedOf(tree)
    let key = "feature-inputs-v1"
    return tree.features.map((f) => {
      key +=
        "\n" +
        this.featureKeyOf(f) +
        "\n" + JSON.stringify(inputsOf(f, this.scope)) +
        (off.has(f.id) ? "\noff" : "") +
        (f.op === "import" ? `\n${this.assets.get(f.file)?.hash ?? "-"}` : "") +
        (f.op === "component" ? `\n${(f.file && this.components.get(f.file)?.key) ?? "-"}` : "")
      return key
    })
  }

  /**
   * A step's own part of its key. A component whose file was found is keyed by what the file holds (the
   * component's key, added by the caller) and the file's name, not the folder it is in: moving a part file
   * to another folder rewrites the reference but builds the same thing, so the steps after it stay.
   */
  private featureKeyOf(f: Feature) {
    if (f.op === "component" && f.file) {
      const got = this.components.get(f.file)
      if (got && !got.source.error) return featureKey({ ...f, file: f.file.split(/[\\/]/).pop() ?? f.file })
    }
    return featureKey(f)
  }

  /**
   * Only colours or finishes changed (here or in a component's file, handed over with setComponents):
   * take the new tree for drawing and exporting without rebuilding anything. False when anything else
   * changed too (the caller rebuilds then).
   */
  restyle(tree: Tree): boolean {
    // Checks measure against the assembly around a part too: a moved neighbour means measuring again.
    if (!this.steps.length || this.steps.length !== tree.features.length || this.contextKey !== this.builtContextKey || JSON.stringify(tree.checks) !== JSON.stringify(this.tree.checks)) return false
    if (JSON.stringify(tree.params) !== JSON.stringify(this.tree.params)) return false
    const keys = this.keysOf(tree)
    if (keys.some((k, i) => this.steps[i].key !== k)) return false
    this.tree = tree
    return true
  }

  /**
   * How a part is drawn: in a part file, the file's own look for it; in an assembly, the component's
   * look in this assembly over the look its file gives it (a sub-assembly: followed down its trail),
   * standard parts and STEP files by what they are.
   */
  private lookOf(p: Pick<Part, "name" | "trail" | "faceColors">): Look {
    if (!p.trail?.length) return { ...ownLook(this.tree.appearance, p.name), source: "part" }
    return withFileColor(trailLook(this.tree, this.components, p.trail, 0).look, p.faceColors)
  }

  /** An assembly's part: what this assembly sets for it, and how it looks without that (for the sidebar). */
  private layersOf(p: Pick<Part, "trail" | "faceColors">): { here?: Appearance; under: Look } | null {
    if (!p.trail?.length) return null
    const { here, under } = trailLook(this.tree, this.components, p.trail, 0)
    return { ...(isSet(here) ? { here } : {}), under: withFileColor(under, p.faceColors) }
  }

  /** Each part of the last body that built and how it looks (one entry for an unsplit body); `trail`: in an assembly, which components it came through. */
  looks(): { name: string; look: Look; here?: Appearance; trail?: Trail }[] {
    const last = this.lastBuilt(this.steps.length)
    return last?.body ? this.looksOf(last).map(({ name, look, here, trail }) => ({ name, look, ...(here ? { here } : {}), ...(trail ? { trail } : {}) })) : []
  }

  /** The look of each part of a step's body (one entry for an unsplit body), for exports; `here`: what this assembly sets for it. */
  private looksOf(step: Step): { name: string; body: Shape3D; look: Look; here?: Appearance; trail?: Trail }[] {
    const one = (p: Part) => ({ look: this.lookOf(p), ...(this.layersOf(p)?.here ? { here: this.layersOf(p)!.here } : {}), ...(p.trail?.length ? { trail: p.trail } : {}) })
    if (step.parts && step.parts.length > 1) return step.parts.map((p) => ({ name: p.name, body: p.body, ...one(p) }))
    const only = step.parts?.length === 1 ? step.parts[0] : null
    return [{ name: only?.name ?? step.mainName ?? "零件", body: step.body!, ...(only ? one(only) : { look: { ...ownLook(this.tree.appearance, step.mainName), source: "part" as const } }) }]
  }

  /** What checks can name: reference bodies (and the assembly context) by id and name, parts by name. */
  private checkBodies(step: Step): CheckBodies {
    const refs = new Map<string, AnyShape>()
    for (const r of [...(step.refs ?? []), ...this.context]) {
      refs.set(r.id, r.shape)
      refs.set(r.name, r.shape)
    }
    const contextParts = this.context.map((r) => ({ name: r.name, body: r.shape as Shape3D, standard: r.standard, bites: r.bites }))
    return {
      refs,
      parts: step.parts ?? [],
      ...(contextParts.length ? { contextParts, selfName: this.contextSelfName ?? step.mainName } : {}),
      ...(step.body ? { bounds: boundsOf(step.body) } : {}),
    }
  }

  /** Mesh + per-face status of one step (default: the last that built). */
  display(index?: number): DisplayData {
    return displayOf(
      {
        steps: this.steps,
        context: this.context,
        appearance: this.tree.appearance,
        lastBuilt: (i) => this.lastBuilt(i),
        meshed: (s) => this.meshed(s),
        lookOf: (p) => this.lookOf(p),
        layersOf: (p) => this.layersOf(p),
      },
      index,
    )
  }

  /** Text the model (or a curious learner) can read: faces, edges, seams, or the body. */
  inspect(what: "body" | "faces" | "edges" | "seams", index?: number, selector?: unknown): string {
    return inspectText(this.lastBuilt(index === undefined ? this.steps.length : index + 1), what, selector, this.scope, this.context, this.contextSelfName)
  }

  /**
   * What the learner clicked on the latest body (by mesh hash): a description,
   * a selector verified to pick exactly it, and sketch coordinates on a face.
   */
  pick(target: { kind: "face" | "edge"; hash: number; point: V3 }): PickInfo | null {
    return pickInfo(this.lastBuilt(this.steps.length), target, this.tree, this.scope)
  }

  /**
   * A selector for exactly these clicked faces / edges of the body that step
   * `before` starts from (what a fillet is applied to), with what it says and
   * picks; null when there's no plain description for this set.
   */
  selectorFor(kind: "face" | "edge", hashes: number[], before: number): { selector: Record<string, unknown>; count: number } | null {
    return selectorFor(this.lastBuilt(before), kind, hashes, this.scope)
  }

  /** The edges around a face of the body step `before` starts from (clicking a face in an edge box picks its rim). */
  faceEdges(faceHash: number, before: number): number[] {
    return faceEdges(this.lastBuilt(before), faceHash)
  }

  /** Mesh hashes a selector picks on the latest body now (or on the body step `before` starts from); null when it no longer resolves. */
  locate(kind: "face" | "edge", selector: unknown, before?: number): number[] | null {
    return locate(this.lastBuilt(before ?? this.steps.length), kind, selector, this.scope, this.context)
  }

  /**
   * An engineering drawing of the latest body (kernel/drawing.ts), or of one of an assembly's
   * components (`req.page`, from the first page's `pages`), only the views asked for (`req.views`;
   * the sheet asks one at a time to show its progress). Text has thousands of edges and is a note on
   * a drawing anyway: the views are made from the body before the first lettering feature.
   *
   * An assembly's own drawing is its overall views with its overall size (where its parts sit is no
   * size of any part); each part file it places gets a page of its own, made when asked for.
   */
  drawing(withIso: boolean, req: DrawingRequest = {}): DrawingData | null {
    const names = req.views ?? (withIso ? [...PRINCIPAL, "iso" as const] : PRINCIPAL)
    if (req.page) return pageDrawing(this.pages, this.components, req.page.split(PAGE_SEP), names, () => new Kernel(true))
    const made = this.drawingJob()
    if (!made) return null
    const data = made.job.data(names)
    return made.pages ? { ...data, pages: made.pages } : data
  }

  /** The open model's drawing, made once per build (its views are kept as they're made). */
  private drawn: { step: Step; text: boolean; job: DrawingJob; pages?: DrawingPage[] } | null = null
  drawingJob(): { job: DrawingJob; pages?: DrawingPage[] } | null {
    const cut = this.tree.features.findIndex((f) => this.lettering(f))
    const until = cut >= 0 ? cut : this.steps.length
    const step = this.lastBuilt(until)
    if (!step?.body) return null
    // The same body, and still (or still not) lettered after it: the 「文字见模型」 note follows the tree.
    if (this.drawn?.step === step && this.drawn.text === cut >= 0) return this.drawn
    const assembly = this.tree.features.some((f) => f.op === "component")
    const before = new Set(this.tree.features.slice(0, until).map((f) => f.id))
    const dims = assembly ? [] : this.dimensions().filter((d) => before.has(d.feature))
    // A big model (an assembly of many parts): the views come from its mesh, in seconds rather than minutes.
    this.meshed(step)
    const big = step.mesh && step.mesh.triangles.length / 3 > MESH_DRAWING_TRIANGLES
    const job = new DrawingJob({
      body: step.body,
      bounds: boundsOf(step.body),
      dims,
      note: cut >= 0 ? ta("文字见模型", "For the text, see the model") : undefined,
      mesh: big ? { mesh: step.mesh!, edges: step.edges } : undefined,
      overview: assembly,
    })
    this.drawn = { step, text: cut >= 0, job, ...(assembly ? { pages: drawingPages(this.tree, this.components, step.parts ?? []) } : {}) }
    return this.drawn
  }

  /** A step's body meshed, once: assemblies place their parts' meshes rather than meshing the whole again. */
  private meshed(step: Step) {
    if (step.body && !step.mesh) {
      // Kept with the step: put this session's face and edge hashes on it.
      if (restoreMesh(step)) return
      Object.assign(step, step.feature.op === "component" && step.parts ? assemblyDisplay(step.parts.map((p) => p.body)) : meshBody(step.body))
    }
  }

  /** Dimensions of every feature that built (kernel/dims.ts). */
  dimensions(): Dim[] {
    const geoms = new Map<string, StepGeom>()
    for (const s of this.steps) if (s.result.state === "ok" && s.geom) geoms.set(s.feature.id, s.geom)
    const last = this.lastBuilt(this.steps.length)
    const bb = last?.body ? boundsOf(last.body) : null
    const diag = bb ? Math.hypot(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]) : 50
    return dimensionsOf(this.tree, this.scope, geoms, Math.max(3, 0.06 * diag), (op) => kernelOf(op).dims)
  }

  /** How big the named parts are (none: the whole model): in their own files' frames, in the model's, and together. */
  sizes(names: string[]): SizesResult | null {
    return sizesOn(this.lastBuilt(this.steps.length), names)
  }

  /** Sizes of one or two clicked faces / edges of the latest body, and how they relate. */
  measure(targets: MeasureSpec[]): MeasureResult | null {
    return measureOn(this.lastBuilt(this.steps.length), targets, this.tree, this.context)
  }

  /**
   * STEP or STL of the body; after a split, one STEP with a named solid per part, or a zip of one STL per
   * part. STEP and 3MF carry the colours set on the parts (STL has none).
   */
  async exportBody(format: "step" | "stl" | "3mf", index?: number): Promise<Blob | null> {
    const step = this.lastBuilt(index === undefined ? this.steps.length : index + 1)
    if (!step?.body) return null
    return exportStep(format, step, this.looksOf(step))
  }

  dispose() {
    this.disposeFrom(0)
    this.checked = null
    this.drawn = null
    this.dropPages()
    for (const shape of this.parsed.values()) shape.delete()
    this.parsed.clear()
    this.context.forEach((r) => r.shape.delete())
    this.context = []
  }

  // ---------------------------------------------------------------- internals

  /** Last step before `i` that produced a body (ok state). */
  lastBuilt(i: number): Step | null {
    for (let k = Math.min(i, this.steps.length) - 1; k >= 0; k--) if (this.steps[k].result.state === "ok") return this.steps[k]
    return null
  }

  private disposeFrom(i: number) {
    // The drawing made from a step that goes holds its body and mesh: let go of it too.
    if (this.drawn && this.steps.indexOf(this.drawn.step) >= i) this.drawn = null
    for (const s of this.steps.slice(i)) {
      // A step brought back from the store frees only what it loaded (reading it just to free it would be silly).
      const kept = KEPT.get(s)
      if (s.ownsBody) (kept?.body ? kept.body.shape : s.body)?.delete()
      s.parts?.forEach((p) => p.owned && p.body.delete())
      s.refs?.forEach((r) => r.owned && r.shape.delete())
      ;(kept?.tools ? kept.tools.loaded : s.tools)?.forEach((t) => t.tool.delete())
    }
    this.steps.length = Math.min(this.steps.length, i)
  }

  // ------------------------------------------------------------- the store (store.ts)

  /** The store's key for a step key: also what else a step's result depends on (the words it is written in, the assembly around it). */
  private storeKey(key: string) {
    return `turnery-step ${STORE_VERSION}\n${agentLang()}\n${this.trackOrigins ? 1 : 0}\n${this.contextKey}\n${key}`
  }

  /** A step an earlier session built with exactly this key, brought back from the store; null: built. */
  private restore(f: Feature, key: string, prev: Step | null): Step | null {
    if (!this.store) return null
    return restoreStep(this.store, this.storeKey(key), f, key, prev)
  }

  /**
   * Put the steps this kernel built (and hasn't kept yet) in its store, within about `budgetMs`: the host
   * calls it when idle, so a cold open isn't held up writing. Returns how many are left for the next call.
   */
  persist(budgetMs = Infinity, withMesh = true): number {
    if (!this.store) return 0
    const t0 = performance.now()
    // The last body keeps its display mesh too (opening the part shows it). Not read just to compare.
    const last = this.lastBuilt(this.steps.length)
    const lazy = last ? KEPT.get(last)?.body : undefined
    const lastBody = lazy ? lazy.shape : (last?.body ?? null)
    let left = 0
    for (const s of this.steps) {
      if (!DIRTY.has(s)) continue
      if (performance.now() - t0 > budgetMs) {
        left++
        continue
      }
      DIRTY.delete(s)
      try {
        const rec = recordOf(s, withMesh && s.ownsBody && s.body === lastBody, (x) => this.meshed(x))
        if (rec) this.store.put(this.storeKey(s.key), rec)
      } catch {
        /* a step that can't be kept is built again next time */
      }
    }
    return left
  }

  /**
   * The requirements measured on the last body. A body brought back from the store brings its results back
   * too (they take seconds on a big part): kept by the step's key and the requirements as written.
   */
  private checksOf(last: Step, tree: Tree): CheckResult[] {
    // The same body and requirements as the last rebuild (a tool that rebuilds to read the report): the same results.
    const same = JSON.stringify([tree.checks, this.contextKey, this.scope])
    const copy = (rs: CheckResult[]) => rs.map((r) => ({ ...r, faces: [...r.faces], edges: [...r.edges] }))
    if (this.checked?.step === last && this.checked.same === same) return copy(this.checked.results)
    const results = this.measureChecks(last, tree)
    this.checked = { step: last, same, results: copy(results) }
    return results
  }

  private measureChecks(last: Step, tree: Tree): CheckResult[] {
    const run = () => runChecks(last.body!, last.origins, tree.checks!, this.scope, this.checkBodies(last))
    if (!this.store || last.parts || last.refs?.length || this.context.length) return run()
    const key = this.storeKey(`checks\n${JSON.stringify([tree.checks, this.scope])}\n${last.key}`)
    const body = last.body!
    const kept = keptChecks(this.store, key, body)
    if (kept) return kept
    const results = run()
    keepChecks(this.store, key, body, results)
    return results
  }

  // ------------------------------------------------------------- building a step

  private base(f: Feature, key: string, prev: Step | null, tree: Tree, result: Partial<FeatureResult>): Step {
    return {
      key,
      feature: f,
      result: { id: f.id, op: f.op, name: displayName(tree, f), state: "ok", ms: 0, ...result },
      body: prev?.body ?? null,
      ownsBody: false,
      origins: prev?.origins ?? [],
      status: (prev?.origins ?? []).map(() => "kept"),
      sigs: prev?.sigs ?? [],
      mesh: prev?.mesh ?? null,
      edges: prev?.edges ?? null,
      parts: prev?.parts?.map((p) => ({ ...p, owned: false })),
      partOrigins: prev?.partOrigins,
      mainName: prev?.mainName,
      refs: prev?.refs?.map((r) => ({ ...r, owned: false })),
    }
  }

  private skip(f: Feature, key: string, prev: Step | null, tree: Tree): Step {
    return this.base(f, key, prev, tree, { state: "skipped", message: SKIPPED() })
  }

  private run(f: Feature, key: string, prev: Step | null, tree: Tree): Step {
    const t0 = performance.now()
    const step = this.base(f, key, prev, tree, {})
    const warnings: string[] = []
    const op = kernelOf(f.op)
    try {
      const dup = tree.features.findIndex((x) => x.id === f.id)
      if (tree.features[dup] !== f) throw new InputError(ta(`特征 id「${f.id}」重复了`, `Feature id “${f.id}” is used twice`))
      const part = partOf(f, tree)
      const g = part !== f.part ? ({ ...f, part } as Feature) : f
      const isNew = startsPart(g, prev)
      if (!isNew && g.part && op.body && prev?.body && !(prev.parts && prev.parts.length > 1) && g.part !== (prev.mainName ?? "主体"))
        throw new InputError(
          ta(
            `没有叫「${g.part}」的零件：现在只有一个实体${prev.mainName ? `「${prev.mainName}」` : ""}。要新建零件，就在加料（拉伸、旋转、扫掠、放样）时写这个名字`,
            `No part named “${g.part}”: there is only one solid${prev.mainName ? ` “${prev.mainName}”` : ""}. To make a new part, write this name on a feature that adds material (extrude, revolve, sweep, loft)`,
          ),
        )
      const assembly = tree.features.some((x) => x.op === "component")
      if (assembly && f.op !== "component")
        throw new InputError(ta("装配里只能放零件（component）。要改零件的形状，用 open_part 打开它的文件", "An assembly can hold only parts (component). To change a part's shape, open its file with open_part"))
      const out = op.whole
        ? op.build(f, this.opContext(prev, warnings))
        : isNew
          ? newPart(g, prev!, warnings, (x, p, w) => this.apply(x, p, w))
          : prev?.parts && prev.parts.length > 1 && (op.body || (f.op === "import" && (f.mode ?? "reference") !== "reference"))
            ? onParts(g, prev, prev.parts, warnings, (x, p, w) => this.apply(x, p, w))
            : this.apply(f, prev, warnings)
      // The first addition may name the body: it is that part until a second one comes.
      if (!prev?.body && g.part && addsMaterial(g)) step.mainName = g.part
      if (out.parts) step.parts = out.parts
      if (out.ref) step.refs = [...(step.refs ?? []), { id: f.id, name: displayName(tree, f), shape: out.ref, ...meshBody(out.ref as Shape3D), owned: true }]
      Object.assign(step.result, { summary: out.summary, selected: out.selected })
      if (out.sketch) step.sketch = out.sketch
      if (out.tools) step.tools = out.tools
      if (out.threads) step.threads = out.threads
      if (out.geom) step.geom = out.geom
      if (out.body) {
        // Nothing left (a cut through the whole solid): this step's error, not the whole rebuild's.
        // The body's size and volume are measured once, on the last body (rebuild), not after every step:
        // on a lofted body the exact box and volume took over a second per step.
        if (!faceIds(out.body).length)
          throw new InputError(
            ta("这一步之后什么都不剩了：切除把整个实体都去掉了。改小切除的范围，或者换一个草图", "Nothing is left after this step: the cut removed the whole solid. Make the cut smaller, or use another sketch"),
          )
        this.commitBody(step, prev, out.body, f.id)
        // A component's faces are its part file's: its slivers are reported there, not in the assembly.
        const sliver = this.componentOnly || f.op === "sketch" || f.op === "import" || f.op === "component" ? null : slivers(step, this.lettering(step.feature))
        if (sliver) warnings.push(sliver)
        const narrow = !this.componentOnly && op.body && !this.lettering(f) ? narrows(step) : null
        if (narrow) warnings.push(narrow)
      }
      // Each part's faces are a run of the compound's, in part order.
      if (out.body && step.parts) {
        let at = 0
        step.partOrigins = step.parts.map((p) => {
          const n = faceIds(p.body).length
          const o = step.origins.slice(at, at + n)
          at += n
          return o
        })
      }
    } catch (e) {
      const ex = explain(describeError(e), op.failed)
      Object.assign(step.result, { state: "error", message: ex.message, hint: ex.hint })
    }
    if (warnings.length) step.result.warnings = warnings
    step.result.ms = performance.now() - t0
    return step
  }

  /** Mesh the new body, classify its faces against the previous one, carry provenance forward. */
  private commitBody(step: Step, prev: Step | null, body: Shape3D, id: string) {
    const identity = step.feature.op === "component" || !this.trackOrigins
    if (identity) {
      const ids = step.parts ? [...new Set(step.parts.flatMap((p) => faceIds(p.body)))] : faceIds(body)
      FACE_IDS.set(body, ids)
      const byHash = new Map(prev?.body ? faceIds(prev.body).map((h, i) => [h, i]) : [])
      step.body = body
      step.ownsBody = true
      step.mesh = null
      step.edges = null
      step.sigs = []
      step.status = ids.map((h) => byHash.has(h) ? "kept" : "new")
      step.origins = ids.map((h) => { const i = byHash.get(h); return i === undefined || !prev ? id : prev.origins[i] })
      step.result.faces = { new: step.status.filter((s) => s === "new").length, modified: 0 }
      return
    }
    const faces = facesOf(body)
    const prevFaces = prev?.body ? facesOf(prev.body) : null
    // A face the step left alone is the very same face in the new body (booleans and fillets keep
    // untouched faces): its signature is the old one, and it is kept. Only the faces the step made or
    // changed are integrated and projected, not every face of a big body after every step.
    const same = prevFaces && prev && prev.sigs.length === prevFaces.length ? sameFaces(faces, prevFaces) : null
    const known = same ? (i: number) => (same[i] >= 0 ? prev!.sigs[same[i]] : null) : undefined
    // Only those faces are meshed, for their signatures; the body's display mesh is made when the step is
    // shown (meshing the whole of a big body after every step took a third of a rebuild).
    const fresh = known ? faces.filter((_, i) => !known(i)) : faces
    const part = fresh.length === faces.length ? null : compoundOf(fresh)
    const mesh = !fresh.length ? NO_MESH : meshFaces(part ?? body)
    part?.delete()
    const sigs = faceSignatures(faces, mesh, known)
    const cls = classifyFaces(prevFaces, prev?.sigs ?? null, sigs, 1e-4, same)
    prevFaces?.forEach((pf) => pf.delete())
    faces.forEach((x) => x.delete())
    step.body = body
    step.ownsBody = true
    step.mesh = null
    step.edges = null
    step.sigs = sigs
    step.status = cls.map((c) => c.status)
    step.origins = cls.map((c) => (c.match >= 0 && prev ? prev.origins[c.match] : id))
    step.result.faces = {
      new: step.status.filter((s) => s === "new").length,
      modified: step.status.filter((s) => s === "modified").length,
    }
  }

  /** Does this feature make its shape from a sketch with text in it? */
  private lettering(f: Feature): boolean {
    const sk = "sketch" in f && typeof f.sketch === "string" ? this.tree.features.find((x) => x.id === f.sketch) : undefined
    return sk?.op === "sketch" && sk.shapes.some((x) => x.type === "text")
  }

  private plane(ref: PlaneRef, prev: Step | null): ResolvedPlane {
    return resolvePlane(ref, prev, this.scope, this.context)
  }

  private sketchOf(id: string): SketchData {
    const s = this.steps.find((x) => x.feature.id === id)
    if (!s) throw new InputError(ta(`找不到草图「${id}」（必须在这个特征之前）`, `Can't find sketch “${id}” (it must come before this feature)`))
    if (s.result.state === "suppressed") throw new InputError(ta(`草图「${id}」被压缩了`, `Sketch “${id}” is suppressed`))
    if (s.feature.op !== "sketch" || !s.sketch) throw new InputError(ta(`「${id}」不是草图`, `“${id}” isn't a sketch`))
    return s.sketch
  }

  private toolsOf(id: string): Tool[] {
    const s = this.steps.find((x) => x.feature.id === id)
    if (!s) throw new InputError(ta(`找不到特征「${id}」（必须在这个特征之前）`, `Can't find feature “${id}” (it must come before this feature)`))
    if (s.result.state === "suppressed") throw new InputError(ta(`「${id}」被压缩了，不能阵列或镜像`, `“${id}” is suppressed: it can't be patterned or mirrored`))
    if (!s.tools?.length) throw new InputError(ta(`「${id}」不是加料、切除或孔特征，不能阵列或镜像`, `“${id}” isn't a feature that adds material, cuts or makes holes: it can't be patterned or mirrored`))
    return s.tools
  }

  /** One feature on one body. A new body has every face bounded, so it meshes (see `bounded`). */
  private apply(f: Feature, prev: Step | null, warnings: string[]): ApplyOut {
    const op: OpKernel = kernelOf(f.op)
    const out = op.build(f, this.opContext(prev, warnings))
    if (out.body && out.body !== prev?.body) out.body = bounded(out.body)
    return out
  }

  /** What a feature's build reads from the kernel (kernel/types.ts OpContext), on the step before it. */
  private opContext(prev: Step | null, warnings: string[]): OpContext {
    const scope = this.scope
    const n = (v: number | string) => num(v, scope)
    return {
      prev,
      body: prev?.body ?? null,
      warnings,
      scope,
      n,
      int: (v, min, what) => count(n(v), min, what),
      quiet: this.componentOnly,
      plane: (ref) => this.plane(ref, prev),
      sketch: (id) => this.sketchOf(id),
      tools: (id) => this.toolsOf(id),
      assets: this.assets,
      assetsGiven: this.assetsGiven,
      components: this.components,
      componentsGiven: this.componentsGiven,
      overlaps: this.overlapJobs,
      newKernel: () => new Kernel(true),
    }
  }
}

/** A new part and one before it whose overlap can't be told, and the shapes with open faces that are why. */
type Unsaid = { a: Part; b: Part; open: AnyShape[] }

function unsaidText(pairs: Unsaid[]): string {
  const names = (parts: Part[]) => [...new Set(parts.map((p) => p.name))]
  const [as, bs] = [names(pairs.map((p) => p.a)), names(pairs.map((p) => p.b))]
  const open = names(pairs.flatMap((p) => [p.a, p.b].filter((x) => p.open.includes(x.body))))
  // Not the same long list twice.
  const why = bs.length > 1 && open.join("\n") === bs.join("\n") ? ta("后面这些都没有封闭的实体", "the latter have no closed solid") : unclosed(open)
  return ta(`没有查${quoted(as)}和${quoted(bs)}有没有重叠：${why}`, `Overlap between ${quoted(as)} and ${quoted(bs)} not checked: ${why}`)
}

/** Portable OCCT geometry for a component worker/cache; no session-specific face hashes. */
export function compileComponent(source: ComponentSource): CompiledComponent {
  const built = buildComponent(source, () => new Kernel(true))
  return { parts: built.parts.map((p) => ({ name: p.name, brep: p.shape.serialize(), display: packDisplay(p.shape), bounds: boundsOf(p.shape), own: p.own, volume: volumeOf(p.shape), mass: massOf(p.shape), trail: p.trail, faceColors: p.faceColors, ...hardwareOf(p) })), failed: built.failed, ...(built.dims ? { dims: built.dims } : {}) }
}

/** Conservative: any `of` reference keeps full provenance for component preparation. */
function usesOrigins(value: unknown): boolean {
  if (!value || typeof value !== "object") return false
  return Object.entries(value).some(([key, child]) => key === "of" || usesOrigins(child))
}

/** A feature as far as building it goes: a component's colour or part info in the assembly never rebuilds it. */
function featureKey(f: Feature) {
  if (f.op !== "component" || !(f.appearance || f.info)) return JSON.stringify(f)
  const { appearance: _a, info: _i, ...rest } = f
  void _a
  void _i
  return JSON.stringify(rest)
}

/** Which face of `before` each face is (the same B-rep face, not just one like it), else -1. */
function sameFaces(faces: Face[], before: Face[]): number[] {
  const byHash = new Map<number, number[]>()
  before.forEach((f, i) => byHash.set(f.hashCode, [...(byHash.get(f.hashCode) ?? []), i]))
  return faces.map((f) => byHash.get(f.hashCode)?.find((i) => f.isSame(before[i])) ?? -1)
}

const NO_MESH: Mesh = { vertices: new Float32Array(0), normals: new Float32Array(0), triangles: new Uint32Array(0), faceGroups: [] }
