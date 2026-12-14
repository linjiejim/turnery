import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { viewClip, zoomLimits } from "./framing"
import { MaterialKit } from "./materials"
import { onThemeChange, readSceneTokens, type SceneTokens } from "./tokens"
import { Tweens, ease } from "./tween"

/**
 * A CAD-style viewport: Z-up world in millimetres, orbit/pan/zoom, crisp
 * edges, token-driven colours, HTML labels, and on-demand rendering (a frame
 * is drawn only when something moved).
 *
 * Views follow the Z-up convention of Onshape / Rhino / NX / build123d:
 *   front looks along +Y, right along −X, top straight down −Z.
 */
export type ViewName = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom"

export const VIEW_DIRS: Record<ViewName, THREE.Vector3> = {
  iso: new THREE.Vector3(1, -1.1, 0.85).normalize(),
  front: new THREE.Vector3(0, -1, 0),
  back: new THREE.Vector3(0, 1, 0),
  right: new THREE.Vector3(1, 0, 0),
  left: new THREE.Vector3(-1, 0, 0),
  top: new THREE.Vector3(0, -1e-4, 1).normalize(),
  bottom: new THREE.Vector3(0, -1e-4, -1).normalize(),
}

/** How the picture is projected: with depth (things further away look smaller), or orthographic (as on a drawing). */
export type Projection = "perspective" | "orthographic"

/**
 * How far behind the orbit camera its orthographic twin stands: everything the picture shows is in
 * front of it, so everything shown can be picked (a pick's ray starts in the camera's own plane).
 */
const ORTHO_BACK = 10000
const _drawn = new THREE.Sphere()

export type ViewerOptions = {
  grid?: boolean
  /** Half extent of the ground grid, mm. */
  gridSize?: number
  gridStep?: number
  fov?: number
  /** Disable orbit/pan/zoom (thumbnails, scripted heroes). */
  interactive?: boolean
}

type FrameHook = (dt: number, now: number) => boolean | void

export class Viewer {
  readonly container: HTMLElement
  readonly renderer: THREE.WebGLRenderer
  readonly labels: CSS2DRenderer
  readonly scene = new THREE.Scene()
  /**
   * The orbit camera: the controls, flying to a view and framing all move this one. With the
   * orthographic projection on, its twin (`eye`) draws from the same place and direction, things at
   * the orbit target as big as this one shows them; zooming is still this camera moving in.
   */
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  /** Models and their annotations. */
  readonly content = new THREE.Group()
  /** Grid, datum planes and other scaffolding. */
  readonly helpers = new THREE.Group()
  readonly tweens = new Tweens()
  readonly kit: MaterialKit
  tokens: SceneTokens

  private grid: THREE.Group | null = null
  private axisMats: THREE.LineBasicMaterial[] = []
  private raf = 0
  private dirty = true
  private lastTime = 0
  private visible = true
  private frameHooks = new Set<FrameHook>()
  private renderedListeners = new Set<() => void>()
  private cameraListeners = new Set<() => void>()
  private themeListeners = new Set<(t: SceneTokens) => void>()
  private ro: ResizeObserver
  private io: IntersectionObserver
  private stopTheme: () => void
  private pmrem: THREE.PMREMGenerator
  private envRT: THREE.WebGLRenderTarget
  private raycaster = new THREE.Raycaster()
  private ortho = new THREE.OrthographicCamera()
  private projectionMode: Projection = "perspective"
  /** The twin needs placing again (the camera moved, the view was resized). */
  private orthoStale = true
  /**
   * Round what the view shows (the content when it was last set, and every box framed since): the
   * clipping planes and how far the wheel may zoom out follow its size.
   */
  private reach = new THREE.Sphere(new THREE.Vector3(), 0)
  /** How far back the last framing stood. */
  private framed = 0
  size = { w: 1, h: 1 }

  constructor(container: HTMLElement, opts: ViewerOptions = {}) {
    this.container = container
    this.tokens = readSceneTokens()

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.localClippingEnabled = true
    renderer.domElement.style.display = "block"
    renderer.domElement.style.width = "100%"
    renderer.domElement.style.height = "100%"
    renderer.domElement.style.outline = "none"
    container.appendChild(renderer.domElement)
    this.renderer = renderer

    this.labels = new CSS2DRenderer()
    this.labels.domElement.className = "scene-labels"
    // Its own stacking layer: the depth order three.js gives each label (z-index) stays inside the view,
    // under the page's overlays (subtitles, the play bar, toolbars).
    Object.assign(this.labels.domElement.style, { position: "absolute", inset: "0", overflow: "hidden", zIndex: "0" })
    container.appendChild(this.labels.domElement)

    this.scene.background = this.tokens.bg.clone()
    this.pmrem = new THREE.PMREMGenerator(renderer)
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04)
    this.scene.environment = this.envRT.texture
    this.scene.environmentIntensity = 0.55

    this.camera = new THREE.PerspectiveCamera(opts.fov ?? 28, 1, 0.5, 20000)
    this.camera.up.set(0, 0, 1)
    this.camera.position.copy(VIEW_DIRS.iso).multiplyScalar(320)
    this.camera.lookAt(0, 0, 0)

    // Headlights: the key light rides with the camera so shading reads the same from every angle.
    const key = new THREE.DirectionalLight(undefined, 1.6)
    key.position.set(-1.2, 2.2, 3)
    const fill = new THREE.DirectionalLight(undefined, 0.45)
    fill.position.set(2, -1, 1.5)
    this.camera.add(key, fill)
    const hemi = new THREE.HemisphereLight(undefined, undefined, 0.55)
    hemi.groundColor.setScalar(0.5)
    hemi.position.set(0, 0, 1)
    this.scene.add(this.camera, hemi, this.content, this.helpers)

    this.kit = new MaterialKit(this.tokens)

    this.controls = new OrbitControls(this.camera, renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.14
    this.controls.rotateSpeed = 0.9
    this.controls.zoomToCursor = true
    this.controls.screenSpacePanning = true
    this.limitZoom()
    this.controls.enabled = opts.interactive !== false
    this.controls.addEventListener("change", () => this.invalidate())
    // The person turning, panning or zooming: between start and end, a change is theirs.
    let gesture = false
    this.controls.addEventListener("start", () => (gesture = true))
    this.controls.addEventListener("end", () => (gesture = false))
    this.controls.addEventListener("change", () => gesture && this.hold())

    if (opts.grid !== false) this.setGrid(opts.gridSize ?? 200, opts.gridStep ?? 10)

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(container)
    this.io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting
      if (this.visible) this.invalidate()
    })
    this.io.observe(container)
    this.stopTheme = onThemeChange(() => this.refreshTheme())
    this.resize()
    this.raf = requestAnimationFrame(this.loop)
  }

  // ---------------------------------------------------------------- loop

  invalidate() {
    this.dirty = true
    this.orthoStale = true
  }

  /** Called every frame while mounted; return true to keep frames coming (an animation is running). */
  onFrame(hook: FrameHook): () => void {
    this.frameHooks.add(hook)
    this.invalidate()
    return () => this.frameHooks.delete(hook)
  }

  /** Subscribe to actual completed draws, without the immediate camera callback. */
  onRendered(cb: () => void): () => void {
    this.renderedListeners.add(cb)
    this.invalidate()
    return () => this.renderedListeners.delete(cb)
  }

  /** Called after each rendered frame (view cube, triad, overlays). */
  onCameraChange(cb: () => void): () => void {
    this.cameraListeners.add(cb)
    cb()
    return () => this.cameraListeners.delete(cb)
  }

  onTheme(cb: (t: SceneTokens) => void): () => void {
    this.themeListeners.add(cb)
    return () => this.themeListeners.delete(cb)
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = this.lastTime ? Math.min(0.1, (now - this.lastTime) / 1000) : 0
    this.lastTime = now
    if (!this.visible) return
    let moving = this.controls.update(dt)
    if (this.tweens.tick(now)) moving = true
    for (const hook of this.frameHooks) if (hook(dt, now)) moving = true
    if (moving || this.dirty) {
      this.dirty = false
      this.renderNow()
    }
  }

  renderNow() {
    this.clip()
    this.orthoStale = true
    const eye = this.eye
    this.renderer.render(this.scene, eye)
    this.labels.render(this.scene, eye)
    for (const cb of this.cameraListeners) cb()
    for (const cb of this.renderedListeners) cb()
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.size = { w, h }
    this.renderer.setSize(w, h, false)
    this.labels.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.kit.setResolution(w, h)
    this.dirty = true
    this.orthoStale = true
    if (this.visible) this.renderNow()
  }

  // ---------------------------------------------------------------- projection

  get projection(): Projection {
    return this.projectionMode
  }

  setProjection(p: Projection) {
    if (p === this.projectionMode) return
    this.projectionMode = p
    this.invalidate()
  }

  /** The camera the picture is drawn with: picking and projecting go through it too. */
  get eye(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    if (this.projectionMode === "perspective") return this.camera
    if (this.orthoStale) this.placeOrtho()
    return this.ortho
  }

  /** The orthographic twin: the orbit camera's direction, as big at the target, stood back so nothing is behind it. */
  private placeOrtho() {
    const cam = this.camera
    const o = this.ortho
    const half = cam.position.distanceTo(this.controls.target) * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    o.quaternion.copy(cam.quaternion)
    // Further back for a scene bigger than that, so the camera never stands inside what it shows.
    const back = Math.max(ORTHO_BACK, 2 * this.reach.radius)
    o.position.copy(cam.position).addScaledVector(this.forward(), -back)
    o.top = half
    o.bottom = -half
    o.right = half * cam.aspect
    o.left = -o.right
    o.near = 1
    o.far = back + cam.far
    o.updateProjectionMatrix()
    o.updateMatrixWorld()
    this.orthoStale = false
  }

  /** The clipping planes for where the camera is now, around what the view shows (`reach`) and the ground grid. */
  private clip() {
    const cam = this.camera
    // A pulled-apart or manually moved part can be closer than the last fit. Other
    // pages animate objects outside the fitted box, so keep their original near plane.
    const model = this.content.children.find((o) => o.name === "studio-model")
    const sphere = model ? shownBounds(this.content).getBoundingSphere(_drawn) : this.reach
    const depth = _v.copy(sphere.center).sub(cam.position).dot(this.forward(_w))
    const [front, back] = viewClip(depth, sphere.radius)
    const near = model && sphere.radius > 0 ? front : 0.5
    let far = Math.max(back, (cam.position.distanceTo(this.reach.center) + this.reach.radius) * 1.25 + 1)
    // The grid is centred on the origin, its corners half × √2 out (metres under a car body).
    const half = this.grid?.visible ? (this.grid.userData.half as number | undefined) : undefined
    if (half) {
      far = Math.max(far, viewClip(cam.position.length(), half * Math.SQRT2)[1])
    }
    if (near === cam.near && far === cam.far) return
    cam.near = near
    cam.far = far
    cam.updateProjectionMatrix()
  }

  /** The wheel's limits for the size of what the view shows. */
  private limitZoom() {
    const [min, max] = zoomLimits(this.reach.radius, this.framed)
    this.controls.minDistance = min
    this.controls.maxDistance = max
  }

  /** What the view shows reaches round `box` too (a box being framed). */
  private extendReach(box: THREE.Box3) {
    const s = box.getBoundingSphere(new THREE.Sphere())
    if (!Number.isFinite(s.radius) || s.radius < 0) return
    if (this.reach.radius <= 0) this.reach.copy(s)
    else this.reach.union(s)
  }

  /** The way the camera looks, as a unit vector. */
  forward(out = new THREE.Vector3()) {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion)
  }

  /** How far along the line of sight `p` is, measured as a pick measures its hits (`Intersection.distance`). */
  depthOf(p: THREE.Vector3) {
    const eye = this.eye
    return eye === this.camera ? p.distanceTo(eye.position) : _v.copy(p).sub(eye.position).dot(this.forward(_w))
  }

  /** Millimetres one CSS pixel of the view covers at `p`: less further away with depth, the same everywhere on a drawing. */
  worldPerPixel(p: THREE.Vector3) {
    const eye = this.eye
    if (eye !== this.camera) return (this.ortho.top - this.ortho.bottom) / this.size.h
    const depth = Math.max(1e-3, _v.copy(p).sub(this.camera.position).dot(this.forward(_w)))
    return (2 * depth * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.size.h
  }

  private refreshTheme() {
    this.tokens = readSceneTokens()
    ;(this.scene.background as THREE.Color).copy(this.tokens.bg)
    this.kit.applyTokens(this.tokens)
    const [x, y] = this.axisMats
    x?.color.copy(this.tokens.axisX)
    y?.color.copy(this.tokens.axisY)
    for (const cb of this.themeListeners) cb(this.tokens)
    this.invalidate()
  }

  // ---------------------------------------------------------------- grid

  setGrid(half: number, step: number) {
    const was = this.grid
    if (was?.userData.half === half && was.userData.step === step) return
    if (was) {
      this.helpers.remove(was)
      disposeObject(was)
      // The axis lines' materials are the grid's own (the kit's are shared and stay).
      for (const m of this.axisMats) m.dispose()
    }
    const g = new THREE.Group()
    g.name = "grid"
    g.renderOrder = -2
    g.userData = { half, step }
    g.visible = was?.visible ?? true
    const minor: number[] = []
    const major: number[] = []
    const n = Math.round(half / step)
    for (let i = -n; i <= n; i++) {
      const v = i * step
      if (i === 0) continue
      const arr = i % 5 === 0 ? major : minor
      arr.push(-half, v, 0, half, v, 0, v, -half, 0, v, half, 0)
    }
    const mk = (pos: number[], mat: THREE.Material) => {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
      const l = new THREE.LineSegments(geo, mat)
      l.renderOrder = -2
      return l
    }
    g.add(mk(minor, this.kit.gridMinor), mk(major, this.kit.gridMajor))
    // Standard alpha factors, still in the same early draw queue as the grid.
    const axis = (color: THREE.Color) => new THREE.LineBasicMaterial({ color, blending: THREE.CustomBlending, opacity: 0.7, depthWrite: false })
    const ax = axis(this.tokens.axisX)
    const ay = axis(this.tokens.axisY)
    this.axisMats = [ax, ay]
    g.add(mk([-half, 0, 0, half, 0, 0], ax), mk([0, -half, 0, 0, half, 0], ay))
    g.position.z = -0.02
    this.grid = g
    this.helpers.add(g)
    this.invalidate()
  }

  showGrid(on: boolean) {
    if (this.grid) this.grid.visible = on
    this.invalidate()
  }

  // ---------------------------------------------------------------- whose camera

  /**
   * Pages that frame each step on their own (lessons, teardowns) set this: once the person turns, pans or zooms the
   * view, or uses the view cube, the camera is theirs (`held`). The page's own moves then only note where they would
   * have gone, until `release()` flies there and hands the camera back. Off, every move goes through as before.
   */
  yieldsToUser = false
  /** The person has the camera (only while `yieldsToUser`). */
  held = false
  private userDepth = 0
  private wanted: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null
  private holdListeners = new Set<(held: boolean) => void>()

  /** From now on the person can take the camera (a page that frames each step calls this). */
  yieldToUser() {
    this.yieldsToUser = true
  }

  /** A camera move the person asked for (the view cube, the home button): it goes through, and the camera is theirs. */
  byUser<T>(move: () => T): T {
    this.userDepth++
    try {
      return move()
    } finally {
      // Still inside the person's move: hold() must not cancel the fly it has just started.
      this.hold()
      this.userDepth--
    }
  }

  /** The person took the camera. */
  hold() {
    if (!this.yieldsToUser || this.held) return
    this.held = true
    // A framing still under way would fight the person's hand.
    if (this.userDepth === 0) this.tweens.cancel("camera")
    for (const cb of this.holdListeners) cb(true)
  }

  /** Hand the camera back: fly to where the page last wanted it. */
  release() {
    if (!this.held) return Promise.resolve()
    this.held = false
    for (const cb of this.holdListeners) cb(false)
    return this.wanted ? this.flyTo(this.wanted.pos, this.wanted.target) : Promise.resolve()
  }

  onHold(cb: (held: boolean) => void): () => void {
    this.holdListeners.add(cb)
    return () => this.holdListeners.delete(cb)
  }

  // ---------------------------------------------------------------- camera

  /** Fly the camera to a standard view, keeping the current target and distance unless given. */
  setView(name: ViewName, opts: { animate?: boolean; distance?: number; target?: THREE.Vector3 } = {}) {
    const target = opts.target ?? this.controls.target.clone()
    const dist = opts.distance ?? this.camera.position.distanceTo(this.controls.target)
    const pos = VIEW_DIRS[name].clone().multiplyScalar(dist).add(target)
    return this.flyTo(pos, target, opts.animate === false ? 0 : 750)
  }

  /**
   * Fly to look at the target from a direction (a view cube's edge or corner),
   * keeping target and distance. Straight up or down is nudged off the Z axis, like the top view.
   */
  setViewDir(dir: THREE.Vector3, opts: { animate?: boolean } = {}) {
    const d = dir.clone().normalize()
    if (Math.abs(d.z) > 0.9999) d.set(0, -1e-4, Math.sign(d.z)).normalize()
    const target = this.controls.target.clone()
    const pos = d.multiplyScalar(this.camera.position.distanceTo(target)).add(target)
    return this.flyTo(pos, target, opts.animate === false ? 0 : 750)
  }

  /** Turn the camera around its target: `azimuth` about world Z, `polar` towards or away from the pole (radians). */
  orbitBy(azimuth: number, polar: number) {
    this.tweens.cancel("camera")
    const target = this.controls.target
    const off = this.camera.position.clone().sub(target)
    const r = off.length()
    const theta = Math.atan2(off.y, off.x) + azimuth
    const phi = THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(off.z / r, -1, 1)) + polar, 1e-3, Math.PI - 1e-3)
    off.set(Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi)).multiplyScalar(r)
    this.camera.position.copy(target).add(off)
    this.camera.lookAt(target)
    this.invalidate()
  }

  /** Arc the camera around its target (slerped direction, lerped distance) so orientation changes read clearly. */
  flyTo(pos: THREE.Vector3, target: THREE.Vector3, duration = 750) {
    // The page's own move: remember it; while the person has the camera, that is all it does.
    if (this.yieldsToUser && this.userDepth === 0) {
      this.wanted = { pos: pos.clone(), target: target.clone() }
      if (this.held) return Promise.resolve()
    }
    const fromT = this.controls.target.clone()
    const fromOff = this.camera.position.clone().sub(fromT)
    const fromDist = fromOff.length()
    const fromDir = fromOff.normalize()
    const toOff = pos.clone().sub(target)
    const toDist = toOff.length()
    const toDir = toOff.normalize()
    // The controls clamp the distance on every update: a fly ending further out than they allow would be
    // pulled back in mid-flight (and the view would land zoomed in, unable to back off).
    if (toDist > this.controls.maxDistance) {
      this.framed = Math.max(this.framed, toDist)
      this.limitZoom()
    }
    const q = new THREE.Quaternion().setFromUnitVectors(fromDir, toDir)
    const qk = new THREE.Quaternion()
    const id = new THREE.Quaternion()
    const t = new THREE.Vector3()
    return this.tweens.run(
      duration,
      (k) => {
        qk.copy(id).slerp(q, k)
        t.lerpVectors(fromT, target, k)
        const d = fromDist + (toDist - fromDist) * k
        this.camera.position.copy(fromDir).applyQuaternion(qk).multiplyScalar(d).add(t)
        this.controls.target.copy(t)
        this.camera.lookAt(t)
        this.invalidate()
      },
      { tag: "camera", ease: ease.inOut },
    )
  }

  /** Frame an object or box: distance so its bounding sphere fills the view with some padding. */
  fit(what: THREE.Object3D | THREE.Box3, opts: { view?: ViewName; padding?: number; animate?: boolean; dir?: THREE.Vector3 } = {}) {
    const box = what instanceof THREE.Box3 ? what : new THREE.Box3().setFromObject(what)
    if (box.isEmpty()) return Promise.resolve()
    const dir = opts.dir ?? (opts.view ? VIEW_DIRS[opts.view] : this.camera.position.clone().sub(this.controls.target))
    const { pos, target } = framing(box, dir, this.camera, opts.padding)
    this.extendReach(box)
    this.framed = pos.distanceTo(target)
    this.limitZoom()
    return this.flyTo(pos, target, opts.animate === false ? 0 : 800)
  }

  /** What the home button frames, when the page says (`setHome`); otherwise everything shown in `content`. */
  private homeBox: (() => THREE.Box3 | null) | null = null

  /** For pages that know better what is shown (parts hidden, pulled apart, moved): what home frames. Returns the undo. */
  setHome(box: () => THREE.Box3 | null) {
    this.homeBox = box
    return () => {
      if (this.homeBox === box) this.homeBox = null
    }
  }

  /**
   * The home button: back to the isometric view, centred on and framing what is shown, however far the view
   * was panned or zoomed. With nothing shown, centred on the world origin at the current distance.
   */
  home(opts: { animate?: boolean } = {}) {
    const box = this.homeBox?.() ?? shownBounds(this.content)
    const finite = box && [box.min, box.max].every((p) => Number.isFinite(p.x + p.y + p.z))
    if (box && finite && !box.isEmpty()) return this.fit(box, { view: "iso", animate: opts.animate })
    return this.setView("iso", { target: new THREE.Vector3(), animate: opts.animate })
  }

  // ---------------------------------------------------------------- picking

  private ndc(ev: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect()
    return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1)
  }

  /** The nearest visible hit; `accept` can skip hits (a section plane's cut-away side, back faces). */
  pick(ev: { clientX: number; clientY: number }, objects: THREE.Object3D[], recursive = true, accept?: (h: THREE.Intersection, ray: THREE.Ray) => boolean) {
    this.raycaster.setFromCamera(this.ndc(ev), this.eye)
    return this.raycaster.intersectObjects(objects, recursive).find((h) => h.object.visible && (!accept || accept(h, this.raycaster.ray))) ?? null
  }

  /** Where the pointer ray meets a plane (sketch dragging, extrude handles). */
  rayOnPlane(ev: { clientX: number; clientY: number }, plane: THREE.Plane) {
    this.raycaster.setFromCamera(this.ndc(ev), this.eye)
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3())
  }

  ray(ev: { clientX: number; clientY: number }) {
    this.raycaster.setFromCamera(this.ndc(ev), this.eye)
    return this.raycaster.ray.clone()
  }

  /** World point → CSS pixels inside the container. */
  project(p: THREE.Vector3) {
    const v = p.clone().project(this.eye)
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, behind: v.z > 1 }
  }

  // ---------------------------------------------------------------- lifecycle

  /** Replace everything in `content` (disposing what was there). */
  setContent(...objects: THREE.Object3D[]) {
    for (const c of [...this.content.children]) {
      this.content.remove(c)
      disposeObject(c)
    }
    if (objects.length) this.content.add(...objects)
    // A new model: the reach starts again from it (a small part opened after a car gets its close zoom back).
    this.reach.set(new THREE.Vector3(), 0)
    const box = shownBounds(this.content)
    if (!box.isEmpty()) this.extendReach(box)
    this.limitZoom()
    this.invalidate()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.io.disconnect()
    this.stopTheme()
    this.tweens.clear()
    this.controls.dispose()
    disposeObject(this.content)
    disposeObject(this.helpers)
    this.kit.dispose()
    this.envRT.dispose()
    this.pmrem.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
    this.labels.domElement.remove()
  }
}

const _v = new THREE.Vector3()
const _w = new THREE.Vector3()

/** Where to stand to frame a box from a direction: looking at its centre, far enough back for its bounding sphere (padded) to fit. */
export function framing(box: THREE.Box3, dir: THREE.Vector3, camera: { fov: number; aspect: number }, padding = 1.2) {
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const vfov = THREE.MathUtils.degToRad(camera.fov)
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect)
  const dist = (sphere.radius * padding) / Math.sin(Math.min(vfov, hfov) / 2)
  return { pos: dir.clone().normalize().multiplyScalar(dist).add(sphere.center), target: sphere.center.clone() }
}

/** The box round what is shown under `root`: hidden objects, and everything under them, are left out. */
export function shownBounds(root: THREE.Object3D) {
  const out = new THREE.Box3()
  const b = new THREE.Box3()
  root.updateWorldMatrix(true, true)
  root.traverseVisible((o) => {
    const own = o as THREE.Object3D & { geometry?: THREE.BufferGeometry; boundingBox?: THREE.Box3 | null; computeBoundingBox?: () => void }
    if (!own.geometry) return
    // Instanced and skinned meshes keep a box of their own (every instance, the pose); the rest use their geometry's.
    if (own.computeBoundingBox && "boundingBox" in own) {
      own.computeBoundingBox()
      b.copy(own.boundingBox!)
    } else {
      if (!own.geometry.boundingBox) own.geometry.computeBoundingBox()
      b.copy(own.geometry.boundingBox!)
    }
    if (!b.isEmpty()) out.union(b.applyMatrix4(o.matrixWorld))
  })
  return out
}

/**
 * Dispose geometries and drop HTML labels under `root`. Materials belong to the
 * kit and are shared, so they are left alone. CSS2D label elements are removed
 * explicitly: three only removes them when the label itself is detached.
 */
export function disposeObject(root: THREE.Object3D) {
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined
    if (g && !g.userData.shared) g.dispose()
    if (o instanceof CSS2DObject) o.element.remove()
  })
}
