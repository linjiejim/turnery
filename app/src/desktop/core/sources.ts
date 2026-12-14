// What a part or an assembly reads besides its own file: the shared parameter
// file (`uses`) and, for an assembly, every component file (recursively),
// with their own shared parameters and STEP imports. The engine gathers them;
// the kernel only ever sees trees and bytes (it never touches the disk).
import { Tree, type Feature } from "../../studio/dsl"
import type { ComponentSource } from "../../studio/kernel/build"
import { z } from "zod"
import { Num } from "../../studio/dsl"
import type { Files } from "./engine"
import { ta } from "../../lib/agent-lang"
import { reservedParamName } from "../../studio/expr"
import { newerFormat, withoutHeader } from "../../studio/format"

export const ASM_EXT = ".turnery-asm.json"
/** Assemblies written before the rename from Arbor. */
export const LEGACY_ASM_EXT = ".arbor-asm.json"
/** The assembly ending a path carries, new or old (null: neither). */
export const asmExtOf = (path: string) => [ASM_EXT, LEGACY_ASM_EXT].find((e) => path.toLowerCase().endsWith(e)) ?? null
export const PARAMS_EXT = ".params.json"
/** Sub-assemblies nest at most this deep. */
export const MAX_DEPTH = 4

/** A shared parameter file: the same shape as a tree's parameter table and notes. */
export const SharedFile = z.object({ params: z.record(z.string(), Num), paramNotes: z.record(z.string(), z.string()).optional() })
export type SharedFile = z.infer<typeof SharedFile>

/** A loaded shared parameter file (or why it couldn't be). `text`: as last read or written, to tell our writes apart. */
export type Shared = { path: string; file: string; params: SharedFile["params"]; notes: Record<string, string>; error?: string; text: string | null }

const dirOf = (p: string) => p.replace(/[\\/][^\\/]*$/, "")

/**
 * A file named in a part (an import, a component, `uses`), relative to the part's folder (or absolute),
 * with `.` and `..` worked out: `parts/../p.params.json` is the same file as `p.params.json`, and the
 * engine tells its own writes apart by path.
 */
export function besides(partPath: string, file: string) {
  const f = file.trim().replace(/\\/g, "/")
  return normalizePath(/^([A-Za-z]:)?\//.test(f) ? f : `${dirOf(partPath).replace(/[\\/]+$/, "")}/${f}`)
}

/** `/a/b/../c/./d` → `/a/c/d` (forward slashes; a leading drive letter or slash kept). */
export function normalizePath(p: string) {
  const s = p.replace(/\\/g, "/")
  const head = s.match(/^([A-Za-z]:)?\//)?.[0] ?? ""
  const out: string[] = []
  for (const seg of s.slice(head.length).split("/")) {
    if (seg === "" || seg === ".") continue
    if (seg === ".." && out.length && out[out.length - 1] !== "..") out.pop()
    else if (seg !== ".." || !head) out.push(seg)
  }
  return head + out.join("/")
}

export async function loadShared(files: Files, partPath: string, uses: string): Promise<Shared> {
  const path = besides(partPath, uses)
  const text = await files.read(path)
  if (text === null) return { path, file: uses, params: {}, notes: {}, error: ta(`共享参数文件 ${uses} 读不到（${path}）`, `Can’t read the shared parameter file ${uses} (${path})`), text }
  try {
    const raw = JSON.parse(text) as unknown
    const newer = newerFormat(raw)
    if (newer) return { path, file: uses, params: {}, notes: {}, error: `${uses}: ${newer}`, text }
    const parsed = SharedFile.safeParse(withoutHeader(raw))
    if (!parsed.success) return { path, file: uses, params: {}, notes: {}, error: ta(`共享参数文件 ${uses} 格式不对：要写成 { "params": { … }, "paramNotes": { … } }`, `The shared parameter file ${uses} has the wrong format: write it as { "params": { … }, "paramNotes": { … } }`), text }
    return { path, file: uses, params: parsed.data.params, notes: parsed.data.paramNotes ?? {}, text }
  } catch (e) {
    return { path, file: uses, params: {}, notes: {}, error: ta(`共享参数文件 ${uses} 不是合法的 JSON：${(e as Error).message}`, `The shared parameter file ${uses} is not valid JSON: ${(e as Error).message}`), text }
  }
}

/** The tree the kernel builds: shared parameters win over the part's own of the same name. */
export function effectiveTree(tree: Tree, shared: Shared | null): Tree {
  if (!shared || shared.error) return tree
  return { ...tree, params: { ...tree.params, ...shared.params }, paramNotes: { ...(tree.paramNotes ?? {}), ...shared.notes } }
}

/** Own parameters a shared file overrides (named in a warning). */
export function shadowed(tree: Tree, shared: Shared | null) {
  return shared && !shared.error ? Object.keys(tree.params).filter((k) => k in shared.params) : []
}

/**
 * A name in the shared file that an expression reserves (floor, pi…): the same hint set_params gives,
 * naming the file. The parts using it fail to rebuild until it's renamed.
 */
export function sharedNameClash(shared: Shared | null) {
  if (!shared || shared.error) return undefined
  for (const k of Object.keys(shared.params)) {
    const why = reservedParamName(k)
    if (why) return ta(`共享参数文件 ${shared.file} 里：${why}`, `In the shared parameter file ${shared.file}: ${why}`)
  }
  return undefined
}

export function sharedText(s: Pick<Shared, "params" | "notes">) {
  const out: SharedFile = { params: s.params }
  if (Object.keys(s.notes).length) out.paramNotes = s.notes
  return `${JSON.stringify(out, null, 2)}\n`
}

export const isAssembly = (path: string) => asmExtOf(path) !== null
const isStep = (file: string) => /\.(step|stp)$/i.test(file)

/** What a tree reads from disk, for the kernel: imports' bytes and components (recursively). */
export type Gathered = { assets: { name: string; bytes: Uint8Array | null; error?: string }[]; components: ComponentSource[]; watch: string[]; signature: string }

/** One immutable read of each shared JSON document per dependency scan. A
 * probe can be promoted to a full load without re-reading the same trees. */
export class SourceScan {
  private documents = new Map<string, Promise<string | null>>()
  private binaries = new Map<string, Promise<Uint8Array | null>>()
  private shared = new Map<string, Promise<Shared>>()
  private stamps = new Map<string, Promise<{ size: number; mtimeMs: number } | null>>()
  private pending: (() => Promise<void>)[] = []
  text(files: Files, path: string) {
    if (!this.documents.has(path)) this.documents.set(path, files.read(path))
    return this.documents.get(path)!
  }
  bytes(files: Files, path: string) {
    if (!this.binaries.has(path)) this.binaries.set(path, files.readBytes?.(path) ?? Promise.resolve(null))
    return this.binaries.get(path)!
  }
  stat(files: Files, path: string) {
    if (!this.stamps.has(path)) this.stamps.set(path, files.stat?.(path) ?? Promise.resolve(null))
    return this.stamps.get(path)!
  }
  params(files: Files, path: string, uses: string) {
    const key = besides(path, uses)
    if (!this.shared.has(key)) this.shared.set(key, loadShared(files, path, uses))
    return this.shared.get(key)!
  }
  defer(job: () => Promise<void>) {
    this.pending.push(job)
  }
  async hydrate() {
    for (const job of this.pending.splice(0)) await job()
  }
}

/**
 * Everything `tree` (in the file at `path`) reads: STEP imports, and for an assembly each component file
 * with its own shared parameters, imports and sub-components. `stack`: the assembly files above, to stop
 * a file from containing itself. `read`: false only stats and parses (to tell whether anything changed),
 * without reading STEP bytes.
 */
export async function gather(files: Files, path: string, tree: Tree, stack: string[] = [], read = true, scan = new SourceScan()): Promise<Gathered> {
  const watch: string[] = []
  const sig: string[] = []
  const stamp = async (abs: string) => {
    watch.push(abs)
    const st = await scan.stat(files, abs)
    sig.push(`${abs}:${st ? `${st.size}:${st.mtimeMs}` : "missing"}`)
    return st
  }

  const imports = [...new Set(tree.features.flatMap((f) => (f.op === "import" ? [f.file] : [])))]
  const assets = await Promise.all(
    imports.map(async (name) => {
      const abs = besides(path, name)
      const st = await stamp(abs)
      const bytes = st && read ? await scan.bytes(files, abs) : null
      const asset = { name, bytes, error: bytes ? undefined : ta(`找不到 ${abs}（路径相对零件文件所在的文件夹）`, `Can’t find ${abs} (paths are relative to the folder the part file is in)`) }
      if (st && !read) scan.defer(async () => {
        asset.bytes = await scan.bytes(files, abs)
        if (asset.bytes) asset.error = undefined
      })
      return asset
    }),
  )

  const comps = [...new Set(tree.features.flatMap((f: Feature) => (f.op === "component" && f.file ? [f.file] : [])))]
  const components: ComponentSource[] = []
  for (const name of comps) {
    const abs = besides(path, name)
    const st = await stamp(abs)
    if (!st) {
      components.push({ file: name, error: ta(`找不到 ${abs}（路径相对装配文件所在的文件夹）`, `Can’t find ${abs} (paths are relative to the folder the assembly file is in)`) })
      continue
    }
    if (isStep(name)) {
      const component = { file: name, bytes: read ? await scan.bytes(files, abs) : null }
      if (!read) scan.defer(async () => { component.bytes = await scan.bytes(files, abs) })
      components.push(component)
      continue
    }
    if (stack.includes(abs) || abs === path) {
      const chain = [...stack, path, abs].map((p) => p.split(/[\\/]/).pop()).join(" → ")
      components.push({ file: name, error: ta(`循环引用：${chain}`, `Circular reference: ${chain}`) })
      continue
    }
    if (stack.length + 1 > MAX_DEPTH) {
      components.push({ file: name, error: ta(`装配最多套 ${MAX_DEPTH} 层`, `Assemblies nest at most ${MAX_DEPTH} levels deep`) })
      continue
    }
    const text = await scan.text(files, abs)
    let parsed: Tree
    try {
      const raw = JSON.parse(text ?? "") as unknown
      const newer = newerFormat(raw)
      if (newer) {
        components.push({ file: name, error: `${name}: ${newer}` })
        continue
      }
      const t = Tree.safeParse(withoutHeader(raw))
      if (!t.success) throw new Error(t.error.issues.map((i) => `${i.path.join(".") || ta("（根）", "(root)")} ${i.message}`).join(ta("；", "; ")))
      parsed = t.data
    } catch (e) {
      components.push({ file: name, error: ta(`${name} 不是合法的特征树：${(e as Error).message}`, `${name} is not a valid feature tree: ${(e as Error).message}`) })
      continue
    }
    let shared: Shared | null = null
    if (parsed.uses) {
      shared = await scan.params(files, abs, parsed.uses)
      await stamp(shared.path)
      if (shared.error) {
        components.push({ file: name, error: shared.error })
        continue
      }
    }
    const inner = await gather(files, abs, parsed, [...stack, path], read, scan)
    watch.push(...inner.watch)
    sig.push(inner.signature)
    components.push({ file: name, tree: effectiveTree(parsed, shared), assets: inner.assets, components: inner.components })
  }
  return { assets, components, watch: [...new Set(watch)], signature: sig.join("|") }
}
