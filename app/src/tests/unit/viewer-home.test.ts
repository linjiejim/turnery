import * as THREE from "three"
import { expect, it, vi } from "vitest"
import { Tweens } from "@/three/tween"
import { framing, shownBounds, VIEW_DIRS, Viewer } from "@/three/viewer"

const cube = (size: number, at: [number, number, number]) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size))
  m.position.set(...at)
  return m
}

it("bounds only what is shown: hidden objects and everything under them left out, moves applied", () => {
  const root = new THREE.Group()
  root.add(cube(10, [100, 0, 0]))
  const hidden = cube(10, [-500, 0, 0])
  hidden.visible = false
  const hiddenGroup = new THREE.Group()
  hiddenGroup.visible = false
  hiddenGroup.add(cube(10, [0, 500, 0]))
  const moved = new THREE.Group()
  moved.position.set(0, 0, 40)
  moved.add(cube(10, [100, 0, 0]))
  root.add(hidden, hiddenGroup, moved)
  const box = shownBounds(root)
  expect(box.min.toArray()).toEqual([95, -5, -5])
  expect(box.max.toArray()).toEqual([105, 5, 45])
  expect(shownBounds(new THREE.Group()).isEmpty()).toBe(true)
})

it("frames a box from its centre: the camera looks at the middle of it, from the direction asked", () => {
  const box = new THREE.Box3(new THREE.Vector3(80, 20, 0), new THREE.Vector3(120, 60, 10))
  const { pos, target } = framing(box, VIEW_DIRS.iso, { fov: 28, aspect: 1.5 })
  expect(target.toArray()).toEqual([100, 40, 5])
  const dir = pos.clone().sub(target).normalize()
  expect(dir.distanceTo(VIEW_DIRS.iso)).toBeLessThan(1e-9)
  // Twice the size, twice as far back.
  const big = framing(new THREE.Box3(box.min.clone().multiplyScalar(2), box.max.clone().multiplyScalar(2)), VIEW_DIRS.iso, { fov: 28, aspect: 1.5 })
  expect(big.pos.distanceTo(big.target) / pos.distanceTo(target)).toBeCloseTo(2)
})

/** A viewer without a canvas: only what the home button's move reads. */
function fakeViewer() {
  const v = Object.create(Viewer.prototype) as Viewer
  Object.assign(v, { content: new THREE.Group(), homeBox: null })
  const fit = vi.spyOn(v, "fit").mockResolvedValue(undefined)
  const setView = vi.spyOn(v, "setView").mockResolvedValue(undefined)
  return { v, fit, setView }
}

it("home: the isometric view, centred on and framing what is shown, however the view was panned", () => {
  const { v, fit, setView } = fakeViewer()
  v.content.add(cube(10, [100, 0, 0]))
  void v.home()
  expect(setView).not.toHaveBeenCalled()
  const [box, opts] = fit.mock.calls[0]
  expect((box as THREE.Box3).getCenter(new THREE.Vector3()).toArray()).toEqual([100, 0, 0])
  expect(opts).toMatchObject({ view: "iso" })
})

it("home: a page's own idea of what is shown wins; with nothing shown, back to the world origin", () => {
  const { v, fit } = fakeViewer()
  v.content.add(cube(10, [100, 0, 0]))
  const own = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(2, 2, 2))
  const undo = v.setHome(() => own)
  void v.home()
  expect(fit.mock.calls[0][0]).toBe(own)
  // Once the page lets go, back to what is shown.
  undo()
  void v.home()
  expect((fit.mock.calls[1][0] as THREE.Box3).getCenter(new THREE.Vector3()).toArray()).toEqual([100, 0, 0])

  const empty = fakeViewer()
  void empty.v.home({ animate: false })
  expect(empty.fit).not.toHaveBeenCalled()
  const [view, opts] = empty.setView.mock.calls[0]
  expect(view).toBe("iso")
  expect(opts?.target?.toArray()).toEqual([0, 0, 0])
  expect(opts?.animate).toBe(false)
})

/** A viewer whose camera really moves (no canvas): panned off to the side, the camera's own tweens run by hand. */
function pannedViewer() {
  const v = Object.create(Viewer.prototype) as Viewer
  const camera = new THREE.PerspectiveCamera(28, 1.5, 0.5, 20000)
  camera.up.set(0, 0, 1)
  camera.position.set(500, -300, 250)
  Object.assign(v, {
    content: new THREE.Group(),
    homeBox: null,
    camera,
    controls: { target: new THREE.Vector3(200, 40, 0) },
    tweens: new Tweens(),
    yieldsToUser: false,
    held: false,
    userDepth: 0,
    wanted: null,
    holdListeners: new Set(),
    invalidate: () => {},
  })
  v.content.add(cube(10, [100, 0, 0]))
  const settle = () => v.tweens.tick(performance.now() + 60_000)
  return { v, settle }
}

const looksFrom = (v: Viewer) => v.camera.position.clone().sub(v.controls.target).normalize()

it("home: the camera ends up turning about the middle of the model, looking from the isometric corner", () => {
  const { v, settle } = pannedViewer()
  void v.home()
  settle()
  expect(v.controls.target.distanceTo(new THREE.Vector3(100, 0, 0))).toBeLessThan(1e-6)
  expect(looksFrom(v).distanceTo(VIEW_DIRS.iso)).toBeLessThan(1e-6)
})

it("home on a page that frames its own steps: the first click goes through, and the camera is the person's", () => {
  const { v, settle } = pannedViewer()
  v.yieldToUser()
  void v.byUser(() => v.home())
  settle()
  expect(v.held).toBe(true)
  expect(v.controls.target.distanceTo(new THREE.Vector3(100, 0, 0))).toBeLessThan(1e-6)
})
