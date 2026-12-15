// A .turnery package: one model and everything it reads, in one file to hand to someone. It is a zip:
//
//   turnery-package.json   what it is (PackageManifest)
//   <the files>            the part or assembly, its parts, shared parameter files and STEP models,
//                          in the folders they were in, relative to the folder holding them all
//   preview.png            a picture of it, when the app could draw one
//
// Only the model goes in: not the notes left in the window, chats, exports or anything else in the
// folder, and not the project's turnery-project.json (an older Turnery would refuse the file; opening
// the package makes one, `projectManifestOf`). Whoever opens it gets a new project with those files. A package from a newer format is
// refused like a file from one (studio/format.ts). docs/dev/file-format.md describes both.
import { z } from "zod"
import { ta } from "../../lib/agent-lang"
import { Tree } from "../../studio/dsl"
import { headerOf, newerFormat, withoutHeader } from "../../studio/format"
import { checkTree } from "../../studio/limits"
import { unzip, zipDeflate } from "../../studio/zip"
import type { Files } from "./engine"
import { inside, isAssemblyFile, isPartFile, manifestText, relativePath } from "./project"
import { besides, PARAMS_EXT, SharedFile } from "./sources"

export const PACKAGE_EXT = ".turnery"
export const MANIFEST = "turnery-package.json"
export const PREVIEW = "preview.png"
/** Written into a project made from a package or a template: where it came from, for the next package. */
export const ORIGIN = ".turnery-origin.json"
/** Most a package may hold: a handful of STEP models and the parts around them. */
export const PACKAGE_LIMITS = { files: 200, bytes: 100 * 1024 * 1024 }

/**
 * A copy in a project's `lib/` folder: which library component it is (the library's id), the content hash
 * it had when copied and the files that hash is of (the folder may hold others later: they aren't the copy's).
 */
export const LibraryOrigin = z.object({ id: z.string().min(1).max(500), hash: z.string().regex(/^[0-9a-f]{64}$/), files: z.array(z.string().max(300)).max(200).optional() })
export type LibraryOrigin = z.infer<typeof LibraryOrigin>

const Origin = z.object({ title: z.string().min(1).max(120), template: z.string().max(80).optional(), library: LibraryOrigin.optional() })
export type Origin = z.infer<typeof Origin>

const RelPath = z
  .string()
  .min(1)
  .max(300)
  .refine((p) => !p.startsWith("/") && !/^[A-Za-z]:/.test(p) && !p.includes("\\") && p.split("/").every((s) => s !== "" && s !== "." && s !== ".." && !s.startsWith(".")), "not a plain relative path")

export const PackageManifest = z.object({
  kind: z.literal("turnery-package"),
  /** The newest file format any file in it needs. */
  format: z.number().int().min(1),
  /** The first release that reads `format` (only when it is above 1). */
  app: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
  title: z.string().min(1).max(120),
  /** The part or assembly to open. */
  entry: RelPath,
  files: z.array(RelPath).min(1).max(PACKAGE_LIMITS.files),
  preview: z.literal(PREVIEW).optional(),
  /** The Turnery that made it. */
  madeWith: z.string().max(40).optional(),
  /** The template or package the project started from. */
  from: Origin.optional(),
})
export type PackageManifest = z.infer<typeof PackageManifest>

const isStep = (name: string) => /\.(step|stp)$/i.test(name)
const isParams = (name: string) => name.endsWith(PARAMS_EXT)
const looksLikeStep = (bytes: Uint8Array) => new TextDecoder().decode(bytes.subarray(0, 200)).includes("ISO-10303-21")
const looksLikePng = (bytes: Uint8Array) => bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
const isAbsolute = (p: string) => /^([A-Za-z]:)?[\\/]/.test(p.trim())
const dirOf = (p: string) => p.replace(/[\\/][^\\/]*$/, "") || "/"
const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p
/** The kinds of file a package holds; packing and opening go by the same list. */
const isModelFile = (name: string) => isPartFile(name) || isAssemblyFile(name) || isParams(name) || isStep(name)

/** The files a tree reads: its shared parameters (`uses`), its STEP imports and its components' files. */
function treeRefs(tree: Tree): string[] {
  return [...(tree.uses ? [tree.uses] : []), ...tree.features.flatMap((f) => (f.op === "import" ? [f.file] : f.op === "component" && f.file ? [f.file] : []))]
}

/**
 * Where `ref`, written in the package's file `from`, points inside the package; null when it is
 * absolute or climbs above the package. Not `normalizePath`: that drops a `..` above the top.
 */
export function insidePackage(from: string, ref: string): string | null {
  const f = ref.trim().replace(/\\/g, "/")
  if (!f || isAbsolute(f)) return null
  const out = from.split("/").slice(0, -1)
  for (const seg of f.split("/")) {
    if (seg === "" || seg === ".") continue
    if (seg !== "..") out.push(seg)
    else if (out.length) out.pop()
    else return null
  }
  return out.join("/")
}

/**
 * The model's files: the entry, then everything it reads, found through `uses`, `import` and
 * `component`. With `root` (the project), a file outside it is refused: a package carries the
 * project's model, not whatever else on the computer a file names.
 */
export async function modelFiles(files: Files, entry: string, root?: string | null): Promise<string[]> {
  const found: string[] = []
  const queue = [entry]
  while (queue.length) {
    const abs = queue.shift()!
    if (found.includes(abs)) continue
    if (!isModelFile(abs))
      throw new Error(ta(`${nameOf(abs)} 不是零件、装配、共享参数或 STEP 文件，分享包装不了`, `${nameOf(abs)} is not a part, assembly, shared parameter or STEP file: a package can’t hold it`))
    if (root && !inside(root, abs))
      throw new Error(
        ta(
          `模型用到的 ${abs} 在项目文件夹（${root}）外面：把它放进项目，或者打开包含它的上层文件夹作为项目（open_project），再打包`,
          `The model uses ${abs}, which is outside the project folder (${root}): move it into the project, or open the folder above that holds it as the project (open_project), then pack`,
        ),
      )
    found.push(abs)
    if (!isPartFile(abs) && !isAssemblyFile(abs)) continue
    const text = await files.read(abs)
    if (text === null) throw new Error(ta(`读不到 ${abs}`, `Can’t read ${abs}`))
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch (e) {
      throw new Error(ta(`${nameOf(abs)} 不是合法的 JSON：${(e as Error).message}`, `${nameOf(abs)} is not valid JSON: ${(e as Error).message}`))
    }
    const newer = newerFormat(raw)
    if (newer) throw new Error(`${nameOf(abs)}: ${newer}`)
    const parsed = Tree.safeParse(withoutHeader(raw))
    if (!parsed.success) throw new Error(ta(`${nameOf(abs)} 不是合法的特征树`, `${nameOf(abs)} is not a valid feature tree`))
    for (const ref of treeRefs(parsed.data)) {
      if (isAbsolute(ref))
        throw new Error(
          ta(`${nameOf(abs)} 用绝对路径引用了 ${ref}：换成相对路径（相对这个文件所在的文件夹）再打包`, `${nameOf(abs)} refers to ${ref} by an absolute path: make it relative (to the file’s folder) before packing`),
        )
      queue.push(besides(abs, ref))
    }
  }
  return found
}

/**
 * The files the models `entries` read that lie outside `root`, or are named by an absolute path: what a
 * copy of the project folder alone would be missing ("part → file" each).
 */
export async function outsideRefs(files: Files, root: string, entries: string[]): Promise<string[]> {
  const out = new Set<string>()
  for (const abs of entries) {
    const text = await files.read(abs)
    if (text === null) continue
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      continue
    }
    const parsed = Tree.safeParse(withoutHeader(raw))
    if (!parsed.success) continue
    for (const ref of treeRefs(parsed.data)) if (isAbsolute(ref) || !inside(root, besides(abs, ref))) out.add(`${relativePath(root, abs)} → ${ref}`)
  }
  return [...out].sort()
}

/** The deepest folder holding every one of `paths`. */
export function commonFolder(paths: string[]) {
  const split = paths.map((p) => dirOf(p).split("/"))
  const out: string[] = []
  for (let i = 0; split.every((s) => i < s.length && s[i] === split[0][i]); i++) out.push(split[0][i])
  return out.join("/") || "/"
}

/** A package of the model at `entry`, as bytes, and what its manifest says. */
export async function buildPackage(
  files: Files,
  entry: string,
  opts: { title: string; madeWith?: string; preview?: Uint8Array | null; from?: Origin | null; root?: string | null },
): Promise<{ bytes: Uint8Array; manifest: PackageManifest }> {
  const paths = await modelFiles(files, entry, opts.root)
  const root = commonFolder(paths)
  const out: { name: string; data: Uint8Array }[] = []
  let format = 1
  let app: string | undefined
  let total = 0
  for (const abs of paths) {
    const data = await files.readBytes?.(abs)
    if (!data) throw new Error(ta(`读不到 ${abs}`, `Can’t read ${abs}`))
    total += data.byteLength
    if (total > PACKAGE_LIMITS.bytes) throw new Error(ta(`模型的文件加起来超过 ${PACKAGE_LIMITS.bytes / 1048576} MB，打不了包`, `The model’s files add up to more than ${PACKAGE_LIMITS.bytes / 1048576} MB: too big to pack`))
    if (isPartFile(abs) || isAssemblyFile(abs)) {
      const h = headerOf(JSON.parse(new TextDecoder().decode(data)))
      if (h && h.format > format) {
        format = h.format
        app = h.app
      }
    }
    out.push({ name: relativePath(root, abs), data })
  }
  if (out.length > PACKAGE_LIMITS.files) throw new Error(ta(`模型有 ${out.length} 个文件，包里最多 ${PACKAGE_LIMITS.files} 个`, `The model has ${out.length} files; a package holds at most ${PACKAGE_LIMITS.files}`))
  const preview = opts.preview && looksLikePng(opts.preview) ? opts.preview : null
  const manifest: PackageManifest = {
    kind: "turnery-package",
    format,
    ...(app && format > 1 ? { app } : {}),
    title: opts.title.trim().slice(0, 120) || nameOf(entry),
    entry: relativePath(root, entry),
    files: out.map((f) => f.name),
    ...(preview ? { preview: PREVIEW } : {}),
    ...(opts.madeWith ? { madeWith: opts.madeWith } : {}),
    ...(opts.from ? { from: opts.from } : {}),
  }
  const enc = new TextEncoder()
  const entries = [{ name: MANIFEST, data: enc.encode(`${JSON.stringify(manifest, null, 2)}\n`) }, ...out, ...(preview ? [{ name: PREVIEW, data: preview }] : [])]
  const bytes = await zipDeflate(entries)
  // Checked the way whoever gets it will open it: a package that packs is a package that opens.
  try {
    await readPackage(bytes)
  } catch (e) {
    throw new Error(ta(`打出来的分享包打不开，没有写出：${(e as Error).message}`, `The package wouldn’t open, so it wasn’t written: ${(e as Error).message}`))
  }
  return { bytes, manifest }
}

export type OpenedPackage = { manifest: PackageManifest; files: { path: string; data: Uint8Array }[]; preview: Uint8Array | null }

/**
 * A package's contents, checked as if anyone could have made it: the manifest, every file it lists
 * (paths inside the package, the kinds a model is made of, trees within the limits a shared link has,
 * no format newer than this build). Throws with a message for the person.
 */
export async function readPackage(bytes: Uint8Array): Promise<OpenedPackage> {
  let entries: { name: string; data: Uint8Array }[]
  try {
    entries = await unzip(bytes)
  } catch (e) {
    throw new Error(ta(`不是能打开的 Turnery 分享包（${(e as Error).message}）`, `Not a Turnery package that can be opened (${(e as Error).message})`))
  }
  const byName = new Map(entries.map((e) => [e.name, e.data]))
  const head = byName.get(MANIFEST)
  if (!head) throw new Error(ta(`不是 Turnery 分享包：里面没有 ${MANIFEST}`, `Not a Turnery package: there is no ${MANIFEST} in it`))
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder().decode(head))
  } catch {
    throw new Error(ta(`分享包的 ${MANIFEST} 不是合法的 JSON`, `The package’s ${MANIFEST} is not valid JSON`))
  }
  // A newer format first: its manifest may say things this build doesn't know.
  const declared = typeof raw === "object" && raw && "format" in raw ? (raw as { format: unknown; app?: unknown }) : null
  const newer = declared ? newerFormat({ turnery: { format: declared.format, app: declared.app } }) : null
  if (newer) throw new Error(newer)
  const parsed = PackageManifest.safeParse(raw)
  if (!parsed.success) throw new Error(ta(`分享包的 ${MANIFEST} 写得不对：${parsed.error.issues[0]?.path.join(".") ?? ""}`, `The package’s ${MANIFEST} is malformed: ${parsed.error.issues[0]?.path.join(".") ?? ""}`))
  const manifest = parsed.data
  if (new Set(manifest.files).size !== manifest.files.length) throw new Error(ta("分享包里的文件列表有重复", "The package lists a file twice"))
  if (!manifest.files.includes(manifest.entry) || !(isPartFile(manifest.entry) || isAssemblyFile(manifest.entry)))
    throw new Error(ta(`分享包要打开的 ${manifest.entry} 不是包里的零件或装配`, `${manifest.entry}, which the package opens, is not a part or assembly in it`))
  const out: { path: string; data: Uint8Array }[] = []
  for (const path of manifest.files) {
    const data = byName.get(path)
    const bad = (zh: string, en: string) => new Error(ta(`分享包里的 ${path}：${zh}`, `${path} in the package: ${en}`))
    if (!data) throw bad("缺了这个文件", "the file is missing")
    if (isPartFile(path) || isAssemblyFile(path)) {
      let tree: unknown
      try {
        tree = JSON.parse(new TextDecoder().decode(data))
      } catch {
        throw bad("不是合法的 JSON", "not valid JSON")
      }
      const checked = checkTree(tree)
      if (!checked.ok) throw bad(checked.message, checked.message)
      // What it reads has to be in the package too: the project it becomes reads nothing else.
      for (const ref of treeRefs(checked.tree)) {
        const target = insidePackage(path, ref)
        if (!target || !manifest.files.includes(target)) throw bad(`用到的 ${ref} 不在分享包里`, `it uses ${ref}, which is not in the package`)
      }
    } else if (isParams(path)) {
      let params: unknown
      try {
        params = JSON.parse(new TextDecoder().decode(data))
      } catch {
        throw bad("不是合法的 JSON", "not valid JSON")
      }
      const newerParams = newerFormat(params)
      if (newerParams) throw new Error(newerParams)
      if (!SharedFile.safeParse(withoutHeader(params)).success) throw bad("不是共享参数文件", "not a shared parameter file")
    } else if (isStep(path)) {
      if (!looksLikeStep(data)) throw bad("不是 STEP 文件", "not a STEP file")
    } else throw bad("分享包只装零件、装配、共享参数和 STEP 文件", "a package holds only parts, assemblies, shared parameters and STEP files")
    out.push({ path, data })
  }
  const png = manifest.preview ? (byName.get(PREVIEW) ?? null) : null
  return { manifest, files: out, preview: png && looksLikePng(png) ? png : null }
}

/** A folder name from a package's title: no slashes, nothing hidden, not too long. */
export function folderName(title: string) {
  const visible = [...title].map((c) => (c.charCodeAt(0) < 0x20 ? "-" : c)).join("")
  // Dots and spaces off the front together: ". ." would otherwise come out as ".", the folder itself.
  const n = visible.replace(/[\\/:*?"<>|]+/g, "-").replace(/^[.\s]+/, "").slice(0, 60).trim()
  return n || "Turnery"
}

/** The turnery-project.json for the project a package is opened into: named after the package, opening its entry. */
export const projectManifestOf = (manifest: Pick<PackageManifest, "title" | "entry">) => manifestText({ name: manifest.title, entry: manifest.entry })

/** The `.turnery-origin.json` a project made from a package (or template) keeps. */
export function originText(origin: Origin) {
  return `${JSON.stringify(origin, null, 2)}\n`
}

/** Where a project came from, if it says. */
export async function readOrigin(files: Files, root: string): Promise<Origin | null> {
  const text = await files.read(`${root.replace(/[\\/]+$/, "")}/${ORIGIN}`)
  if (!text) return null
  try {
    const o = Origin.safeParse(JSON.parse(text))
    return o.success ? o.data : null
  } catch {
    return null
  }
}
