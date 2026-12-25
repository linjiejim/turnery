import * as THREE from "three"
import { edgeLine, edges } from "@/three/build"
import type { MaterialKit } from "@/three/materials"

/**
 * A cutting tool for the CNC lessons, standing on its tip at the origin, its axis along +Z: an end mill
 * (flat), a ball-end mill or a drill (118° point), held by a tool holder `out` above the tip (none with `holder: 0`). `bend` pushes the
 * tip aside the way a cantilever bends under a load at its end (drawn, not to scale).
 */
export type ToolKind = "flat" | "ball" | "drill"
/** Materials of its own, for a tool that stays whole while a section cuts the part open. */
export type ToolMats = { body: THREE.MeshStandardMaterial; holder: THREE.MeshStandardMaterial; line: THREE.LineBasicMaterial }
export type ToolSpec = { kind?: ToolKind; d: number; out: number; bend?: THREE.Vector2; holder?: number; mats?: ToolMats }

export const toolMats = (): ToolMats => ({
  body: new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.85 }),
  holder: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 }),
  line: new THREE.LineBasicMaterial(),
})
/** In the theme's colours, as the kit has them now. */
export function tintTool(m: ToolMats, kit: MaterialKit) {
  m.body.color.copy(kit.metal.color)
  m.holder.color.copy(kit.modelDark.color)
  m.line.color.copy(kit.edge.color)
}

/** The cone of a drill's 118° point: its height for a diameter. */
export const drillPoint = (d: number) => d / 2 / Math.tan((59 * Math.PI) / 180)

export function tool(kit: MaterialKit, { kind = "flat", d, out, bend, holder = Math.max(d * 1.1, 9), mats }: ToolSpec): THREE.Group {
  const g = new THREE.Group()
  const r = d / 2
  const n = 24
  const profile: THREE.Vector2[] = []
  if (kind === "ball") for (let i = 0; i <= 10; i++) profile.push(new THREE.Vector2(r * Math.sin((Math.PI / 2) * (i / 10)), r - r * Math.cos((Math.PI / 2) * (i / 10))))
  else if (kind === "drill") profile.push(new THREE.Vector2(0, 0), new THREE.Vector2(r, drillPoint(d)))
  else profile.push(new THREE.Vector2(0, 0), new THREE.Vector2(r, 0))
  const z0 = profile[profile.length - 1].y
  for (let i = 1; i <= n; i++) profile.push(new THREE.Vector2(r, z0 + ((out - z0) * i) / n))
  if (!holder) profile.push(new THREE.Vector2(0, out))
  const off = (z: number) => {
    const u = Math.max(0, Math.min(1, (out - z) / out))
    return (3 * u * u - u * u * u) / 2
  }
  const shift = (p: THREE.Vector3) => (bend ? p.set(p.x + bend.x * off(p.z), p.y + bend.y * off(p.z), p.z) : p)
  const body = new THREE.LatheGeometry(profile, 40)
  body.rotateX(Math.PI / 2)
  if (bend) {
    const pos = body.getAttribute("position")
    const p = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      shift(p.fromBufferAttribute(pos, i))
      pos.setXYZ(i, p.x, p.y, p.z)
    }
  }
  body.computeVertexNormals()
  g.add(new THREE.Mesh(body, mats?.body ?? kit.metal))
  // The flutes: two (a drill) or three helices up the cutting length, as lines.
  const flute = Math.min(out * 0.8, d * (kind === "drill" ? 8 : 3.5))
  const starts = kind === "drill" ? 2 : 3
  for (let s = 0; s < starts; s++) {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 48; i++) {
      const z = z0 + ((flute - z0) * i) / 48
      const a = (2 * Math.PI * s) / starts + (z / (d * 3.2)) * 2 * Math.PI
      pts.push(shift(new THREE.Vector3(Math.cos(a) * (r + 0.03), Math.sin(a) * (r + 0.03), z)))
    }
    const helix = edgeLine(pts, kit)
    if (mats) helix.material = mats.line
    g.add(helix)
  }
  if (holder > 0) {
    const hold = new THREE.CylinderGeometry(holder, holder, 14, 40)
    hold.rotateX(Math.PI / 2)
    hold.translate(0, 0, out + 7)
    const m = new THREE.Mesh(hold, mats?.holder ?? kit.modelDark)
    const rim = edges(hold, kit)
    if (mats) rim.material = mats.line
    m.add(rim)
    g.add(m)
  }
  g.traverse((o) => (o.raycast = () => {}))
  return g
}
