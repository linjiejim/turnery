import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { frameCamera, visibleBox } from "./framing"
import { MaterialKit } from "./materials"
import { readSceneTokens } from "./tokens"
import { disposeObject } from "./viewer"

/**
 * One offscreen renderer that draws many small pictures: gallery thumbnails
 * and the atlas cards' hover animations. Browsers cap live WebGL contexts
 * (~16), so a grid of cards must not each own a canvas.
 */
export class Snapshotter {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.5, 5000)
  kit: MaterialKit
  private pmrem: THREE.PMREMGenerator
  private env: THREE.WebGLRenderTarget
  private holder = new THREE.Group()

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.pmrem = new THREE.PMREMGenerator(this.renderer)
    this.env = this.pmrem.fromScene(new RoomEnvironment(), 0.04)
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.55
    this.camera.up.set(0, 0, 1)
    const key = new THREE.DirectionalLight(undefined, 1.6)
    key.position.set(-1.2, 2.2, 3)
    const fill = new THREE.DirectionalLight(undefined, 0.45)
    fill.position.set(2, -1, 1.5)
    this.camera.add(key, fill)
    const hemi = new THREE.HemisphereLight(undefined, undefined, 0.55)
    hemi.groundColor.setScalar(0.5)
    this.scene.add(this.camera, hemi, this.holder)
    this.kit = new MaterialKit(readSceneTokens())
  }

  refreshTheme() {
    this.kit.applyTokens(readSceneTokens())
  }

  /**
   * Draw `object` into a 2D canvas context (CSS size w × h). The object is
   * framed by `box` (or its own bounds) from direction `dir`.
   */
  draw(ctx: CanvasRenderingContext2D, object: THREE.Object3D, opts: { w: number; h: number; dir?: THREE.Vector3; box?: THREE.Box3; padding?: number }) {
    const { w, h } = opts
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.holder.add(object)
    // The clipping planes go around the whole object even when `box` frames only part of it:
    // the rest is still in the picture, in front of and behind the part.
    // Only what is shown: a hidden part doesn't widen the picture (nothing shown: the whole object).
    const shown = visibleBox(object)
    const own = shown.isEmpty() ? new THREE.Box3().setFromObject(object) : shown
    frameCamera(this.camera, opts.box ?? own, opts.dir ?? new THREE.Vector3(1, -1.1, 0.85), opts.padding ?? 1.15, own)
    this.renderer.render(this.scene, this.camera)
    this.holder.remove(object)
    const c = ctx.canvas
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(this.renderer.domElement, 0, 0, c.width, c.height)
  }

  /**
   * Draw `object` as `camera` sees it (a copy of a view's camera, perspective or orthographic) into a
   * new canvas of `w` × `h` pixels, background left transparent. The lights ride with the camera as
   * they do in the view.
   */
  drawFrom(object: THREE.Object3D, camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, w: number, h: number): HTMLCanvasElement {
    const ratio = this.renderer.getPixelRatio()
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(w, h, false)
    this.kit.setResolution(w, h)
    this.camera.position.copy(camera.position)
    this.camera.quaternion.copy(camera.quaternion)
    this.camera.updateMatrixWorld()
    camera.updateMatrixWorld()
    this.holder.add(object)
    try {
      this.renderer.render(this.scene, camera)
      const out = document.createElement("canvas")
      out.width = w
      out.height = h
      out.getContext("2d")!.drawImage(this.renderer.domElement, 0, 0, w, h)
      return out
    } finally {
      this.holder.remove(object)
      // Small first: restoring the ratio resizes the canvas, and at the picture's size that would be huge.
      this.renderer.setSize(1, 1, false)
      this.renderer.setPixelRatio(ratio)
    }
  }

  /** Render once to a data URL (static thumbnails). Disposes the object. */
  shot(object: THREE.Object3D, opts: { w: number; h: number; dir?: THREE.Vector3; box?: THREE.Box3; padding?: number }) {
    const dpr = Math.min(window.devicePixelRatio, 2)
    const canvas = document.createElement("canvas")
    canvas.width = opts.w * dpr
    canvas.height = opts.h * dpr
    this.draw(canvas.getContext("2d")!, object, opts)
    disposeObject(object)
    return canvas.toDataURL("image/png")
  }

  dispose() {
    this.kit.dispose()
    this.env.dispose()
    this.pmrem.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

let shared: Snapshotter | null = null
let users = 0

/** Ref-counted shared instance. */
export function acquireSnapshotter() {
  shared ??= new Snapshotter()
  users++
  return shared
}

export function releaseSnapshotter() {
  users--
  if (users <= 0 && shared) {
    shared.dispose()
    shared = null
    users = 0
  }
}
