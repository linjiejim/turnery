// Reproducible WebGL test. Build before editing viewer code, render that same bundle later.
// node desktop/scripts/bench-depth.mjs <run dir> build|render [assembly preview]
import { createRequire } from "node:module"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { gunzipSync } from "node:zlib"
import path from "node:path"
import { fileURLToPath } from "node:url"
const app = fileURLToPath(new URL("../../app", import.meta.url))
const require = createRequire(path.join(app, "package.json"))
const dir = path.resolve(process.argv[2])
const bundle = path.join(dir, "viewer.js")
await mkdir(dir, { recursive: true })
if (process.argv[3] === "build") {
  await require("esbuild").build({
    absWorkingDir: app,
    stdin: {
      contents: 'export {Viewer} from "./src/three/viewer"; export {modelObject} from "./src/studio/scene"; export * as T from "three"',
      resolveDir: app,
    },
    bundle: true,
    tsconfig: "tsconfig.app.json",
    outfile: bundle,
    globalName: "cad",
  })
  process.exit(0)
}
// Reuse the exact saved triangles on both sides, regardless of which build
// wrote them. The browser receives the same typed-array representation.
async function preview(file) {
  const raw = gunzipSync((await readFile(file)).subarray(64))
  if (raw.toString("ascii", 0, 4) !== "TRP2") return raw.toString()
  const start = 8 + raw.readUInt32LE(4)
  const decoded = JSON.parse(raw.toString("utf8", 8, start), (_, v) => {
    if (v?.array !== "u32" && v?.array !== "f32") return v
    return { array: v.array, data: raw.toString("base64", start + v.offset, start + v.offset + 4 * v.length) }
  })
  return JSON.stringify(decoded)
}
const browser = await require("playwright").chromium.launch({ args: ["--enable-unsafe-swiftshader"] })
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await page.setContent('<style>body{margin:0}#scene{width:640px;height:480px}</style><div id="scene"></div>')
  await page.addStyleTag({ path: path.join(app, "src/styles/turnery-theme.css") })
  await page.addScriptTag({ path: bundle })
  const assembly = process.argv[4] && await preview(process.argv[4])
  const details = await page.evaluate((json) => {
    const { Viewer, T, modelObject } = cad
    const v = (window.v = new Viewer(document.querySelector("#scene"), { grid: false, interactive: false }))
    if (json) {
      const { display } = JSON.parse(json, (_, x) => {
        if (!x || !["f32", "u32"].includes(x.array)) return x
        const a = Uint8Array.from(atob(x.data), (c) => c.charCodeAt(0))
        return x.array === "u32" ? new Uint32Array(a.buffer) : new Float32Array(a.buffer)
      })
      v.setContent(modelObject(display, v.kit, { status: false }))
    } else {
      // 0.10 mm top skin + 0.15 mm air. Any red inside its footprint is a depth error.
      const plate = (z, h, mat) => {
        const obj = new T.Mesh(new T.BoxGeometry(350, 220, h), mat)
        obj.position.z = z - h / 2
        return obj
      }
      const front = plate(0.25, 0.1, v.kit.forLook({ color: "#2982bf" }).surface)
      const back = plate(0, 2, v.kit.forLook({ color: "#df3c24" }).surface)
      const group = new T.Group()
      group.name = "studio-model"
      group.add(front, back)
      v.setContent(group)
    }
    const center = new T.Box3().setFromObject(v.content).getCenter(new T.Vector3())
    const gl = v.renderer.getContext()
    const ext = gl.getExtension("WEBGL_debug_renderer_info")
    window.draw = (i) => {
      const f = i / 60
      const p = json
        ? new T.Vector3(1 + 0.16 * f, -1.1, 0.68).normalize().multiplyScalar(650 + 650 * f)
        : new T.Vector3(0.23 + 0.025 * f, -0.15, 1).normalize().multiplyScalar(1750 + 650 * f)
      v.camera.position.copy(p.add(center))
      v.controls.target.copy(center)
      v.camera.lookAt(center)
      v.renderNow()
    }
    return { renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), bits: gl.getParameter(gl.DEPTH_BITS) }
  }, assembly)
  await page.waitForTimeout(300)
  const frames = []
  for (let i = 0; i <= 60; i++) {
    const { png, ...frame } = await page.evaluate((i) => {
      window.draw(i)
      const c = window.v.renderer.domElement
      const region = document.createElement("canvas").getContext("2d")
      region.drawImage(c, 296, 219, 48, 42, 0, 0, 48, 42)
      const a = region.getImageData(0, 0, 48, 42).data
      let red = 0,
        blue = 0
      for (let k = 0; k < a.length; k += 4) {
        if (a[k] > a[k + 2] + 20) red++
        if (a[k + 2] > a[k] + 20) blue++
      }
      return { red, blue, near: window.v.camera.near, png: c.toDataURL().split(",")[1] }
    }, i)
    await writeFile(path.join(dir, String(i).padStart(3, "0") + ".png"), Buffer.from(png, "base64"))
    frames.push(frame)
  }
  const fps = await page.evaluate(async () => {
    const times = []
    for (let i = 0; i <= 60; i++) {
      await new Promise(requestAnimationFrame)
      window.draw(i)
      times.push(performance.now())
    }
    return 60000 / (times.at(-1) - times[0])
  })
  const result = { ...details, fps, frames, sample: assembly ? "assembly" : "plates", region: [296, 219, 48, 42] }
  await writeFile(path.join(dir, "depth.json"), JSON.stringify(result))
  console.log({ ...details, fps, red: frames.reduce((n, f) => n + f.red, 0), blue: frames.reduce((n, f) => n + f.blue, 0) })
} finally {
  await browser.close()
}
