import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { datumPlane, face, label, line, linearDim, tag } from "@/three/build"
import { extrude, lathe } from "@/three/geom"
import type { MaterialKit, SurfaceRole } from "@/three/materials"
import { ease } from "@/three/tween"
import type { Viewer } from "@/three/viewer"
import { byLocale } from "@/lib/i18n"
import { chainLoops } from "./pattern-mirror.chain"
import { LessonScene } from "./scene"

/**
 * 1.2.5 「阵列与镜像」: one seed hole on a plate → linear pattern (count ×
 * spacing vs count × total length, and what each does when the plate
 * shrinks) → edit the seed → circular pattern on a flange → mirror half a
 * bracket about the right plane.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so the lesson can jump back as well as on; the `…To` methods act a step out with tweens
 * that stop writing once another step has been entered (`gen`). Pushed too far, each pattern fails where
 * you can see it: holes off the plate, holes that run into a slot (or cut the flange in two), and a
 * mirror plane off the half's cut face (a gap, or halves that overlap).
 */
export type PatternMirrorState = {
  step: number
  /** Step 0's demo has lit the seed; `seedPicked` is the learner's own click. */
  seedLit: boolean
  seedPicked: boolean
  count: number
  spacing: number
  mode: "spacing" | "length"
  /** 0 → 1 while the holes move to their total-length places (the demo's switch); 1 otherwise. */
  morph: number
  plateLen: number
  diameter: number
  diamChanged: boolean
  /** The pattern instance left out (its index), or null. */
  skip: number | null
  shrunkSpacing: boolean
  shrunkLength: boolean
  polarCount: number
  polarAngle: number
  bossX: number
  bossY: number
  bossH: number
  /** How far the mirrored half has flipped over: 0 not yet, 1 mirrored. */
  mirror: number
  /** The mirror plane along X: 0 is the Right plane, on the half's cut face. */
  planeX: number
  mirrorEdited: boolean
}

/** Plate width (Y), thickness, and the edge margin before the first hole, mm. */
export const PLATE_W = 50
export const T = 8
export const MARGIN = 15
export const PLATE_LEN = 120

/** What the demo shows: the row, the shrunk plate, the bigger seed, the skipped instance, the ring, the moved boss. */
export const COUNT_SHOWN = 5
export const SPACING_SHOWN = 22
export const SHRUNK = 80
export const DIAM_START = 10
export const DIAM_SHOWN = 14
export const SKIP_SHOWN = 2
export const POLAR_SHOWN = 6
export const PARTIAL_SHOWN = 180
const BOSS_START = { x: 22, h: 16 }
const BOSS_MOVED = { x: 29, h: 24 }

const FLANGE_R = 50
const FLANGE_BORE = 14
export const BOLT_R = 34
export const BOLT_HOLE = 4.5

/** The modeled half of the bracket runs from the cut face (x = 0) to HALF_X. */
export const HALF_X = 45
const BOSS_R = 7
const BOSS_BORE = 3
const SEG = 32

const TAGS = ["count", "plate", "morph", "diameter", "polarCount", "polarAngle", "mirror", "boss"]

export type HoleStatus = "in" | "edge" | "off"

/** Where the linear pattern puts its instances, which fall off the plate, and whether neighbours run into each other. */
export function linearLayout(s: Pick<PatternMirrorState, "count" | "spacing" | "mode" | "plateLen" | "diameter"> & { morph?: number }) {
  const r = s.diameter / 2
  const total = s.plateLen - 2 * MARGIN
  const even = total / Math.max(1, s.count - 1)
  const spacing = s.mode === "spacing" ? s.spacing : s.spacing + (even - s.spacing) * (s.morph ?? 1)
  const xs = Array.from({ length: s.count }, (_, i) => -s.plateLen / 2 + MARGIN + i * spacing)
  const status: HoleStatus[] = xs.map((x) => (x + r <= s.plateLen / 2 - 0.5 ? "in" : x - r >= s.plateLen / 2 ? "off" : "edge"))
  const outCount = status.filter((st) => st !== "in").length
  return { spacing, total, xs, status, outCount, overlap: s.count >= 2 && spacing < s.diameter + 0.5 }
}

/** Angular step of a circular pattern: a full turn divides by n, a partial angle by n − 1. */
export function polarStep(count: number, angle: number) {
  return angle >= 360 ? 360 / count : angle / Math.max(1, count - 1)
}

/** Center-to-center distance of neighbouring bolt holes (the chord of one step on the bolt circle). */
export function polarChord(s: Pick<PatternMirrorState, "polarCount" | "polarAngle">) {
  return 2 * BOLT_R * Math.sin(THREE.MathUtils.degToRad(polarStep(s.polarCount, s.polarAngle)) / 2)
}

/** Neighbouring bolt holes run into each other: `ring` when they go all the way round (the flange is cut in two). */
export function polarOverlap(s: Pick<PatternMirrorState, "polarCount" | "polarAngle">): "arc" | "ring" | null {
  if (s.polarCount < 2 || polarChord(s) >= 2 * BOLT_HOLE + 0.5) return null
  return s.polarAngle >= 360 && s.polarCount >= 3 ? "ring" : "arc"
}

export const fmt = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1))

const initial = (): PatternMirrorState => ({
  step: 0,
  seedLit: false,
  seedPicked: false,
  count: 1,
  spacing: SPACING_SHOWN,
  mode: "spacing",
  morph: 1,
  plateLen: PLATE_LEN,
  diameter: DIAM_START,
  diamChanged: false,
  skip: null,
  shrunkSpacing: false,
  shrunkLength: false,
  polarCount: 1,
  polarAngle: 360,
  bossX: BOSS_START.x,
  bossY: 8,
  bossH: BOSS_START.h,
  mirror: 0,
  planeX: 0,
  mirrorEdited: false,
})

const ISO = new THREE.Vector3(150, -190, 150)
const ORIGIN = new THREE.Vector3(0, 0, 0)
const FAIL = "border-destructive text-destructive font-sans"

export class PatternMirrorScene extends LessonScene<PatternMirrorState> {
  private part = new THREE.Group()
  private mirrorPlane: THREE.Group
  private planeName: CSS2DObject | null
  /** Kept across renders: re-creating it mid-drag would drop the pointer capture. */
  private boss: CSS2DObject
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: PatternMirrorState) => void) {
    super(v, emit, initial())
    v.setGrid(150, 10)
    this.mirrorPlane = datumPlane(v.kit, "YZ", 76, byLocale("右视基准面 YZ · 镜像平面", "Right plane YZ · mirror plane"), [1, 1])
    this.mirrorPlane.position.set(0, 0, 18)
    this.planeName = (this.mirrorPlane.children.find((c) => c.userData.kind === "label") as CSS2DObject | undefined) ?? null
    // On a phone it lands on the scene chip, which names the plane as well.
    this.planeName?.element.classList.add("max-sm:hidden")
    this.boss = this.bossHandle()
    this.root.add(this.part, this.mirrorPlane, this.boss)
    this.listenForSeedPick()
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    this.v.renderer.domElement.style.cursor = ""
    const s = this.state
    const next: PatternMirrorState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      seedPicked: s.seedPicked,
      diamChanged: s.diamChanged,
      shrunkSpacing: s.shrunkSpacing,
      shrunkLength: s.shrunkLength,
      mirrorEdited: s.mirrorEdited,
    }
    // Step 1 grows the row from the seed; steps 2 and 3 start from its five holes on the 120 plate.
    if (step >= 1) next.seedLit = true
    if (step === 2 || step === 3) next.count = COUNT_SHOWN
    this.set(next)
    const v = this.v
    if (step === 0) v.flyTo(ISO.clone(), ORIGIN.clone(), 800)
    else if (step === 1 || step === 2) v.setView("top", { target: ORIGIN.clone(), distance: 380 })
    else if (step === 3) v.flyTo(new THREE.Vector3(110, -170, 220), ORIGIN.clone(), 800)
    else if (step === 4) v.flyTo(new THREE.Vector3(0, -160, 245), ORIGIN.clone(), 800)
    else v.flyTo(new THREE.Vector3(125, -165, 125), new THREE.Vector3(0, 0, 10), 800)
  }

  // ------------------------------------------------------------ played (show)

  /** A tween of this step only: once another step is entered it stops writing. */
  private tween(tg: string, ms: number, fn: (k: number) => void, e = ease.inOut) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag: tg, ease: e })
  }

  /** The seed lights up as it is named. */
  lightSeed() {
    this.set({ seedLit: true })
  }

  /** The row grows (or shrinks) one instance at a time to `n`. */
  countTo(n: number, ms = 1200) {
    const from = this.state.count
    this.tween(
      "count",
      ms,
      (k) => {
        const c = Math.round(from + (n - from) * k)
        if (c !== this.state.count) this.set({ count: c })
      },
      ease.linear,
    )
  }

  /** The plate shortens (or grows) to `len`; the holes do whatever their rule says. */
  plateTo(len: number, ms = 1200) {
    const from = this.state.plateLen
    this.tween("plate", ms, (k) => this.set({ plateLen: Math.round(from + (len - from) * k) }))
  }

  /** Switch to driving by total length: the holes slide to their new, even places. */
  driveByLength(ms = 900) {
    this.set({ mode: "length", morph: 0 })
    this.tween("morph", ms, (k) => this.set({ morph: k }))
  }

  /** The seed's diameter turns to `d`, and every instance with it. */
  diameterTo(d: number, ms = 900) {
    const from = this.state.diameter
    this.tween("diameter", ms, (k) => this.set({ diameter: Math.round(from + (d - from) * k) }))
  }

  /** The ring fills in, one hole at a time, to `n`. */
  polarCountTo(n: number, ms = 1300) {
    const from = this.state.polarCount
    this.tween(
      "polarCount",
      ms,
      (k) => {
        const c = Math.round(from + (n - from) * k)
        if (c !== this.state.polarCount) this.set({ polarCount: c })
      },
      ease.linear,
    )
  }

  /** The total angle closes from where it is to `deg` (under 360 the last hole jumps to the end). */
  polarAngleTo(deg: number, ms = 1100) {
    const from = this.state.polarAngle
    this.tween("polarAngle", ms, (k) => this.set({ polarAngle: Math.round(from + (deg - from) * k) }))
  }

  /** The modeled half flips over the mirror plane. */
  mirrorTo(ms = 1000) {
    const from = this.state.mirror
    this.tween("mirror", ms, (k) => this.set({ mirror: from + (1 - from) * k }))
  }

  /** The boss on the modeled half moves and grows; its mirror image follows. */
  bossTo(x: number, h: number, ms = 1200) {
    const { bossX: x0, bossH: h0 } = this.state
    this.tween("boss", ms, (k) => this.set({ bossX: x0 + (x - x0) * k, bossH: Math.round(h0 + (h - h0) * k) }))
  }

  /** Step 5's demo: from where the boss starts to where it is moved. */
  moveBoss() {
    this.bossTo(BOSS_MOVED.x, BOSS_MOVED.h)
  }

  // ------------------------------------------------------------ actions (the learner)

  pickSeed() {
    if (!this.state.seedPicked) this.set({ seedPicked: true })
  }

  /** The learner's count: a demo still growing the row stops. */
  setCount(count: number) {
    this.v.tweens.cancel("count")
    this.set({ count })
  }

  setSpacing(spacing: number) {
    this.set({ spacing })
  }

  setMode(mode: PatternMirrorState["mode"]) {
    this.v.tweens.cancel("morph")
    this.withShrink({ mode, morph: 1 })
  }

  setPlateLen(plateLen: number) {
    this.v.tweens.cancel("plate")
    this.withShrink({ plateLen })
  }

  /** The predict reveal: same five holes by spacing, the plate shrinks from 120 to 80. */
  revealShrink() {
    for (const tg of ["plate", "morph", "count"]) this.v.tweens.cancel(tg)
    this.set({ mode: "spacing", morph: 1, count: COUNT_SHOWN, spacing: SPACING_SHOWN, plateLen: PLATE_LEN })
    this.plateTo(SHRUNK, 1000)
  }

  setDiameter(diameter: number) {
    this.v.tweens.cancel("diameter")
    this.set({ diameter, diamChanged: this.state.diamChanged || this.state.step === 3 })
  }

  setSkip(skip: number | null) {
    this.set({ skip })
  }

  setPolarCount(polarCount: number) {
    this.v.tweens.cancel("polarCount")
    this.set({ polarCount })
  }

  setPolarAngle(polarAngle: number) {
    this.v.tweens.cancel("polarAngle")
    this.set({ polarAngle })
  }

  setBossH(bossH: number) {
    this.v.tweens.cancel("boss")
    this.set({ bossH, mirrorEdited: true })
  }

  /** The learner moves the mirror plane: the mirrored half is there at once, wherever the plane puts it. */
  setPlaneX(planeX: number) {
    this.v.tweens.cancel("mirror")
    this.set({ planeX, mirror: 1 })
  }

  /** The step-5 predict reveal: the boss on the modeled side moves (back, if the demo already moved it). */
  nudgeBoss() {
    const there = this.state.bossX > (BOSS_START.x + BOSS_MOVED.x) / 2
    this.bossTo(there ? BOSS_START.x : BOSS_MOVED.x, this.state.bossH, 900)
  }

  private withShrink(p: Partial<PatternMirrorState>) {
    const next = { ...this.state, ...p }
    if (next.step === 2 && next.plateLen < 100) {
      if (next.mode === "spacing") p.shrunkSpacing = true
      else p.shrunkLength = true
    }
    this.set(p)
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    this.clear(this.part)
    if (s.step <= 3) this.renderLinear()
    else if (s.step === 4) this.renderPolar()
    else this.renderMirror()
    this.mirrorPlane.visible = s.step === 5
    this.mirrorPlane.position.x = s.planeX
    if (this.planeName)
      this.planeName.element.textContent =
        s.planeX === 0 ? byLocale("右视基准面 YZ · 镜像平面", "Right plane YZ · mirror plane") : byLocale(`镜像平面 · X = ${s.planeX}`, `Mirror plane · X = ${s.planeX}`)
    this.boss.visible = s.step === 5
    this.boss.position.set(s.bossX, s.bossY, T + s.bossH)
    this.v.invalidate()
  }

  private renderLinear() {
    const s = this.state
    const kit = this.v.kit
    const L = s.plateLen
    const r = s.diameter / 2
    const lay = linearLayout(s)
    const n = s.step === 0 ? 1 : s.count
    const role = (i: number): SurfaceRole =>
      i === 0 ? (s.step === 0 ? (s.seedLit || s.seedPicked ? "highlight" : "model") : s.step === 3 ? "highlight" : "model") : s.step === 3 ? "modified" : "highlight"

    // The instances that cut the plate: on it and not skipped. The rest are drawn where they would have been.
    const cut: number[] = []
    const offCount = lay.status.slice(0, n).filter((st) => st === "off").length
    let offNamed = false
    for (let i = 0; i < n; i++) {
      const x = lay.xs[i]
      const st = lay.status[i]
      if (i === s.skip) {
        this.part.add(ghostHole(kit, x, 0, r))
        this.part.add(label(byLocale("跳过", "Skipped"), new THREE.Vector3(x, 14, T + 1), "font-sans text-muted-foreground"))
      } else if (st === "in") cut.push(i)
      else {
        this.part.add(ghostHole(kit, x, 0, r))
        if (st === "edge") this.part.add(label(byLocale("切到板边", "Cuts the plate edge"), new THREE.Vector3(x, 14, T + 1), FAIL))
        else if (!offNamed) {
          offNamed = true
          const text = offCount > 1 ? byLocale(`${offCount} 个在板外`, `${offCount} off the plate`) : byLocale("在板外", "Off the plate")
          // Below the row: the 切到板边 label of the hole before sits above it.
          this.part.add(label(text, new THREE.Vector3(x, -14, T + 1), FAIL))
        }
      }
    }

    // Neighbours closer than a hole's size run into one slot: its outline is cut as one.
    const holes: Hole[] = []
    const smooth: Circle[] = []
    const loops: THREE.Vector2[][] = []
    let slot: number[] | null = null
    for (const run of runs(cut)) {
      if (lay.overlap && run.length > 1) {
        loops.push(...chainLoops(run.map((i) => new THREE.Vector2(lay.xs[i], 0)), r, false))
        smooth.push(...run.map((i) => ({ x: lay.xs[i], y: 0, r })))
        slot ??= run
      } else for (const i of run) holes.push({ x: lay.xs[i], y: 0, r, role: role(i) })
    }
    const outline = new THREE.Shape()
    outline.moveTo(-L / 2, -PLATE_W / 2)
    outline.lineTo(L / 2, -PLATE_W / 2)
    outline.lineTo(L / 2, PLATE_W / 2)
    outline.lineTo(-L / 2, PLATE_W / 2)
    outline.closePath()
    this.addPlate(outline, holes, smooth, loops)
    if (slot) {
      const mid = (lay.xs[slot[0]] + lay.xs[slot[slot.length - 1]]) / 2
      this.part.add(label(byLocale("孔距小于孔径：孔连成了一条槽", "Spacing under the hole size: the holes run into a slot"), new THREE.Vector3(mid, 14, T + 1), FAIL))
    }

    const top = T + 0.1
    if (s.step === 0) {
      if (s.seedLit || s.seedPicked) this.part.add(tag(byLocale("种子特征", "Seed feature"), new THREE.Vector3(lay.xs[0], 14, T + 1)))
      return
    }
    this.part.add(label(byLocale("种子", "Seed"), new THREE.Vector3(lay.xs[0], -14, T + 1), "font-sans text-muted-foreground"))
    if (s.step === 3) return
    // Plate length along the far edge; spacing (and first to last, or the total length) along the near edge.
    this.part.add(linearDim(kit, new THREE.Vector3(-L / 2, PLATE_W / 2, top), new THREE.Vector3(L / 2, PLATE_W / 2, top), new THREE.Vector3(0, 1, 0), 10, byLocale(`板长 ${L}`, `Plate length ${L}`)))
    if (s.count < 2) return
    const driven = s.step === 2 && s.mode === "length"
    const p0 = new THREE.Vector3(lay.xs[0], 0, top)
    const near = new THREE.Vector3(0, -1, 0)
    this.part.add(linearDim(kit, p0, new THREE.Vector3(lay.xs[1], 0, top), near, PLATE_W / 2 + 10, driven ? `(${fmt(lay.spacing)})` : fmt(lay.spacing)))
    const last = new THREE.Vector3(lay.xs[s.count - 1], 0, top)
    if (driven) this.part.add(linearDim(kit, p0, last, near, PLATE_W / 2 + 24, byLocale(`总长 ${fmt(lay.total)}`, `Total length ${fmt(lay.total)}`)))
    else if (s.step === 1 && s.count >= 3)
      this.part.add(linearDim(kit, p0, last, near, PLATE_W / 2 + 24, byLocale(`首尾 ${fmt(lay.spacing * (s.count - 1))}`, `First to last ${fmt(lay.spacing * (s.count - 1))}`)))
  }

  private renderPolar() {
    const s = this.state
    const kit = this.v.kit
    const n = s.polarCount
    const step = polarStep(n, s.polarAngle)
    const centers = Array.from({ length: n }, (_, i) => {
      const a = THREE.MathUtils.degToRad(i * step)
      return new THREE.Vector2(Math.cos(a) * BOLT_R, Math.sin(a) * BOLT_R)
    })
    const flange = () => {
      const o = new THREE.Shape()
      o.absarc(0, 0, FLANGE_R, 0, Math.PI * 2, false)
      return o
    }
    const bore = circlePath({ x: 0, y: 0, r: FLANGE_BORE }, true)
    const round: Circle[] = [
      { x: 0, y: 0, r: FLANGE_R },
      { x: 0, y: 0, r: FLANGE_BORE },
    ]
    const fault = polarOverlap(s)
    const top = T + 0.1
    if (fault) {
      // The holes run into each other: one curved slot, or a ring that cuts the flange in two.
      const smooth = [...round, ...centers.map((c) => ({ x: c.x, y: c.y, r: BOLT_HOLE }))]
      if (fault === "ring") {
        const [outer, inner] = chainLoops(centers, BOLT_HOLE, true)
        const rim = flange()
        rim.holes.push(new THREE.Path(outer))
        this.addPlate(rim, [], smooth)
        // The middle has nothing holding it: it drops a little, so it reads as a separate piece.
        const core = new THREE.Shape(inner)
        core.holes.push(bore)
        this.addPlate(core, [], smooth, [], -6)
      } else {
        const o = flange()
        o.holes.push(bore)
        this.addPlate(o, [], smooth, chainLoops(centers, BOLT_HOLE, false))
      }
      const text =
        fault === "ring"
          ? byLocale("孔连成一圈：法兰被切成了内外两块", "The holes join all the way round: the flange is cut in two")
          : byLocale("孔距小于孔径：孔连成了一道弧形槽", "Spacing under the hole size: the holes run into a curved slot")
      // In the middle: the near edge is under the subtitles, the far one under the view cube on a phone.
      this.part.add(label(text, new THREE.Vector3(0, -4, 0), FAIL))
    } else {
      const holes: Hole[] = centers.map((c, i) => ({ x: c.x, y: c.y, r: BOLT_HOLE, role: i === 0 ? "model" : "highlight" }))
      const o = flange()
      o.holes.push(bore)
      this.addPlate(o, holes, round)
    }

    this.part.add(line(arcPoints(BOLT_R, 0, 360, top), kit.construction))
    this.part.add(line([new THREE.Vector3(0, 0, -14), new THREE.Vector3(0, 0, 38)], kit.construction))
    this.part.add(label(byLocale("旋转轴", "Axis of rotation"), new THREE.Vector3(0, 0, 42), "font-sans text-muted-foreground"))
    // One spacing, and the total angle when it is less than a full turn.
    if (n >= 2) {
      this.part.add(line(arcPoints(BOLT_R + 10, 0, step, top), kit.dimension))
      const mid = THREE.MathUtils.degToRad(step / 2)
      this.part.add(label(`${fmt(step)}°`, new THREE.Vector3(Math.cos(mid) * (BOLT_R + 17), Math.sin(mid) * (BOLT_R + 17), top)))
    }
    if (s.polarAngle < 360) {
      this.part.add(line(arcPoints(FLANGE_R + 7, 0, s.polarAngle, top), kit.construction))
      // Halfway along its arc: the arc's end can fall off a phone's narrow view.
      const half = THREE.MathUtils.degToRad(s.polarAngle / 2)
      this.part.add(
        label(
          byLocale(`总角度 ${s.polarAngle}°`, `Total angle ${s.polarAngle}°`),
          new THREE.Vector3(Math.cos(half) * (FLANGE_R + 14), Math.sin(half) * (FLANGE_R + 14), top),
          "border-transparent bg-transparent font-sans text-muted-foreground",
        ),
      )
    }
    this.part.add(label(byLocale("种子", "Seed"), new THREE.Vector3(BOLT_R, -11, T + 1), "font-sans text-muted-foreground"))
  }

  private renderMirror() {
    const s = this.state
    const kit = this.v.kit
    const p = s.planeX
    const boss = (x: number) => {
      const g = lathe(
        [
          [BOSS_BORE, T],
          [BOSS_R, T],
          [BOSS_R, T + s.bossH],
          [BOSS_BORE, T + s.bossH],
          [BOSS_BORE, T],
        ],
        Math.PI * 2,
        48,
      )
      g.translate(x, s.bossY, 0)
      return g
    }
    const plate = extrude(halfPlate(0, HALF_X, 34), T, { curveSegments: SEG })
    this.part.add(face(plate, kit, { feature: "half", role: "model" }), face(boss(s.bossX), kit, { feature: "half", role: "model" }))
    const faint = "border-transparent bg-transparent font-sans text-faint-foreground"
    this.part.add(label(byLocale("建模的一半", "Modeled half"), new THREE.Vector3(HALF_X / 2, -PLATE_W / 2 - 9, 0), faint))
    if (s.mirror <= 0) return

    if (s.mirror < 1) {
      // Flipping over: the modeled half, scaled through the mirror plane from +1 to −1.
      const sx = 1 - 2 * s.mirror
      const g = new THREE.Group()
      g.scale.x = (sx < 0 ? -1 : 1) * Math.max(0.02, Math.abs(sx))
      g.position.x = p * (1 - g.scale.x)
      g.add(face(plate.clone(), kit, { feature: "mirror", role: "highlight" }), face(boss(s.bossX), kit, { feature: "mirror", role: "highlight" }))
      this.part.add(g)
      return
    }
    // Mirrored: x → 2p − x. A plane inside the half makes the copies overlap (drawn once); outside, a gap.
    const mirrored = extrude(halfPlate(2 * p - HALF_X, p > 0 ? 0 : 2 * p, 2 * p - 34), T, { curveSegments: SEG })
    this.part.add(face(mirrored, kit, { feature: "mirror", role: "highlight" }), face(boss(2 * p - s.bossX), kit, { feature: "mirror", role: "highlight" }))
    this.part.add(label(byLocale("镜像出来的一半", "Mirrored half"), new THREE.Vector3(2 * p - HALF_X / 2, -PLATE_W / 2 - 9, 0), faint))
    if (p === 0) return
    const top = T + 0.1
    const far = new THREE.Vector3(0, 1, 0)
    if (p < 0) {
      this.part.add(linearDim(kit, new THREE.Vector3(2 * p, PLATE_W / 2, top), new THREE.Vector3(0, PLATE_W / 2, top), far, 10, fmt(-2 * p)))
      this.part.add(label(byLocale(`两半隔开 ${fmt(-2 * p)} mm：是两个分开的实体`, `The halves are ${fmt(-2 * p)} mm apart: two separate bodies`), new THREE.Vector3(p, 0, T + 26), FAIL))
    } else {
      this.part.add(
        linearDim(kit, new THREE.Vector3(2 * p - HALF_X, PLATE_W / 2, top), new THREE.Vector3(HALF_X, PLATE_W / 2, top), far, 10, byLocale(`总长 ${fmt(2 * HALF_X - 2 * p)}`, `Overall ${fmt(2 * HALF_X - 2 * p)}`)),
      )
      this.part.add(label(byLocale(`两半叠了 ${fmt(2 * p)} mm：总长不再是 ${2 * HALF_X}`, `The halves overlap by ${fmt(2 * p)} mm: no longer ${2 * HALF_X} long`), new THREE.Vector3(p, 0, T + 26), FAIL))
    }
  }

  /** A plate with patterned holes whose walls are separate meshes, so each instance can carry its own role. */
  private addPlate(outline: THREE.Shape, holes: Hole[], smooth: Circle[], loops: THREE.Vector2[][] = [], z = 0) {
    const kit = this.v.kit
    for (const h of holes) outline.holes.push(circlePath(h, true))
    for (const l of loops) outline.holes.push(new THREE.Path(l))
    const raw = extrude(outline, T, { curveSegments: SEG })
    const geo = stripWalls(raw, holes, smooth)
    raw.dispose()
    if (z) geo.translate(0, 0, z)
    this.part.add(face(geo, kit, { feature: "plate", role: "model", edges: 20 }))
    for (const h of holes) this.part.add(face(holeWall(h), kit, { feature: "pattern", role: h.role, edges: false }))
  }

  // ------------------------------------------------------------ pointer

  private seedHit(e: PointerEvent) {
    const hit = this.v.rayOnPlane(e, new THREE.Plane(new THREE.Vector3(0, 0, 1), -T))
    if (!hit) return false
    const x0 = linearLayout(this.state).xs[0]
    return Math.hypot(hit.x - x0, hit.y) < this.state.diameter / 2 + 6
  }

  private listenForSeedPick() {
    const el = this.v.renderer.domElement
    let down: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      const d = down
      down = null
      if (!d || this.state.step !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return
      if (this.seedHit(e)) this.pickSeed()
    }
    const onMove = (e: PointerEvent) => {
      if (this.state.step !== 0 || down) return
      el.style.cursor = this.seedHit(e) ? "pointer" : ""
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    el.addEventListener("pointermove", onMove)
    this.own(() => {
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointerup", onUp)
      el.removeEventListener("pointermove", onMove)
      el.style.cursor = ""
    })
  }

  private bossHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = byLocale("拖动凸台", "Drag the boss")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.tweens.cancel("boss")
      this.v.controls.enabled = false
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(T + this.state.bossH))
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        const bossX = Math.round(clamp(hit.x, BOSS_R + 3, HALF_X - BOSS_R - 1))
        const bossY = Math.round(clamp(hit.y, -PLATE_W / 2 + BOSS_R + 1, PLATE_W / 2 - BOSS_R - 1))
        if (bossX !== this.state.bossX || bossY !== this.state.bossY) this.set({ bossX, bossY, mirrorEdited: true })
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        this.v.controls.enabled = true
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
    })
    o.visible = false
    return o
  }
}

// ------------------------------------------------------------ geometry helpers

type Circle = { x: number; y: number; r: number }
type Hole = Circle & { role: SurfaceRole }

/** Consecutive indices grouped into runs: [0,1,2,4,5] → [[0,1,2],[4,5]]. */
function runs(ids: number[]) {
  const out: number[][] = []
  for (const i of ids) {
    const last = out[out.length - 1]
    if (last && last[last.length - 1] === i - 1) last.push(i)
    else out.push([i])
  }
  return out
}

/** Half the bracket's plate, from x0 to x1 across the full width, with its Ø8 hole at (holeX, −14). */
function halfPlate(x0: number, x1: number, holeX: number) {
  const s = new THREE.Shape()
  s.moveTo(x0, -PLATE_W / 2)
  s.lineTo(x1, -PLATE_W / 2)
  s.lineTo(x1, PLATE_W / 2)
  s.lineTo(x0, PLATE_W / 2)
  s.closePath()
  if (holeX - 4 > x0 && holeX + 4 < x1) s.holes.push(circlePath({ x: holeX, y: -14, r: 4 }, true))
  return s
}

function circlePath(c: Circle, clockwise = false) {
  const p = new THREE.Path()
  p.absarc(c.x, c.y, c.r, 0, Math.PI * 2, clockwise)
  return p
}

const onCircle = (x: number, y: number, c: Circle) => Math.abs(Math.hypot(x - c.x, y - c.y) - c.r) < 1e-3

/**
 * Copy an extruded plate without the side walls of `holes` (drawn separately),
 * and give the walls of `smooth` circles radial normals so they read round.
 */
function stripWalls(geo: THREE.BufferGeometry, holes: Circle[], smooth: Circle[]) {
  const pos = geo.getAttribute("position")
  const nor = geo.getAttribute("normal")
  const outP: number[] = []
  const outN: number[] = []
  const v = [0, 1, 2]
  for (let i = 0; i < pos.count; i += 3) {
    const side = Math.abs(nor.getZ(i)) < 0.5
    const all = (c: Circle) => v.every((k) => onCircle(pos.getX(i + k), pos.getY(i + k), c))
    if (side && holes.some(all)) continue
    const round = side ? smooth.find(all) : undefined
    for (const k of v) {
      const x = pos.getX(i + k)
      const y = pos.getY(i + k)
      outP.push(x, y, pos.getZ(i + k))
      if (round) {
        const rx = (x - round.x) / round.r
        const ry = (y - round.y) / round.r
        const s = rx * nor.getX(i + k) + ry * nor.getY(i + k) >= 0 ? 1 : -1
        outN.push(rx * s, ry * s, 0)
      } else outN.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k))
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(outP, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(outN, 3))
  return g
}

/** The wall of a through hole, facing its axis, on the same points the plate's rim uses. */
function holeWall(h: Circle) {
  const pts = circlePath(h).getPoints(SEG)
  const pos: number[] = []
  const nor: number[] = []
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    if (a.distanceTo(b) < 1e-6) continue
    const quad = [
      [a, 0],
      [b, 0],
      [b, T],
      [a, 0],
      [b, T],
      [a, T],
    ] as const
    // Front faces look at the axis: flip the winding if the triangle faces away from it.
    const p0 = new THREE.Vector3(a.x, a.y, 0)
    const e1 = new THREE.Vector3(b.x, b.y, 0).sub(p0)
    const e2 = new THREE.Vector3(b.x, b.y, T).sub(p0)
    const fn = e1.cross(e2)
    const inward = new THREE.Vector3(h.x - (a.x + b.x) / 2, h.y - (a.y + b.y) / 2, 0)
    const order = fn.dot(inward) >= 0 ? [0, 1, 2, 3, 4, 5] : [0, 2, 1, 3, 5, 4]
    for (const j of order) {
      const [p, z] = quad[j]
      pos.push(p.x, p.y, z)
      nor.push((h.x - p.x) / h.r, (h.y - p.y) / h.r, 0)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  return g
}

/** A pattern instance that isn't cut (off the plate, or skipped): a faint cylinder where the hole would have been. */
function ghostHole(kit: MaterialKit, x: number, y: number, r: number) {
  const geo = new THREE.CylinderGeometry(r, r, T + 0.6, 40, 1)
  geo.rotateX(Math.PI / 2)
  geo.translate(x, y, T / 2)
  const m = new THREE.Mesh(geo, kit.ghost)
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), kit.edgeGhost)
  e.raycast = () => {}
  m.add(e)
  return m
}

function arcPoints(r: number, a0Deg: number, a1Deg: number, z: number) {
  const n = Math.max(4, Math.round(Math.abs(a1Deg - a0Deg) / 3))
  const out: THREE.Vector3[] = []
  for (let i = 0; i <= n; i++) {
    const a = THREE.MathUtils.degToRad(a0Deg + ((a1Deg - a0Deg) * i) / n)
    out.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z))
  }
  return out
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
