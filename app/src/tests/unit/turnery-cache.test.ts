import { mkdir, mkdtemp, readdir, rm, stat, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { describe, expect, it, vi } from "vitest"
import { SourceScan, gather } from "@/desktop/core/sources"
import { memFiles } from "@/desktop/core/mem-files"
import { ComponentCache, ComponentPool, componentCost, sourceKey, workerLimit } from "../../../../desktop/src/engine/component-pool"
import { AssemblyCache, assemblyKey } from "../../../../desktop/src/engine/assembly-cache"
import { placementKeys, unchangedPairs, RecentDisplays } from "../../../../desktop/src/engine/display-cache"
import type { Slot } from "@/desktop/core/thread-kernel"
import type { Tree } from "@/studio/dsl"
import type { DisplayData } from "@/studio/kernel/build"
import { DAY_MS, trimCacheRoot } from "../../../../desktop/src/engine/cache-trim"

describe("component scheduling", () => {
  it("leaves a core for the view and caps each burst by memory", () => {
    expect(workerLimit(1, 8192, 4096)).toBe(1)
    expect(workerLimit(4, 8192, 4096)).toBe(3)
    expect(workerLimit(12, 8192, 4096)).toBe(4)
    expect(workerLimit(12, 16384, 8192)).toBe(6)
    expect(workerLimit(12, 32768, 16384)).toBe(8)
    expect(workerLimit(12, 32768, 16384, 0.1)).toBe(4)
    expect(workerLimit(12, 32768, 1280)).toBe(3)
    expect(workerLimit(12, 32768, 128)).toBe(1)
  })

  it("ranks nested arrays by resolved counts and leaves invalid inputs to the kernel", () => {
    const tree: Tree = {
      params: { pairs: 12, blades: "2*pairs" },
      features: [
        { id: "hole", op: "hole", on: { plane: "XY" }, at: [[10, 0]], d: 1 },
        { id: "array", op: "circular_pattern", axis: "Z", features: ["hole"], count: "blades" },
        { id: "repeat", op: "circular_pattern", axis: "Z", features: ["array"], count: 3 },
      ],
    }
    expect(componentCost({ file: "rotor", tree })).toBe(1 + 24 + 72)
    expect(componentCost({ file: "rotor", tree: { ...tree, params: {} } })).toBe(1 + 4 + 12)
  })

  it("compiles equal sources once while preserving both paths and progress", async () => {
    const src = 'import {parentPort} from "node:worker_threads"; parentPort.on("message", ({id}) => parentPort.postMessage({id, ok:true, result:{parts:[],failed:0}}))'
    const pool = new ComponentPool(new URL("data:text/javascript," + encodeURIComponent(src)))
    try {
      const tree = { params: {}, features: [] }
      const step = vi.fn()
      const output = await pool.prepare([{ file: "a", tree }, { file: "b", tree }], step)
      expect(output.map(o => o.file)).toEqual(["a", "b"])
      expect(output[0].compiled).toBeDefined()
      expect(output[1].compiled).toBe(output[0].compiled)
      expect(step.mock.calls).toEqual([[1, 2, "a"], [2, 2, "b"]])
      const stale = pool.prepare([{ file: "c", tree }], step)
      pool.abort()
      expect((await stale)[0].compiled).toBeUndefined()
      expect(step).toHaveBeenCalledTimes(2)
    } finally {
      await pool.dispose()
    }
  })
})

describe("desktop content caches", () => {
  it("promotes a dependency probe without reading a shared STEP or JSON twice", async () => {
    const { files } = memFiles()
    const part = { params: {}, features: [{ id: "c", op: "component", file: "board.step" }] }
    await files.write("/p/module.turnery-asm.json", JSON.stringify(part))
    await files.write("/p/board.step", "vendor")
    const bytes = vi.spyOn(files, "readBytes")
    const text = vi.spyOn(files, "read")
    const top = { params: {}, features: [{ id: "m", op: "component", file: "module.turnery-asm.json" }, { id: "b", op: "component", file: "board.step" }] } as Tree
    const scan = new SourceScan()
    const probe = await gather(files, "/p/top.turnery-asm.json", top, [], false, scan)
    expect(bytes).not.toHaveBeenCalled()
    await scan.hydrate()
    expect(bytes).toHaveBeenCalledTimes(1)
    expect(text).toHaveBeenCalledTimes(1)
    expect(probe.components[0].components?.[0].bytes).toBe(probe.components[1].bytes)
    expect(probe).toEqual(await gather(files, "/p/top.turnery-asm.json", top))
  })

  it("ignores unused shared parameters but tracks nested expressions, mate order and moved pairs", () => {
    const source = { file: "part", tree: { params: { w: 2, h: 3 }, features: [{ op: "extrude", id: "solid", sketch: "s", distance: "w * 2" }] } as Tree }
    const key = sourceKey(source)
    source.tree.params.h = 4
    expect(sourceKey({ ...source, compiled: { parts: [], failed: 0 } })).toBe(key)
    source.tree.params.w = 5
    expect(sourceKey(source)).not.toBe(key)
    const tree = { params: { x: 10 }, features: ["a", "b", "c", "d"].map(id => ({ id, op: "component", file: "part", at: [id === "c" ? "x" : 0, 0, 0], ...(id === "d" ? { mates: [{}] } : {}) })) } as Tree
    const slot: Slot = { context: null, assets: [], components: [source], lastTree: tree }
    const display = { parts: tree.features.map(f => ({ name: f.id, component: f.id })) } as DisplayData
    const keys = placementKeys(tree, slot, display)
    const pairs = ["b", "c", "d"].map(b => ({ feature: b, a: "a", b, volume: 1 }))
    expect(unchangedPairs({ keys, pairs }, keys)).toEqual(pairs)
    const moved = placementKeys({ ...tree, params: { x: 20 } }, slot, display)
    expect(unchangedPairs({ keys, pairs }, moved)).toEqual([pairs[0]])
    expect(unchangedPairs({ keys, pairs }, placementKeys(tree, { ...slot, components: [] }, display))).toEqual([])
  })

  it("never promotes a different kernel or a previous tree to an interactive frame", () => {
    const slot: Slot = { context: null, assets: [], components: [], lastTree: { params: {}, features: [] } }
    const frame = { groups: [], edgeGroups: [], mesh: { vertices: new Float32Array(3), normals: new Float32Array(3), triangles: new Uint32Array(3) } } as unknown as DisplayData
    const cache = new RecentDisplays(40)
    cache.put("a", slot, frame)
    expect(cache.get("a", slot)).toBe(frame)
    expect(cache.get("a", { ...slot })).toBeNull()
    slot.lastTree = { params: {}, features: [] }
    expect(cache.get("a", slot)).toBeNull()
    expect(cache.get("a")).toBe(frame)
    cache.put("b", slot, frame)
    expect(cache.get("a")).toBeNull()
  })

  it("disables caching when a worker build cannot be fingerprinted without rejecting at startup", async () => {
    const pool = new ComponentPool(new URL("file:///does-not-exist/turnery-kernel.mjs"))
    expect(await pool.directory).toBeNull()
    expect(await pool.prepare([], () => {})).toEqual([])
    await pool.dispose()
  })

  it("invalidates geometry for params, nested dependencies, STEP bytes and placements, ignoring derived compiled data", () => {
    const source = { file: "part.turnery.json", tree: { params: { L: 10 }, features: [{ at: [0, 0, 0] }] }, components: [{ tree: { params: { D: 2 } }, bytes: new Uint8Array([1, 2]) }] }
    const key = assemblyKey(source)
    expect(assemblyKey({ ...source, compiled: { parts: [], failed: 0 } })).toBe(key)
    for (const mutate of [
      (s: typeof source) => { s.tree.params.L = 11 },
      (s: typeof source) => { s.tree.features[0].at[0] = 1 },
      (s: typeof source) => { s.components[0].tree.params.D = 3 },
      (s: typeof source) => { s.components[0].bytes[1] = 3 },
    ]) {
      const changed = structuredClone(source)
      mutate(changed)
      expect(assemblyKey(changed)).not.toBe(key)
    }
  })

  it("matches edited and reopened trees regardless of object field order, without reordering arrays", () => {
    const features = [{ id: "a" }, { id: "b" }]
    const params = { width: 18 }
    const paramNotes = { width: "width in mm" }
    const key = assemblyKey([{ params, paramNotes, features }])
    expect(assemblyKey([{ params, features, paramNotes }])).toBe(key)
    expect(assemblyKey([{ params, features: [...features].reverse(), paramNotes }])).not.toBe(key)
  })

  it("keys a vendor's STEP by a hash of its bytes, not by spelling them out", () => {
    // 16 MB, the size of a display board's model: as JSON it was 16 million entries, seconds per key.
    const bytes = new Uint8Array(16 * 1024 * 1024).map((_, i) => i * 7)
    const source = { file: "board.step", bytes }
    const started = performance.now()
    const key = sourceKey(source)
    expect(performance.now() - started).toBeLessThan(1000)
    expect(assemblyKey([source])).toBe(assemblyKey([{ file: "board.step", bytes: bytes.slice() }]))
    const changed = bytes.slice()
    changed[changed.length - 1] ^= 1
    expect(sourceKey({ file: "board.step", bytes: changed })).not.toBe(key)
    // The same bytes as another kind of array (a mesh) are another thing.
    expect(assemblyKey([{ data: new Float32Array(bytes.buffer, 0, 4) }])).not.toBe(assemblyKey([{ data: new Uint32Array(bytes.buffer, 0, 4) }]))
  })

  it("keeps a part's key when only the folder it sits in changes (a move rewrites the path, not the part)", () => {
    const tree = { params: { L: 10 }, features: [] }
    const key = sourceKey({ file: "parts/case.turnery.json", tree })
    expect(sourceKey({ file: "archive/case.turnery.json", tree })).toBe(key)
    expect(sourceKey({ file: "parts/case.turnery.json", tree: { ...tree, params: { L: 11 } } })).not.toBe(key)
    const nested = (file: string) => ({ file: "sub.turnery-asm.json", components: [{ file, tree }] })
    expect(sourceKey(nested("parts/case.turnery.json"))).toBe(sourceKey(nested("electronics/case.turnery.json")))
  })

  it("retains user parameters named compiled while stripping native payloads on nested sources", () => {
    const source = { file: "part.turnery.json", tree: { params: { compiled: 10 }, features: [] }, compiled: { parts: [], failed: 0 } }
    const changed = { ...source, tree: { ...source.tree, params: { compiled: 20 } } }
    expect(sourceKey(source)).not.toBe(sourceKey(changed))
    expect(assemblyKey([source])).not.toBe(assemblyKey([changed]))
    const nested = { file: "assembly.turnery-asm.json", components: [source] }
    expect(sourceKey(nested)).not.toBe(sourceKey({ ...nested, components: [changed] }))
    expect(assemblyKey(nested)).toBe(assemblyKey({ ...nested, components: [{ ...source, compiled: { parts: [{ name: null, brep: "different derived payload" }], failed: 0 } }] }))
  })

  it("round-trips native data and typed previews; corruption becomes a cache miss", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "turnery-cache-test-"))
    try {
      const key = "a".repeat(64)
      const cache = new ComponentCache(dir)
      const native = { parts: [{ name: null, brep: "native data" }], failed: 0 }
      await cache.put(key, native)
      expect(await cache.get(key)).toEqual(native)
      await writeFile(path.join(dir, `${key}.json`), '{"data":"truncated"}')
      expect(await cache.get(key)).toBeNull()
      const preview = new AssemblyCache(dir)
      const data = { display: { index: 0, mesh: { vertices: new Float32Array([1, 2, 3]), normals: new Float32Array([0, 0, 1]), triangles: new Uint32Array([0]) }, groups: [], edges: null, edgeGroups: [], sketch: null, bbox: null, threads: [] }, interferences: [] }
      await preview.put(key, data)
      expect(await preview.get(key)).toEqual(data)
      await writeFile(path.join(dir, `${key}.json`), "broken")
      expect(await preview.get(key)).toBeNull()
      expect((await readdir(dir)).some((f) => f.endsWith(".tmp"))).toBe(false)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

describe("cache folders across builds", () => {
  const NOW = Date.UTC(2026, 10, 25)
  /** A file of `size` bytes last used `ago` ms before NOW. */
  const entry = async (file: string, ago: number, size = 100) => {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, Buffer.alloc(size))
    const at = new Date(NOW - ago)
    await utimes(file, at, at)
  }
  const exists = (file: string) => stat(file).then(() => true, () => false)
  const withRoot = async (fn: (root: string) => Promise<void>) => {
    const root = await mkdtemp(path.join(tmpdir(), "turnery-trim-"))
    try { await fn(root) } finally { await rm(root, { recursive: true, force: true }) }
  }

  it("clears what an update left behind: other builds' entries unused for two weeks, and their folders", () =>
    withRoot(async (root) => {
      const at = (...p: string[]) => path.join(root, ...p)
      await entry(at("old", "a.json"), 20 * DAY_MS)
      await entry(at("old", "assemblies", "b.json"), 20 * DAY_MS)
      await entry(at("older", "x.json"), 30 * DAY_MS)
      await entry(at("older", "x.json.123.tmp"), 2 * 3_600_000)
      await entry(at("recent", "c.json"), 1 * DAY_MS)
      // This build's entries never go stale, and its folders stay even when empty (it may be writing there).
      await entry(at("cur", "e.json"), 40 * DAY_MS)
      await entry(at("cur", "e.json.456.tmp"), 60_000)
      await mkdir(at("cur", "assemblies"))
      await writeFile(at("notes.txt"), "not a build")
      await trimCacheRoot(root, "cur", { bytes: Infinity, files: 100, staleMs: 14 * DAY_MS }, NOW)
      expect((await readdir(root)).sort()).toEqual(["cur", "notes.txt", "recent"])
      expect(await exists(at("recent", "c.json"))).toBe(true)
      expect(await exists(at("cur", "e.json"))).toBe(true)
      expect(await exists(at("cur", "e.json.456.tmp"))).toBe(true)
      expect(await exists(at("cur", "assemblies"))).toBe(true)
    }))

  it("keeps every build's folder together under the limits, the least recently used going first", () =>
    withRoot(async (root) => {
      const at = (...p: string[]) => path.join(root, ...p)
      await entry(at("cur", "f.json"), 0)
      await entry(at("other", "c.json"), 1 * DAY_MS)
      await entry(at("cur", "assemblies", "d.json"), 2 * DAY_MS)
      await entry(at("third", "e.json"), 3 * DAY_MS)
      // Room for 250 bytes: the two used last stay, whichever build they belong to.
      await trimCacheRoot(root, "cur", { bytes: 250, files: 100 }, NOW)
      expect(await exists(at("cur", "f.json"))).toBe(true)
      expect(await exists(at("other", "c.json"))).toBe(true)
      expect(await exists(at("cur", "assemblies", "d.json"))).toBe(false)
      expect(await exists(at("cur", "assemblies"))).toBe(true)
      expect(await exists(at("third"))).toBe(false)
      await trimCacheRoot(root, "cur", { bytes: Infinity, files: 1 }, NOW)
      expect((await readdir(root)).sort()).toEqual(["cur"])
      expect(await exists(at("cur", "f.json"))).toBe(true)
      // No root yet: nothing to do, and no error.
      await trimCacheRoot(at("missing"), "cur", { bytes: 0, files: 0 }, NOW)
    }))

  it("counts reading an entry as using it", () =>
    withRoot(async (root) => {
      const key = "b".repeat(64)
      const file = path.join(root, `${key}.json`)
      const components = new ComponentCache(root)
      await components.put(key, { parts: [{ name: null, brep: "native data" }], failed: 0 })
      const previews = new AssemblyCache(path.join(root, "assemblies"))
      const mesh = { vertices: new Float32Array([1, 2, 3]), normals: new Float32Array([0, 0, 1]), triangles: new Uint32Array([0]) }
      await previews.put(key, { display: { index: 0, mesh, groups: [], edges: null, edgeGroups: [], sketch: null, bbox: null, threads: [] } as never, interferences: [] })
      const preview = path.join(root, "assemblies", `${key}.json`)
      for (const f of [file, preview]) await utimes(f, new Date(NOW - 30 * DAY_MS), new Date(NOW - 30 * DAY_MS))
      expect(await components.get(key)).not.toBeNull()
      expect(await previews.get(key)).not.toBeNull()
      // The touch is fire-and-forget.
      await new Promise((r) => setTimeout(r, 50))
      for (const f of [file, preview]) expect(Date.now() - (await stat(f)).mtimeMs).toBeLessThan(60_000)
    }))

  it("trims the other builds' folders after preparing an assembly", () =>
    withRoot(async (dir) => {
      await mkdir(path.join(dir, "dist"))
      await mkdir(path.join(dir, "vendor", "opencascade"), { recursive: true })
      await writeFile(path.join(dir, "dist", "kernel.mjs"), "// a build")
      await writeFile(path.join(dir, "vendor", "opencascade", "replicad_single.wasm"), "wasm")
      const root = path.join(dir, "cache", "components")
      await entry(path.join(root, "an-old-build", "a.json"), 30 * DAY_MS)
      await entry(path.join(root, "an-old-build", "assemblies", "b.json"), 30 * DAY_MS)
      const pool = new ComponentPool(pathToFileURL(path.join(dir, "dist", "kernel.mjs")), root)
      try {
        const own = await pool.directory
        expect(path.dirname(own!)).toBe(root)
        expect(await pool.prepare([], () => {})).toEqual([])
        // Started by prepare without waiting; the same run is handed back here.
        await pool.trimAll()
        expect(await readdir(root)).toEqual([])
      } finally { await pool.dispose() }
    }))
})
