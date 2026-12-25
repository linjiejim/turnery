// The Turnery engine: open parts (feature-tree files), one OpenCascade kernel,
// undo, the person's notes, and every command the agent or the window runs.
// Platform-neutral: the kernel, the file system and the window come in as
// ports, so the same engine runs in Electron's main process and in the CLI.
import type { PickInfo } from "../../studio/annotations"
import { checkText, executeTool, moveFeature, treeText, type KernelPort } from "../../studio/apply"
import { applyLook, changeText, colorName, colorWord, isSet, lookText, mergeLook, ownLook, setPartLook, SOURCE_DEFAULT, type Appearance, type Finish, type Look, type LookChange } from "../../studio/appearance"
import { toBuild123d } from "../../studio/codegen"
import { applyInfo, InfoPatch, infoFieldsOf, infoText, keepInfo, mergedInfo, sameShape, withInfo, type InfoChange, type PartInfo } from "../../studio/info"
import * as THREE from "three"
import { drawnBox, fitCamera, lineFigure, type FigureLabels } from "../../studio/figure-lines"
import type { PartsView } from "../../studio/scene"
import { EMPTY_TREE, Feature, Tree, componentName, displayName } from "../../studio/dsl"
import { designation } from "../../studio/fasteners"
import { BuildStopped, type BuildReport, type BuildProgress, type ComponentSource, type ContextSource, type DisplayData, type Trail } from "../../studio/kernel/build"
import { num as evalNum } from "../../studio/expr"
import {
  FOCUS_PADDING,
  LOOK_PADDING,
  LOOK_SIZE,
  VIEW_DIR,
  autoFocus,
  boxOfGroups,
  facingOf,
  padFlat,
  mmPerPixel,
  modelBox,
  scaleText,
  sizeText,
  type Box,
  type LookSection,
  type LookShot,
  viewLabel,
} from "../../studio/look-plan"
import type { Dim } from "../../studio/kernel/dims"
import type { DrawingData, DrawingRequest, ViewName } from "../../studio/kernel/drawing"
import { InputError } from "../../studio/kernel/errors"
import type { MeasureResult, MeasureSpec } from "../../studio/kernel/measure"
import type { SizesResult } from "../../studio/kernel/sizes"
import { STARTERS } from "../../studio/starters"
import { newerFormat, treeFileText, withoutHeader } from "../../studio/format"
import { buildPackage, folderName, ORIGIN, originText, PACKAGE_LIMITS, projectManifestOf, readOrigin, readPackage, type LibraryOrigin, type Origin } from "./package"
import { CATEGORY_TITLES, templatesByCategory, type TemplateSource } from "./templates"
import { resolveParams } from "../../studio/expr"
import { ASM_EXT, PARAMS_EXT, asmExtOf, besides, effectiveTree, gather, SourceScan, isAssembly, loadShared, shadowed, SharedFile, sharedNameClash, sharedText, type Shared, normalizePath } from "./sources"
import { baseName, canBeRoot, defaultExportPath, dirName, entryOf, inside, isAssemblyFile, isPartFile, partFileName, PROJECT_MANIFEST, projectSkeleton, relativePath, rootFor, scanProject, stripEnding, visibleFolders, type Scan, type ScanCache } from "./project"
import { agentTools } from "../../studio/tools"
import { AGENT_GUIDE, COMMAND } from "./catalog"
import { designReview } from "./design-review"
import { fitBudget } from "./fit-budget"
import { testCoupon } from "./test-coupon"
import { newNote, noteId, notesText, parseNotes, pickLines, pinned, type NotesFile } from "./notes"
import { badFileName, badPartName, componentById, renameInAssembly, renameInNotes } from "./rename"
import { pathMapper, retargetFile, retargetText, retargetTree, type Move, type Retargeting } from "./relocate"
import {
  NOTES_EXT,
  PART_EXT,
  partExtOf,
  type Actor,
  type AgentActivity,
  type CallContext,
  type Change,
  type CommandResult,
  type DocState,
  type EngineEvent,
  type ExportFormat,
  type FigureFormat,
  type HistoryState,
  type KernelCall,
  type KernelPhase,
  type LookRequest,
  type LoadState,
  type NoteAbout,
  type PartNote,
  type PartSummary,
  type PickRequest,
  type ProjectFile,
  type ProjectSummary,
  type Snapshot,
  type SpaceView,
} from "./protocol"
import { describeTreeChange } from "./tree-diff"
import { HistoryKeeper, realTimers, type Timers } from "./history-keeper"
import { decodeText, HISTORY_MAX_BYTES, HistoryBusy, isHistoryFile, isVersionPath, VERSIONS_DIR, type HistoryPort, type Version } from "./history-port"
import { dependencies, paramsDiff, versionDiff } from "./version-tools"
import { componentDiff, contentHash, copyName, freeName, gatherComponent, infoOfText, libFolderOf, matchesText, missingFiles, PREVIEW_FILE, readFolder, standardKinds, standardSpec, standardTypeOf, STANDARD, STANDARD_TYPE_NAMES, StandardChoice, type LibraryChanges, type LibraryItem, type LibraryList, type LibraryListItem, type LibraryPort, type LibraryStatus } from "./library"
import { SpaceBusy, SpaceOffline, type AutoMerge, type ProjectSync, type Resolution, type SpacePort, type SpaceRef, type SyncConflict } from "./space"
import { agentLang, ta } from "../../lib/agent-lang"

type V3 = [number, number, number]
const PNG_DATA = "data:image/png;base64,"
export type ExportAnyFormat = ExportFormat | "bom" | FigureFormat
export type OpenFileResult = { ok: true; app?: string } | { ok: false; reason: string }
/** Open an exported file in an external app (e.g. a local 3D slicer). */
export type FileOpener = (path: string, opts: { format: ExportAnyFormat; app?: string }) => Promise<OpenFileResult>
/** `export`'s input: where, what format, whether to open it, and for pictures how to look. */
type ExportInput = {
  path?: string
  format?: ExportAnyFormat
  open?: boolean
  app?: string
  view?: string
  dir?: number[]
  projection?: "perspective" | "orthographic"
  style?: "shaded" | "lines" | "xray"
  explode?: number
  hide?: string[]
  labels?: FigureLabels
  hidden_lines?: boolean
  background?: "white" | "transparent"
  /** A package's title (format turnery); the part or assembly's name by default. */
  title?: string
}
/** One face or one edge, by selector (measure). */
type Target = { face?: Record<string, unknown>; edge?: Record<string, unknown>; feature?: string; part?: string; point?: [number, number, number] }

export interface KernelHost {
  readonly phase: KernelPhase
  readonly progress?: BuildProgress | null
  rebuild(tree: Tree, options?: { background?: boolean; interferences?: BuildReport["interferences"]; deferChecks?: boolean }): Promise<BuildReport>
  /** Only colours or finishes changed since the last build: take the tree without rebuilding. False: rebuild. */
  restyle?(tree: Tree): Promise<boolean>
  /** Each part of the last body that built and how it looks (one entry for an unsplit body). */
  looks?(): Promise<{ name: string; look: Look; here?: Appearance; trail?: Trail }[]>
  inspect(what: "body" | "faces" | "edges" | "seams", selector?: unknown): Promise<string>
  display(index?: number): Promise<DisplayData>
  pick(kind: "face" | "edge", hash: number, point: V3): Promise<PickInfo | null>
  /** `before`: on the body a step starts from (re-picking a feature's faces or edges). */
  locate(kind: "face" | "edge", selector: unknown, before?: number): Promise<number[] | null>
  selectorFor(kind: "face" | "edge", hashes: number[], before: number): Promise<{ selector: Record<string, unknown>; count: number } | null>
  faceEdges(hash: number, before: number): Promise<number[]>
  measure(targets: MeasureSpec[]): Promise<MeasureResult | null>
  /** How big the named parts are (none: the whole model). */
  sizes(names: string[]): Promise<SizesResult | null>
  dimensions(): Promise<Dim[]>
  /** `req`: one of an assembly's later pages, only some views (kernel/drawing.ts). */
  drawing(withIso: boolean, req?: DrawingRequest): Promise<DrawingData | null>
  exportBody(format: "step" | "stl" | "3mf", index?: number): Promise<Uint8Array | null>
  /** Show a source-validated portable mesh before preparing native components. `root`: the project folder that keeps it (its cache). */
  preparePreview?(path: string, tree: Tree, assets: ComponentSource["assets"], components: ComponentSource[], context: ContextSource | null, root?: string | null): Promise<void>
  /** Files `import` features read (absent: this host can't read files). */
  setAssets?(list: { name: string; bytes: Uint8Array | null; error?: string }[]): Promise<void>
  /** What an assembly's components read (absent: this host can't read files). */
  setComponents?(list: ComponentSource[]): Promise<void>
  /** Editing a part inside an assembly: the other parts around it (null: none). */
  setContext?(ctx: ContextSource | null): Promise<void>
  /**
   * Hosts that keep several parts built (one kernel per part): make `slot` current. Resolves true when
   * that kernel starts empty, so files and the tree must be handed over again.
   */
  use?(slot: string): Promise<boolean>
  /**
   * Stop the rebuild under way: the call building rejects with BuildStopped. `reset`: the host had to start
   * its kernel afresh, so it holds no part now.
   */
  cancel?(): Promise<"idle" | "stopped" | "reset">
}

export interface Files {
  read(path: string): Promise<string | null>
  write(path: string, data: string | Uint8Array): Promise<void>
  /** Call back when the file changes on disk; returns a function that stops watching. */
  watch(path: string, onChange: () => void): () => void
  /** The path with symlinks resolved (/tmp → /private/tmp), so one file is one part. */
  canonical?(path: string): string
  /** For `import`: the bytes of a file, and its size and modification time (to tell when it changed). */
  readBytes?(path: string): Promise<Uint8Array | null>
  stat?(path: string): Promise<{ size: number; mtimeMs: number } | null>
  /** A folder's entries (null: no such folder). Without it there are no projects, only open files. */
  list?(dir: string): Promise<{ name: string; dir: boolean }[] | null>
  /** Move a file (or folder) to a path that doesn't exist yet. Without it, files can't be renamed. */
  rename?(from: string, to: string): Promise<void>
  /** Make a folder (and the ones above it that are missing); fine when it is there. Without it, folders only exist as long as something is in them. */
  mkdir?(dir: string): Promise<void>
  /** Remove a folder that is empty (what a move made for itself and then undid); refuses one with anything in it. */
  rmdir?(dir: string): Promise<void>
  /** Two paths are one file or folder on disk (a change of case, on a disk that ignores case). */
  same?(a: string, b: string): Promise<boolean>
  /** Remove a file (not a folder); fine when it is gone already. Without it, a sync can't take away a file the shared space deleted. */
  unlink?(path: string): Promise<void>
  /** Remove a folder with everything in it. Only for the history's unpacked old versions: it refuses any path that isn't under a `.turnery/versions/` folder. */
  purge?(dir: string): Promise<void>
}

/** What draws `look`'s pictures: the window, or without one a browser that has none (desktop/src/engine/offscreen.ts). */
export interface Screen {
  look(req: LookRequest): Promise<string[]>
  /** Pictures only, drawn by a browser without a window (no app): nobody watches, nothing can be picked. */
  offscreen?: boolean
  /** Whether the person can see the window now (not while the app runs headless). Default: yes. */
  shown?(): boolean
}

export type EngineOptions = {
  kernel: KernelHost
  files: Files
  screen?: () => Screen | null
  /** Open an exported file in an external app (slicer or default viewer). Absent in windowless/CI mode. */
  openFile?: FileOpener
  /** Recently opened parts, most recent first; kept by the host. */
  recent?: string[]
  onRecent?: (paths: string[]) => void
  /** The person's home folder: never a project (nor anything above it). */
  home?: string
  /** This Turnery's version, written into the packages it makes. */
  version?: string
  /** The template library (`template`); absent: there is none here. */
  templates?: TemplateSource
  /** Where the project's version history is kept (the desktop app); absent: no history here. */
  history?: HistoryPort
  /** Where the component library is kept (the desktop app); absent: no library here. */
  library?: LibraryPort
  /** Shared spaces (the desktop app); absent: no project is in one. */
  spaces?: SpacePort
  /** The timers that decide when the quiet spell before a saved version is over; the tests give their own. */
  timers?: Timers
  /** The time now, in milliseconds (for how old another session's preview copies are); the tests give their own. */
  now?: () => number
}

/** A file this change rewrote besides the part's own (a component's part file, given a colour from its assembly). */
/** `rebuild`: what it holds changes geometry (a restored version), so what reads it is built again, also when undone. */
type FileEdit = { path: string; before: string; after: string; rebuild?: boolean }
/**
 * `group`: the window's form that made it, and `wrote`: the tree that form's last edit left. The form's
 * next edit, while the part is still at `wrote`, joins this entry instead of pushing another.
 */
type Entry = { tree: Tree; summary: string; files?: FileEdit[]; group?: string; wrote?: Tree }

type Doc = {
  path: string
  name: string
  tree: Tree
  rev: number
  report: BuildReport | null
  preview?: DisplayData
  undo: Entry[]
  redo: Entry[]
  changes: Change[]
  notes: NotesFile
  error?: string
  /**
   * The file on disk was replaced by one from a newer Turnery (why, for the person): the tree here
   * is the one from before, and writing it would drop what the newer one added, so nothing edits it.
   */
  newer?: string
  /** A save found the file changed under it this command: the result says so. */
  conflict?: boolean
  /** The text last written or read: tells our own writes apart from someone else's. */
  written: string | null
  unwatch: () => void
  /** Watchers on the files the part reads (STEP imports, components, shared parameters), by absolute path. */
  assetWatch: Map<string, () => void>
  /** What each watched file held when last looked at (text, or size and time for binary files): a save that changes nothing isn't news. */
  assetSeen: Map<string, string>
  /** The shared parameter file (`uses`), loaded. */
  shared: Shared | null
  /** Editing inside an assembly: the assembly file (absolute), else null. */
  context: string | null
  /** Changes so far (the activity list is capped; this keeps counting). */
  seq: number
  /** What the agent has been told about: changes up to this one, notes up to this number. */
  /** How far each of the two kinds of agent has seen this part: its last change and its newest note. */
  seen: Record<Reader, { seq: number; note: number }>
}

type PickAnswer = { info: PickInfo; text?: string }

const MAX_UNDO = 100
const MAX_CHANGES = 200
const FEATURE_TOOLS = new Set<string>(Feature.options.map((o) => o.shape.op.value))
const STUDIO_TOOL_NAMES = new Set(Object.keys(agentTools()))
/** Agent-side commands the window may run too. */
const WINDOW_OK = new Set(["undo", "redo"])
/**
 * The window's edits that coalesce: the parameter panel, a dimension typed on the model, a feature's form.
 * One that a newer edit of the same part already waits behind isn't built; the newer one builds both.
 */
const COALESCED = new Set(["set_params", "edit_feature", "edit_tree"])
/** What still runs on a part whose file a newer Turnery saved over: looking, nothing that writes. */
const READS_ONLY = new Set(["get_state", "get_notes", "inspect", "measure", "look", "show"])
/** What still runs on the preview of a saved version: looking and exporting, nothing that writes. */
const PREVIEW_OK = new Set([...READS_ONLY, "export"])

/** Bytes as base64, in slices (one spread of a big picture would overflow the stack). */
const base64 = (bytes: Uint8Array) => {
  let out = ""
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(out)
}

const fail = (text: string): CommandResult => ({ ok: false, text: `✗ ${text}` })

/** A tree as it reads once its file (and the ones it names) went from where they were: the same as retargeting it, whole. */
const refit = (tree: Tree, oldOwn: string, newOwn: string, map: (p: string) => string) => retargetTree(tree, oldOwn, newOwn, map)?.tree ?? tree
/** The person cancelled loading the part this needed (or opened another): not an error of the command. */
const cancelled = (): CommandResult => ({ ...fail(ta("用户取消了加载。", "The user canceled loading.")), cancelled: true })
const clip = (s: string, n = 30) => (s.length > n ? `${s.slice(0, n)}…` : s)
/** A count in English: "1 note", "2 notes". */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** Lists inside a sentence: 「a、b」, "a, b". */
const listed = (items: string[]) => items.join(ta("、", ", "))
/** Names quoted in English, as 「a」「b」 are in Chinese: “a”, “b”. */
const quoted = (names: string[]) => names.map((n) => `“${n}”`).join(", ")
/** 「零件」 or 「装配」: what kind of file a path is, in a sentence. */
const kindWord = (path: string) => (isAssembly(path) ? ta("装配", "assembly") : ta("零件", "part"))
/** Input that didn't parse: `path message` per issue. */
const issuesText = (issues: { path: PropertyKey[]; message: string }[]) => issues.map((i) => `${i.path.join(".") || ta("（根）", "(root)")} ${i.message}`).join(ta("；", "; "))
const shadowWarning = (names: string[]) => ta(`⚠ 参数 ${names.join("、")} 在共享参数文件里也有，以共享的为准`, `⚠ Parameters ${names.join(", ")} are also in the shared parameter file: the shared values win`)
/** doc.error after a build threw (cleared by the next build that works), in either language. */
const CANCELLED = ["已取消加载", "Loading was canceled"]
const LOAD_FAILED = ["加载失败：", "Failed to load: ", ...CANCELLED]

export function partName(path: string) {
  const base = path.split(/[\\/]/).pop() ?? path
  const ext = asmExtOf(base) ?? partExtOf(base)
  return ext ? base.slice(0, -ext.length) : base.replace(/\.json$/i, "")
}

/** The folder beside the notes where pictures of framed or drawn areas go: 「盒子.notes」. */
export const notesDir = (path: string) => notesPath(path).replace(/\.json$/i, "")

/** At most this many pictures with get_notes (the newest). */
const MAX_NOTE_IMAGES = 4

const toBase64 = (bytes: Uint8Array) => {
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

export function notesPath(path: string) {
  // An assembly's notes don't share a name with a part of the same name next to it.
  const asm = asmExtOf(path)
  if (asm) return path.slice(0, -asm.length) + ".asm" + NOTES_EXT
  const part = partExtOf(path)
  return part ? path.slice(0, -part.length) + NOTES_EXT : path.replace(/\.json$/i, "") + NOTES_EXT
}

/**
 * A part path as given by a caller: made absolute against its directory, `.` and repeated
 * separators dropped, `.turnery.json` added when there's no `.json`. `..` stays: after a symlinked
 * folder it means the link target's parent, so only the file system (`Files.canonical`) resolves it.
 */
export function normalizePartPath(path: string, cwd?: string) {
  let p = path.trim().replace(/\\/g, "/")
  if (!/^([A-Za-z]:)?\//.test(p) && cwd) p = `${cwd.replace(/\\/g, "/").replace(/\/+$/, "")}/${p}`
  const drive = /^[A-Za-z]:/.exec(p)?.[0] ?? ""
  const parts = p
    .slice(drive.length)
    .split("/")
    .filter((seg) => seg && seg !== ".")
  p = `${drive}/${parts.join("/")}`
  if (!/\.json$/i.test(p)) p += PART_EXT
  return p
}

/** A part or assembly file's text. `newer`: it is from a newer format, so this version must not write it. */
export function parseTree(text: string): { ok: true; tree: Tree } | { ok: false; error: string; newer?: true } {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: ta(`JSON 格式错误：${(e as Error).message}`, `Invalid JSON: ${(e as Error).message}`) }
  }
  const newer = newerFormat(raw)
  if (newer) return { ok: false, error: newer, newer: true }
  const parsed = Tree.safeParse(withoutHeader(raw))
  if (!parsed.success) return { ok: false, error: issuesText(parsed.error.issues.slice(0, 5)) }
  return { ok: true, tree: parsed.data }
}

/** The two kinds of agent that are told what changed since their last call; each keeps its own place. */
type Reader = "agent" | "assistant"
const readerOf = (actor: Actor): Reader | null => (actor === "agent" || actor === "assistant" ? actor : null)
/** How a change by someone else is introduced to an agent. */
const BY = (a: Actor) =>
  ({
    user: ta("用户在窗口里", "The user, in the window"),
    file: ta("文件被直接修改", "The file, edited directly"),
    agent: ta("另一个 agent（通过 MCP）", "Another agent (over MCP)"),
    assistant: ta("窗口里的内置助手", "The built-in assistant in the window"),
  })[a]
/** Who did it, in a sentence (the Chinese runs straight into what they did: 「另一个 agent 删除备注 n2」). */
const WHO = (a: Actor) => ({ user: ta("用户", "the user"), file: ta("文件", "the file"), agent: ta("另一个 agent ", "another agent"), assistant: ta("内置助手", "the built-in assistant") })[a]

/** A part being opened: who opened it (the window's own loads give way when it opens another). */
type Loading = Omit<LoadState, "progress"> & { by?: Actor }

export class Engine {
  private loading: Loading | null = null
  /** The load the person cancelled: its steps stop as soon as they see it. */
  private stopping: Loading | null = null
  /** Only the last plain window navigation waiting behind a cancelled build is still wanted. */
  private navigation = 0
  private docs = new Map<string, Doc>()
  private active: string | null = null
  private sessions = new Map<string, string>()
  private listeners = new Set<(e: EngineEvent) => void>()
  private chain: Promise<unknown> = Promise.resolve()
  /** The person's coalescing edits (COALESCED) queued or running, by part. */
  private waiting = new Map<string, number>()
  /** After dispose: changes on disk are no longer followed (the CLI exits as soon as its command is done). */
  private disposed = false
  /** The tree each part's kernel last built (absent: it must build again). */
  private built = new Map<string, Tree>()
  /** The part whose kernel the next kernel calls go to. */
  private slot: string | null = null
  /** Which part's files (and versions) the kernel holds for `import`. */
  /** Per part: what its kernel was last handed (files, components, context), to skip handing it again. */
  private assetsKeys = new Map<string, string>()
  /** Shared parameter files written by this engine, as written (their watchers then see no change). */
  /** What the engine itself last wrote to a path, and for whom: a watcher seeing it again is that change, not someone else's. */
  private wrote = new Map<string, { text: string; actor: CallContext["actor"] }>()
  private agent: AgentActivity = { busy: false, tool: null, at: null }
  private pending: { request: PickRequest; waiters: ((a: PickAnswer | null) => void)[] } | null = null
  /** A pick the person answered after the agent stopped waiting: handed over on the next identical request. */
  private late: { path: string; prompt: string; answer: PickAnswer } | null = null
  private recent: string[]
  private opts: EngineOptions
  /** The project folder and what's in it (see project.ts). */
  private project: Scan | null = null
  private createdFolders = new Set<string>()
  private scanCache: ScanCache = new Map()

  constructor(opts: EngineOptions) {
    this.opts = opts
    this.recent = opts.recent ?? []
    if (opts.history) this.startHistory(opts)
  }

  // ------------------------------------------------------------------ events

  on(cb: (e: EngineEvent) => void) {
    this.listeners.add(cb)
    return () => void this.listeners.delete(cb)
  }

  private emit(e: EngineEvent) {
    for (const cb of this.listeners) {
      try {
        cb(e)
      } catch {
        /* a listener's failure isn't the engine's */
      }
    }
  }

  private emitSnapshot() {
    this.emit({ type: "snapshot", snapshot: this.snapshot() })
  }

  /** Snapshot first: the window keeps the doc only when it's the active part, so it must know which that is. */
  private emitDoc(doc: Doc) {
    this.emitSnapshot()
    this.emit({ type: "doc", doc: this.state(doc) })
  }

  /** The kernel came up or failed: the host tells the engine, the engine tells the window. */
  kernelChanged() {
    this.emitSnapshot()
  }

  kernelDiagnostics(path: string, report: BuildReport) {
    const doc = this.docs.get(path)
    if (!doc) return
    // The checks ran the whole build again on the side: the time to show is still the time the model took.
    doc.report = doc.report && !doc.report.paramError ? { ...report, ms: doc.report.ms } : report
    this.emitDoc(doc)
  }

  /**
   * Stable geometry arrives before exact checks finish in the kernel worker. `path`: the part it is of
   * (a preview of a load that was cancelled is never put on the part opened next).
   */
  kernelPreview(display: DisplayData, path?: string) {
    if (this.stopping === this.loading || (path !== undefined && path !== this.loading?.path)) return
    const doc = this.docs.get(this.loading?.path ?? "")
    if (!doc) return
    doc.preview = display
    this.emitDoc(doc)
  }

  // ------------------------------------------------------------------- state

  snapshot(): Snapshot {
    const parts: PartSummary[] = [...this.docs.values()].map((d) => ({
      path: d.path,
      name: d.name,
      features: d.tree.features.length,
      openNotes: d.notes.notes.filter((n) => n.status === "open").length,
      // A cancelled load isn't something wrong with the file.
      error: CANCELLED.some((p) => d.error?.startsWith(p)) ? undefined : d.error,
      kind: isAssembly(d.path) ? ("assembly" as const) : ("part" as const),
    }))
    const l = this.loading
    const loading: LoadState | null = l
      ? { path: l.path, name: l.name, startedAt: l.startedAt, progress: this.opts.kernel.progress, cancellable: Boolean(l.cancellable && this.opts.kernel.cancel && this.stopping !== l), ...(l.cancellable ? { switchable: l.by === "user" } : { rebuild: true }) }
      : null
    return { parts, active: this.active, kernel: this.opts.kernel.phase, agent: { ...this.agent }, project: this.projectSummary(), loading, ...(this.opts.history ? { history: this.historyState() } : {}), ...(this.opts.library ? { library: true } : {}), ...(this.opts.spaces ? { space: this.spaceView && { ...this.spaceView, syncing: this.syncing } } : {}) }
  }

  private projectSummary(): ProjectSummary | null {
    const p = this.project
    if (!p) return null
    return {
      root: p.root,
      name: p.manifest?.name || baseName(p.root),
      truncated: p.truncated,
      folders: visibleFolders(p, this.createdFolders),
      files: p.entries.map((e) => {
        const doc = this.docs.get(e.path)
        return {
          ...e,
          features: doc ? doc.tree.features.length : e.features,
          info: doc ? doc.tree.info : e.info,
          open: Boolean(doc),
          openNotes: doc ? doc.notes.notes.filter((n) => n.status === "open").length : 0,
        }
      }),
    }
  }

  docState(path?: string | null): DocState | null {
    const doc = this.docs.get(path ?? this.active ?? "")
    return doc ? this.state(doc) : null
  }

  /** The project folder, if any: the app sends an agent's calls about files in it to this engine. */
  get projectRoot() {
    return this.project?.root ?? null
  }

  /** This engine has the file open, or it lies in its project. */
  owns(path: string) {
    const p = this.partKey(path)
    return this.docs.has(p) || Boolean(this.project && inside(this.project.root, p))
  }

  /** Nothing open: a window on the start page, free to take a project. */
  get empty() {
    return !this.project && this.docs.size === 0 && !this.loading
  }

  get recentParts() {
    return [...this.recent]
  }

  pickRequest() {
    return this.pending?.request ?? null
  }

  private state(doc: Doc): DocState {
    return {
      path: doc.path,
      name: doc.name,
      tree: this.windowTree(doc),
      kind: isAssembly(doc.path) ? "assembly" : "part",
      shared: doc.tree.uses ? { file: doc.tree.uses, names: Object.keys(doc.shared?.params ?? {}), error: doc.shared?.error } : undefined,
      context: doc.context ? { assembly: doc.context, name: partName(doc.context) } : undefined,
      rev: doc.rev,
      report: doc.report,
      preview: doc.preview,
      canUndo: doc.undo.length > 0,
      canRedo: doc.redo.length > 0,
      changes: doc.changes.slice(0, 50),
      notes: doc.notes.notes,
      nextNote: doc.notes.next,
      error: doc.error,
    }
  }

  // ---------------------------------------------------------------- commands

  /** Run one command. Everything that touches the kernel or a part runs one at a time. */
  async run(name: string, input: unknown, ctx: CallContext): Promise<CommandResult> {
    const spec = COMMAND.get(name)
    const allowed =
      spec && (spec.audience === "both" || (ctx.actor === "user" ? spec.audience === "user" || WINDOW_OK.has(name) : spec.audience === "agent"))
    if (!spec || !allowed) return fail(ta(`没有这个命令：${name}`, `No such command: ${name}`))
    const parsed = spec.input.safeParse(input ?? {})
    if (!parsed.success) return fail(ta(`参数不对：`, `Invalid input: `) + issuesText(parsed.error.issues))
    const data = parsed.data as Record<string, unknown>
    if (name === "guide") return { ok: true, text: AGENT_GUIDE }
    try {
      // A window call describes the document on screen. Keep its identity across the queue:
      // resolveDoc would otherwise load a closed file again, even just to check library status.
      // Explicit file calls (including --part without an open document) can still load by path.
      const current = ctx.actor === "user" && ctx.part && (ctx.currentOnly || ctx.part === this.active) ? ctx.part : null
      const shown = current ? this.docs.get(current) : null
      if (current && (!shown || current !== this.active)) return cancelled()
      const visit = name === "open_part" && ctx.actor === "user" && !data.create ? ++this.navigation : null
      // The person opens another part while one is still loading: that load stops, so this one needn't wait for it.
      if (name === "open_part" && ctx.actor === "user" && this.loading?.by === "user" && this.loading.path !== this.partKey(String(data.path ?? ""), ctx.cwd)) void this.cancelLoading()
      // Waits for the person outside the queue (and without "agent busy"): the window answers through kernel calls.
      if (name === "request_pick") return await this.requestPick(data, ctx)
      // The network can take a while: only the steps that write the project wait in the queue.
      if (name === "space_status" || name === "space_sync" || name === "space_resolve" || name === "space_sides") return await this.spaceCommand(name, data, ctx)
      if (name === "space_list" || name === "space_projects" || name === "space_open") return await this.spaceAgent(name, data, ctx)
      const key = ctx.actor === "user" && COALESCED.has(name) ? this.partKey(ctx.part ?? this.active ?? "", ctx.cwd) : null
      if (key) this.waiting.set(key, (this.waiting.get(key) ?? 0) + 1)
      try {
        return await this.track(ctx, name, () => this.exclusive(async () => {
          if (visit !== null && visit !== this.navigation) return cancelled()
          if (current && visit === null && (this.active !== current || this.docs.get(current) !== shown)) return cancelled()
          return this.runLocked(name, data, ctx)
        }))
      } finally {
        if (key) {
          const left = (this.waiting.get(key) ?? 1) - 1
          if (left > 0) this.waiting.set(key, left)
          else this.waiting.delete(key)
        }
      }
    } catch (e) {
      if (e instanceof BuildStopped) return cancelled()
      return fail(e instanceof InputError ? e.message : ta(`出错了：${(e as Error)?.message ?? e}`, `Error: ${(e as Error)?.message ?? e}`))
    }
  }

  /**
   * The person's edit of this part that a newer one already waits behind (typing a value, then the next one
   * while the first still builds): it changes the tree, file and undo as usual but isn't built.
   */
  private superseded(doc: Doc, name: string, ctx: CallContext) {
    return ctx.actor === "user" && COALESCED.has(name) && (this.waiting.get(doc.path) ?? 0) > 1
  }

  /**
   * Stop opening the part that is loading (the person cancelled, or opened another one): its rebuild stops
   * and the window is free at once. The part stays open, marked as not loaded; opening it again carries on
   * (the steps built so far are kept). Edits being applied aren't stopped. True: there was a load to stop.
   */
  async cancelLoading(): Promise<boolean> {
    const load = this.loading
    if (!load?.cancellable || !this.opts.kernel.cancel || this.stopping === load) return false
    this.stopping = load
    this.emitSnapshot()
    const how = await this.opts.kernel.cancel()
    // A kernel started afresh holds no part: the next one used is handed its files and tree again.
    if (how === "reset") {
      this.slot = null
      this.built.clear()
      this.assetsKeys.clear()
    }
    return true
  }

  /** The load under way was cancelled: stop before the next long step. */
  private checkStop() {
    if (this.stopping && this.stopping === this.loading) throw new BuildStopped()
  }

  private async track(ctx: CallContext, name: string, fn: () => Promise<CommandResult>) {
    const who = readerOf(ctx.actor)
    if (!who) return fn()
    this.agent = { busy: true, tool: name, at: Date.now(), who }
    this.emitSnapshot()
    try {
      return await fn()
    } finally {
      this.agent = { busy: false, tool: name, at: Date.now(), who }
      this.emitSnapshot()
    }
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const job = this.chain.then(fn)
    this.chain = job.catch(() => undefined)
    return job
  }

  /**
   * A file changed on disk: follow it in turn with the commands, unless the engine was disposed
   * meanwhile (a write of our own can be reported just after). Nobody waits for the result, so a
   * failure (the kernel closed or crashed) is dropped; the next command reports the state.
   */
  private onDisk(fn: () => Promise<void>) {
    if (this.disposed) return
    this.exclusive(() => (this.disposed ? Promise.resolve() : fn())).catch(() => {})
  }

  private async runLocked(name: string, input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    this.curActor = ctx.actor
    try {
      const refused = this.previewBlocks(name, input)
      if (refused) return fail(refused)
      if (HISTORY_COMMANDS.has(name)) await this.projectForHistory(ctx, input)
      if (name === "history") return await this.historyText(input as { version?: string; path?: string; limit?: number })
      if (name === "restore_version") return await this.restoreVersion(input as { version: string; path?: string }, ctx)
      if (name === "versions") return await this.versionsJson(input as { path?: string; limit?: number })
      if (name === "save_version") return await this.saveVersionCommand(input as { message: string; milestone?: boolean }, ctx)
      if (name === "preview_version") return await this.previewVersion(input as { version: string }, ctx)
      if (name === "leave_preview") return await this.leavePreview()
      if (name.startsWith("library_")) return await this.libraryCommand(name, input, ctx)
      if (name === "open_part") return await this.openPart(input as { path: string; create?: boolean; template?: string; context?: string }, ctx)
      if (name === "list_parts") return await this.listParts()
      if (name === "open_project") return await this.openProject(input as { path: string; create?: boolean }, ctx)
      if (name === "template") return await this.template(input as { id?: string; into?: string }, ctx)
      if (name === "open_package") return await this.openPackage(input as { path: string; into?: string }, ctx)
      if (name === "scan_project") return await this.rescan()
      if (name === "add_part") return await this.addPart(input as Parameters<Engine["addPart"]>[0], ctx)
      if (name === "close_part") return this.closePart(this.partKey(String(input.path)))
      if (name === "close_project") return this.closeProject()
      if (name === "rename_file") return await this.renameFile(input as { path: string; name: string }, ctx)
      if (name === "move_file") return await this.moveFile(input as { paths: string[]; to: string }, ctx)
      if (name === "make_folder") return await this.makeFolder(input as { path: string })
      // set_info names the file it is about (the others work on the one in front): one that isn't open is written without opening it.
      if (name === "set_info" && typeof input.path === "string" && input.path) {
        const abs = this.partKey(input.path, ctx.cwd)
        if (!this.docs.has(abs)) return await this.setInfoFile(abs, input as { info?: InfoChange; component?: string }, ctx)
        ctx = { ...ctx, part: abs }
      }
      const doc = await this.resolveDoc(ctx)
      if (!doc) return fail(ta("还没有打开零件：先用 open_part（path 写零件文件，新零件加 create: true）。", "No part is open yet: call open_part first (path: the part file; add create: true for a new part)."))
      if (this.isPreviewPath(doc.path) && !PREVIEW_OK.has(name)) return fail(PREVIEW_READ_ONLY())
      // Catch up with the file first: an editor may have saved it a moment ago (the watcher is debounced).
      await this.fileChanged(doc)
      // Refused before anything runs: undo, shared parameters, an assembly's parts would be touched before adopt's own check.
      if (doc.newer && !READS_ONLY.has(name)) return fail(doc.newer)
      // get_notes lists the new notes itself.
      const reader = readerOf(ctx.actor)
      const elsewhere = reader && name !== "get_notes" ? this.newNotesElsewhere(doc, reader) : null
      const notice = reader ? [this.noticeFor(doc, reader, name === "get_notes"), elsewhere?.text ?? ""].filter(Boolean).join("\n") : ""
      let res = await this.onDoc(doc, name, input, ctx)
      if (doc.conflict) {
        doc.conflict = false
        res = {
          ok: false,
          text: `${res.text}\n\n${ta(
            "⚠ 这次修改期间，文件被别人保存过：已经以文件里的版本为准，刚才的改动没有写进文件（undo 可以找回）。",
            "⚠ Someone else saved the file while this change ran: the version in the file now stands, and this change was not written to the file (undo brings it back).",
          )}`,
        }
      }
      if (reader) {
        this.markSeen(doc, reader)
        // Only now: a call that throws returns without the notice, and it comes again next time.
        if (elsewhere) this.toldOf(elsewhere.list, reader)
      }
      return notice ? { ...res, text: `${notice}\n\n${res.text}` } : res
    } catch (e) {
      if (e instanceof InputError) return fail(e.message)
      if (e instanceof BuildStopped) return cancelled()
      return fail(ta(`出错了：${(e as Error)?.message ?? e}`, `Error: ${(e as Error)?.message ?? e}`))
    }
  }

  private async onDoc(doc: Doc, name: string, input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    if (name === "set_params" && (doc.tree.uses || input.shared)) return this.setParams(doc, input, ctx)
    if (name === "share_params") return this.shareParams(doc, input as { file?: string; create?: boolean; move?: string[]; stop?: boolean }, ctx)
    if (FEATURE_TOOLS.has(name)) {
      const asm = isAssembly(doc.path)
      if (name === "component" && !asm)
        return fail(
          ta(
            `零件文件里不能放 component。新建一个装配文件（open_part，路径以 ${ASM_EXT} 结尾，create: true），在那里放零件`,
            `A part file can’t hold a component. Create an assembly file (open_part with a path ending in ${ASM_EXT}, create: true) and put the parts there`,
          ),
        )
      if (asm && name !== "component")
        return fail(
          ta(
            "装配里只能放零件（component）。要改零件的形状，用 open_part 打开它的文件（加 context 写这个装配文件，就能看着其他零件改）",
            "An assembly can only hold parts (component). To change a part’s shape, open its file with open_part (set context to this assembly file to edit it with the other parts in view)",
          ),
        )
    }
    if (name === "inspect" && input.what === "tree") return { ok: true, text: treeText(doc.tree, await this.ensureKernel(doc), this.sharedOf(doc)) }
    if (STUDIO_TOOL_NAMES.has(name)) {
      const later = this.superseded(doc, name, ctx)
      // The window's edits build their own tree next: catching the kernel up on the last one first (an
      // edit that a newer one superseded) would build it for nothing.
      if (!(ctx.actor === "user" && COALESCED.has(name))) await this.ensureKernel(doc)
      // With shared parameters merged in, so expressions that use them check out; saved without them.
      const before = this.effective(doc, doc.tree)
      const run = await executeTool(later ? this.unbuilt(doc) : this.port(doc, name !== "check"), before, name, input)
      if (run.tree !== before) await this.adopt(doc, this.unshare(doc, run.tree), ctx.actor, later ? { unbuilt: true } : { report: run.report })
      else if (run.report) {
        doc.report = run.report
        // Built with the shared parameters merged in: the same build as the part's own tree.
        if (this.built.get(doc.path) === before) this.built.set(doc.path, doc.tree)
        this.emitDoc(doc)
      }
      return { ok: run.output.ok, text: run.output.text }
    }
    switch (name) {
      case "design_review":
      case "fit_budget":
      case "test_coupon": {
        if (doc.error) return fail(doc.error)
        // A shared file may have changed before its debounced watcher runs.
        const shared = doc.tree.uses ? await loadShared(this.opts.files, doc.path, doc.tree.uses) : null
        if (shared?.error) return fail(shared.error)
        const tree = effectiveTree(doc.tree, shared)
        if (name === "fit_budget") return { ok: true, text: fitBudget(input as Parameters<typeof fitBudget>[0], resolveParams(tree.params)) }
        if (name === "design_review") {
          doc.shared = shared
          const report = await this.remeasure(doc)
          return { ok: true, text: designReview(doc.name, tree, report, input as Parameters<typeof designReview>[3]) }
        }
        return this.openCoupon(doc.path, tree, String(input.into), ctx)
      }
      case "get_state":
        return { ok: true, text: await this.stateText(doc, readerOf(ctx.actor)) }
      case "set_tree":
      case "edit_tree": {
        const base = input.base_rev as number | undefined
        // The window tells this one from other failures by its start (use-desktop.ts): 「模型已经是」 / "The model is already at version".
        if (base !== undefined && base !== doc.rev)
          return fail(ta(`模型已经是第 ${doc.rev} 版了（你基于第 ${base} 版）：先用 get_state 看最新的，再改。`, `The model is already at version ${doc.rev} (you based this on version ${base}): call get_state to see the latest, then change it.`))
        const group = name === "edit_tree" ? (input.group as string | undefined) : undefined
        await this.adopt(doc, keepInfo(doc.tree, await this.stripShared(doc, input.tree as Tree, ctx)), ctx.actor, { group, unbuilt: this.superseded(doc, name, ctx) })
        return { ok: this.allOk(doc), text: `${ta(`已替换特征树（第 ${doc.rev} 版）。`, `Replaced the feature tree (version ${doc.rev}).`)}\n${this.treeOut(doc)}` }
      }
      case "move_feature": {
        const by = input.by as number
        let tree = doc.tree
        for (let i = 0; i < Math.abs(by); i++) tree = moveFeature(tree, String(input.id), by < 0 ? -1 : 1)
        if (tree === doc.tree) return { ok: true, text: ta("顺序没变。", "The order didn’t change.") }
        await this.adopt(doc, tree, ctx.actor)
        return { ok: this.allOk(doc), text: this.treeOut(doc) }
      }
      case "undo":
      case "redo":
        return this.undoRedo(doc, name, ctx)
      case "set_appearance":
        return this.setAppearance(doc, input as Parameters<Engine["setAppearance"]>[1], ctx)
      case "set_info":
        return this.setInfo(doc, input as { info?: InfoChange; component?: string }, ctx)
      case "look":
        return this.look(doc, input)
      case "measure": {
        await this.ensureKernel(doc)
        const a = await this.one(input.a as Target)
        const b = input.b ? await this.one(input.b as Target) : undefined
        const res = await this.opts.kernel.measure(b ? [a, b] : [a])
        if (!res) return fail(ta("量不了：还没有实体。", "Nothing to measure: there is no solid yet."))
        return { ok: true, text: measureText(res) }
      }
      case "export":
        return this.exportPart(doc, input as ExportInput, ctx)
      case "get_notes": {
        const who = readerOf(ctx.actor)
        if (who) doc.seen[who].note = Math.max(doc.seen[who].note, ...doc.notes.notes.map((n) => n.n))
        const all = input.status === "all"
        const list = doc.notes.notes.map((n) => (n.region?.image ? { ...n, region: { ...n.region, image: this.noteImagePath(doc, n.region.image) } } : n))
        // The pictures of areas framed or drawn on (open ones), so the agent sees what was marked.
        const shown = list.filter((n) => n.region?.image && (all || n.status === "open")).slice(-MAX_NOTE_IMAGES)
        const images = (await Promise.all(shown.map((n) => this.dataUrl(n.region!.image!)))).filter((x): x is string => !!x)
        const own = notesText(list, all, kindWord(doc.path), this.opts.spaces?.identity()?.login ?? null)
        const attached = images.length ? ta(`附了 ${images.length} 张框选或画笔标注时的画面（按备注顺序）。`, `Attached ${plural(images.length, "picture")} of the view when an area was framed or drawn on (in note order).`) : ""
        const context = await this.contextNotes(doc, all, who)
        const text = [own, context, this.notesElsewhereText(doc, who), attached].filter(Boolean).join("\n\n")
        return { ok: true, text, ...(images.length ? { images } : {}) }
      }
      case "resolve_note": {
        const note = doc.notes.notes.find((n) => n.id === input.id)
        if (!note) return fail(ta(`没有备注 ${input.id}。用 get_notes 看有哪些。`, `No note ${input.id}. Call get_notes to see which notes there are.`))
        if (input.reopen) {
          note.status = "open"
          note.resolvedAt = undefined
        } else {
          note.status = "resolved"
          note.resolvedAt = Date.now()
        }
        this.noteStatusBy(doc, note, ctx.actor)
        if (typeof input.reply === "string" && input.reply.trim()) note.reply = input.reply.trim()
        const replied = note.reply && !input.reopen
        this.logNote(
          doc,
          ctx.actor,
          ta(`${input.reopen ? "重新打开" : "处理完"}备注 ${note.id}${replied ? `：${note.reply}` : ""}`, `${input.reopen ? "reopened" : "resolved"} note ${note.id}${replied ? `: ${note.reply}` : ""}`),
        )
        await this.saveNotes(doc)
        this.emitDoc(doc)
        const open = doc.notes.notes.filter((n) => n.status === "open").length
        return {
          ok: true,
          text: ta(`${note.id} ${note.status === "open" ? "已重新打开" : "已标为已处理"}。还有 ${open} 条未处理。`, `${note.id} ${note.status === "open" ? "reopened" : "marked as resolved"}. ${open} still open.`),
        }
      }
      case "show":
        return this.show(doc, input)
      case "rename_part":
        return this.renamePart(doc, input as { id: string; name: string }, ctx)
      case "add_note": {
        const about = { parts: input.parts, feature: input.feature, name: input.name, point: input.point, part: input.part, region: input.region } as NoteAbout
        const author = this.spaceLogin(doc.path)
        const id = author ? noteId(doc.notes.next) : `n${doc.notes.next}`
        const image = about.region?.image ? await this.saveNoteImage(doc, id, about.region.image) : undefined
        const note = newNote(doc.notes, (input.pick as unknown as PickInfo | undefined) ?? null, String(input.text ?? ""), about, image, { id, author })
        doc.notes = { next: note.n + 1, notes: [...doc.notes.notes, note] }
        this.logNote(doc, ctx.actor, ta(`记下备注 ${note.id}「${clip(note.text) || "只点了位置"}」`, `added note ${note.id} “${clip(note.text) || "only a point"}”`), "added")
        await this.saveNotes(doc)
        this.emitDoc(doc)
        return { ok: true, text: ta(`已记下备注 ${note.id}。`, `Added note ${note.id}.`) }
      }
      case "update_note": {
        const note = doc.notes.notes.find((n) => n.id === input.id)
        if (!note) return fail(ta(`没有备注 ${input.id}`, `No note ${input.id}`))
        if (input.remove) {
          doc.notes = { ...doc.notes, notes: doc.notes.notes.filter((n) => n !== note) }
          this.logNote(doc, ctx.actor, ta(`删除备注 ${note.id}`, `removed note ${note.id}`))
        } else {
          if (typeof input.text === "string" && input.text.trim() !== note.text) {
            note.text = input.text.trim()
            note.editedAt = Date.now()
            this.logNote(doc, ctx.actor, ta(`改了备注 ${note.id}：「${clip(note.text) || "（没写字）"}」`, `edited note ${note.id}: “${clip(note.text) || "(no text)"}”`))
          }
          if (input.status && input.status !== note.status) {
            note.status = input.status as "open" | "resolved"
            note.resolvedAt = note.status === "resolved" ? Date.now() : undefined
            this.noteStatusBy(doc, note, ctx.actor)
            this.logNote(doc, ctx.actor, ta(`把备注 ${note.id} 标为${note.status === "resolved" ? "已处理" : "未处理"}`, `marked note ${note.id} as ${note.status === "resolved" ? "resolved" : "open"}`))
          }
        }
        await this.saveNotes(doc)
        this.emitDoc(doc)
        return { ok: true, text: ta("已更新备注。", "Updated the note.") }
      }
    }
    return fail(ta(`没有这个命令：${name}`, `No such command: ${name}`))
  }

  // ------------------------------------------------------- shared params

  /**
   * set_params on a part with a shared parameter file: names the file holds (or all, with shared: true)
   * are written there and every open part using it rebuilds; the rest go to the part's own table.
   */
  private async setParams(doc: Doc, input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    const set = (input.set as Record<string, number | string> | undefined) ?? {}
    const remove = (input.remove as string[] | undefined) ?? []
    const notes = (input.notes as Record<string, string> | undefined) ?? {}
    const toShared = input.shared === true
    const sh = doc.shared
    if (toShared && !sh) return fail(ta("这个零件还没有共享参数文件：先用 share_params 指定一个（例如 pen.params.json）", "This part has no shared parameter file yet: name one with share_params first (e.g. pen.params.json)"))
    if (sh?.error) return fail(sh.error)
    const inShared = (k: string) => toShared || (!!sh && k in sh.params)
    const pick = <T,>(o: Record<string, T>, keep: boolean) => Object.fromEntries(Object.entries(o).filter(([k]) => inShared(k) === keep))
    const sharedSet = pick(set, true)
    const sharedRemove = remove.filter((k) => !!sh && k in sh.params)
    const sharedNotes = pick(notes, true)
    const lines: string[] = []
    if (sh && (Object.keys(sharedSet).length || sharedRemove.length || Object.keys(sharedNotes).length)) {
      const apply = (cur: { params: Shared["params"]; notes: Record<string, string> }) => {
        const params = { ...cur.params, ...sharedSet }
        const pnotes = { ...cur.notes, ...sharedNotes }
        for (const k of sharedRemove) {
          delete params[k]
          delete pnotes[k]
        }
        return { params, notes: pnotes }
      }
      try {
        resolveParams({ ...doc.tree.params, ...apply({ params: sh.params, notes: sh.notes }).params })
      } catch (e) {
        return fail(ta(`参数不对：${(e as Error).message}`, `Invalid parameters: ${(e as Error).message}`))
      }
      const users = await this.writeShared(sh, apply, ctx)
      const what = [...Object.entries(sharedSet).map(([k, v]) => `${k} = ${v}`), ...sharedRemove.map((k) => ta(`删除 ${k}`, `removed ${k}`))].join(ta("，", ", ")) || ta("参数说明", "parameter notes")
      const names = users.map((d) => d.name)
      lines.push(
        ta(
          `共享参数（${sh.file}）：${what}。${users.length > 1 ? `用到它的 ${names.join("、")} 都已重建。` : ""}`,
          `Shared parameters (${sh.file}): ${what}.${users.length > 1 ? ` Rebuilt everything that uses it: ${names.join(", ")}.` : ""}`,
        ),
      )
    }
    const own = { set: pick(set, false), remove: remove.filter((k) => !sharedRemove.includes(k)), notes: pick(notes, false) }
    if (Object.keys(own.set).length || own.remove.length || Object.keys(own.notes).length) {
      // Checked against the merged table (own parameters may use shared ones), saved without the shared ones.
      const eff = this.effective(doc, doc.tree)
      const run = await executeTool(this.port(doc), eff, "set_params", own)
      if (run.tree !== eff) await this.adopt(doc, this.unshare(doc, run.tree), ctx.actor, { report: run.report })
      lines.push(run.output.text)
    } else lines.push(this.treeOut(doc))
    const shadow = shadowed(doc.tree, doc.shared)
    if (shadow.length) lines.push(shadowWarning(shadow))
    const clash = sharedNameClash(doc.shared)
    if (clash) lines.push(`⚠ ${clash}`)
    return { ok: this.allOk(doc), text: lines.join("\n") }
  }

  /**
   * Change a shared parameter file and rebuild every open part that uses it. The change applies to the
   * file as it is on disk now (someone may have edited it since it was loaded). Returns those parts.
   */
  private async writeShared(sh: Shared, change: (cur: { params: Shared["params"]; notes: Record<string, string> }) => { params: Shared["params"]; notes: Record<string, string> }, ctx: CallContext) {
    const latest = await loadShared(this.opts.files, sh.path, sh.path.split(/[\\/]/).pop()!)
    if (latest.error && latest.text !== null) throw new InputError(latest.error)
    const { params, notes } = change(latest.text === null ? { params: {}, notes: {} } : { params: latest.params, notes: latest.notes })
    // Checked as it will be written: the file on disk may differ from what was checked before.
    try {
      resolveParams(params)
    } catch (e) {
      throw new InputError(ta(`共享参数不对，没有写入 ${sh.file}：${(e as Error).message}`, `Invalid shared parameters, so nothing was written to ${sh.file}: ${(e as Error).message}`))
    }
    const text = sharedText({ params, notes })
    this.wrote.set(sh.path, { text, actor: ctx.actor })
    await this.opts.files.write(sh.path, text)
    const users = [...this.docs.values()].filter((d) => d.shared?.path === sh.path || d.context)
    for (const d of users) {
      if (d.shared?.path === sh.path) await this.refreshShared(d)
      d.rev += 1
      d.changes = [{ rev: d.rev, actor: ctx.actor, at: Date.now(), summary: ta(`改了共享参数 ${sh.file}`, `changed the shared parameters in ${sh.file}`), seq: ++d.seq }, ...d.changes].slice(0, MAX_CHANGES)
      this.built.delete(d.path)
    }
    this.assetsKeys.clear()
    const active = users.find((d) => d.path === this.active) ?? users[0]
    if (active) {
      await this.ensureKernel(active, true)
      this.emitDoc(active)
    }
    return users.filter((d) => d.shared?.path === sh.path)
  }

  /** Start using a shared parameter file (creating it, moving some of the part's own parameters into it), or stop. */
  private async shareParams(doc: Doc, input: { file?: string; create?: boolean; move?: string[]; stop?: boolean }, ctx: CallContext): Promise<CommandResult> {
    if (input.stop) {
      if (!doc.tree.uses) return { ok: true, text: ta("这个零件本来就没有用共享参数文件。", "This part doesn’t use a shared parameter file anyway.") }
      const { uses: _drop, ...rest } = doc.tree
      void _drop
      // The values in use: the shared ones won, so they stay.
      const kept = { ...doc.tree.params, ...(doc.shared?.params ?? {}) }
      const keptNotes = { ...(doc.tree.paramNotes ?? {}), ...(doc.shared?.notes ?? {}) }
      const summary = ta(`不再用共享参数文件 ${doc.tree.uses}（参数抄回零件里）`, `stopped using the shared parameter file ${doc.tree.uses} (parameters copied back into the part)`)
      await this.adopt(doc, { ...rest, params: kept, paramNotes: Object.keys(keptNotes).length ? keptNotes : undefined }, ctx.actor, { summary })
      const done = ta("已停用共享参数文件，共享参数的当前值抄回了零件自己的参数表。", "Stopped using the shared parameter file. The current values of the shared parameters were copied back into the part’s own parameter table.")
      return { ok: this.allOk(doc), text: `${done}\n${this.treeOut(doc)}` }
    }
    const file = input.file?.trim()
    if (!file) return fail(ta("file 写共享参数文件的路径，相对零件文件所在的文件夹，例如 pen.params.json", "file: the path of the shared parameter file, relative to the folder the part file is in, e.g. pen.params.json"))
    const abs = besides(doc.path, file)
    let sh = await loadShared(this.opts.files, doc.path, file)
    if (sh.text === null) {
      if (!input.create) return fail(ta(`没有 ${abs}。要新建就设 create: true`, `${abs} doesn’t exist. To create it, set create: true`))
      await this.opts.files.write(abs, sharedText({ params: {}, notes: {} }))
      sh = await loadShared(this.opts.files, doc.path, file)
    }
    if (sh.error) return fail(sh.error)
    const move = input.move ?? []
    const missing = move.filter((k) => !(k in doc.tree.params))
    if (missing.length) return fail(ta(`零件里没有参数 ${missing.join("、")}`, `The part has no parameter ${missing.join(", ")}`))
    let tree: Tree = { ...doc.tree, uses: file }
    if (move.length) {
      const params = { ...sh.params, ...Object.fromEntries(move.map((k) => [k, doc.tree.params[k]])) }
      const notes = { ...sh.notes, ...Object.fromEntries(move.flatMap((k) => (doc.tree.paramNotes?.[k] ? [[k, doc.tree.paramNotes[k]]] : []))) }
      const own = Object.fromEntries(Object.entries(doc.tree.params).filter(([k]) => !move.includes(k)))
      const ownNotes = Object.fromEntries(Object.entries(doc.tree.paramNotes ?? {}).filter(([k]) => !move.includes(k)))
      tree = { ...tree, params: own, paramNotes: Object.keys(ownNotes).length ? ownNotes : undefined }
      await this.writeShared(sh, (cur) => ({ params: { ...cur.params, ...Object.fromEntries(move.map((k) => [k, params[k]])) }, notes: { ...cur.notes, ...Object.fromEntries(Object.entries(notes).filter(([k]) => move.includes(k))) } }), ctx)
    }
    await this.adopt(doc, tree, ctx.actor, { summary: ta(`用共享参数文件 ${file}${move.length ? `，移进去 ${move.join("、")}` : ""}`, `started using the shared parameter file ${file}${move.length ? `, moved ${move.join(", ")} into it` : ""}`) })
    const shadow = shadowed(doc.tree, doc.shared)
    const count = Object.keys(doc.shared?.params ?? {}).length
    const using = ta(
      `已用共享参数文件 ${file}（${count} 个参数）。别的零件和装配写同一个 uses（share_params）就共用这些尺寸；改它们用 set_params，会写回这个文件。`,
      `Now using the shared parameter file ${file} (${plural(count, "parameter")}). Other parts and assemblies that write the same uses (share_params) share these dimensions. Change them with set_params: it writes back to this file.`,
    )
    const clash = sharedNameClash(doc.shared)
    return { ok: this.allOk(doc), text: `${using}${shadow.length ? `\n${shadowWarning(shadow)}` : ""}${clash ? `\n⚠ ${clash}` : ""}\n${this.treeOut(doc)}` }
  }

  /** A whole tree from the window (it shows shared parameters in the table): those go back to the shared file. */
  private async stripShared(doc: Doc, tree: Tree, ctx: CallContext): Promise<Tree> {
    const sh = doc.shared
    if (!sh || sh.error || !tree.uses || tree.uses !== doc.tree.uses) return tree
    const params = { ...tree.params }
    const notes = { ...(tree.paramNotes ?? {}) }
    const changed: Record<string, number | string> = {}
    for (const k of Object.keys(sh.params)) {
      if (!(k in params)) continue
      if (params[k] !== sh.params[k]) changed[k] = params[k]
      delete params[k]
      delete notes[k]
    }
    if (Object.keys(changed).length) await this.writeShared(sh, (cur) => ({ params: { ...cur.params, ...changed }, notes: cur.notes }), ctx)
    return { ...tree, params, paramNotes: Object.keys(notes).length ? notes : undefined }
  }

  /** A tree worked on with the shared parameters merged in, back to the part's own: shared ones out (unless it had its own). */
  private unshare(doc: Doc, tree: Tree): Tree {
    const sh = doc.shared
    if (!sh || sh.error) return tree
    const ownParams = doc.tree.params
    const ownNotes = doc.tree.paramNotes ?? {}
    // Shared names go; an own parameter they shadowed comes back as it was (the merge overwrote it).
    const params = Object.fromEntries(
      Object.entries(tree.params).flatMap(([k, v]) => (k in sh.params ? (k in ownParams ? [[k, ownParams[k]]] : []) : [[k, v]])),
    )
    const notes = Object.fromEntries(
      Object.entries(tree.paramNotes ?? {}).flatMap(([k, v]) => (k in sh.params || k in sh.notes ? (k in ownNotes ? [[k, ownNotes[k]]] : []) : [[k, v]])),
    )
    const own = { ...tree, params, paramNotes: Object.keys(notes).length ? notes : undefined }
    // The tool just built the merged tree. Its unshared equivalent is the same
    // build, so adopting it must not schedule a second assembly and diagnostics.
    if (this.built.get(doc.path) === tree) this.built.set(doc.path, own)
    return own
  }

  // ------------------------------------------------------------------ parts

  private async openPart(input: { path: string; create?: boolean; template?: string; context?: string }, ctx: CallContext): Promise<CommandResult> {
    const path = this.partKey(input.path, ctx.cwd)
    const previous = this.active
    this.active = path
    this.loading = { path, name: partName(path), startedAt: Date.now(), cancellable: true, by: ctx.actor }
    this.emitSnapshot()
    try {
      const result = await this.finishOpenPart(input, ctx, path)
      if (!result.ok) this.active = previous
      return result
    } catch (e) {
      this.active = previous
      throw e
    } finally {
      this.loading = null
      const doc = this.docs.get(this.active ?? "")
      if (doc) this.emitDoc(doc)
      else this.emitSnapshot()
    }
  }

  private async finishOpenPart(input: { path: string; create?: boolean; template?: string; context?: string }, ctx: CallContext, path: string): Promise<CommandResult> {
    const existing = this.docs.has(path) ? undefined : await this.opts.files.read(path)
    const existed = existing !== null
    // The project's files show while a big part loads: the person can open another one meanwhile.
    if (existed && !this.project) {
      await this.joinProject(path)
      this.emitSnapshot()
    }
    const doc = await this.load(path, { create: input.create, template: isAssembly(path) ? undefined : input.template, existing, inContext: !!input.context && !isAssembly(path) })
    // In an assembly (or out of one): the other parts come along as see-through references.
    const context = input.context ? this.partKey(input.context, ctx.cwd) : null
    let contextNote = ""
    if (context !== doc.context) {
      if (context) {
        if (isAssembly(path)) return fail(ta("context 用来在装配里改一个零件；打开的是装配本身，不用写 context", "context is for editing a part inside an assembly. What you are opening is the assembly itself: leave out context"))
        const before = doc.context
        doc.context = context
        const found = await this.contextOf(doc, false)
        if (!found) {
          doc.context = before
          if (existing !== undefined) this.closePart(path, false)
          return fail(ta(`${input.context} 里没有用到这个零件（要有一个 component 的 file 指向 ${partName(path)}），或者装配文件读不了`, `${input.context} doesn’t use this part (a component’s file must point to ${partName(path)}), or the assembly file can’t be read`))
        }
        contextNote = found.note ? `\n${found.note}${ta("。", ".")}` : ""
      } else doc.context = null
      this.assetsKeys.delete(path)
      try {
        await this.ensureKernel(doc, true, true)
      } catch (e) {
        if (existing !== undefined && e instanceof BuildStopped) this.closePart(path, false)
        throw e
      }
    } else if (!doc.report || LOAD_FAILED.some((p) => doc.error?.startsWith(p))) await this.ensureKernel(doc, false, true)
    this.active = path
    if (ctx.session) this.sessions.set(ctx.session, path)
    await this.joinProject(path)
    // What was there before the agent arrived isn't news to it.
    const opener = readerOf(ctx.actor)
    if (opener) this.markSeen(doc, opener)
    this.emitDoc(doc)
    const what = kindWord(path)
    const starter = input.template && !isAssembly(path) ? STARTERS.find((s) => s.id === input.template)?.title : undefined
    const head = existed
      ? ta(`已打开${what} ${path}（第 ${doc.rev} 版）`, `Opened the ${what} ${path} (version ${doc.rev})`)
      : ta(`已新建${what} ${path}${input.template && !isAssembly(path) ? `（从「${starter}」开始）` : ""}`, `Created the ${what} ${path}${input.template && !isAssembly(path) ? ` (starting from “${starter}”)` : ""}`)
    const open = doc.notes.notes.filter((n) => n.status === "open")
    const notes = open.length ? ta(`\n窗口里有 ${open.length} 条未处理的备注，用 get_notes 读。`, `\nThe window has ${plural(open.length, "open note")}: read them with get_notes.`) : ""
    const warn = existed && input.template ? ta("\n文件已经存在，没有用 template。", "\nThe file already exists: template was not used.") : ""
    const refs = (doc.report?.refs ?? []).map((r) => r.name)
    const inCtx = doc.context
      ? ta(
          `\n在装配「${partName(doc.context)}」里编辑：装配里的其他零件（${refs.join("、") || "无"}）半透明地显示在旁边，可以 look、measure、check（gap / clearance / interference 写它们的名字）。${contextNote}`,
          `\nEditing inside the assembly “${partName(doc.context)}”: the other parts in the assembly (${refs.join(", ") || "none"}) are shown see-through around it. You can look, measure and check with them (write their names in gap / clearance / interference).${contextNote}`,
        )
      : ""
    const asmHint = isAssembly(path) && !doc.tree.features.length ? ta("\n这是空装配：用 component 放零件（file 写零件文件，rotate、at 摆位置）。", "\nThis is an empty assembly: place parts with component (file: the part file; rotate and at: where it goes).") : ""
    const screen = this.opts.screen?.()
    const shown = screen && !screen.offscreen && (screen.shown?.() ?? true) ? ta(`。Turnery 窗口已切到这个${what}。`, `. The Turnery window now shows this ${what}.`) : ta("。", ".")
    return { ok: true, text: `${head}${shown}${warn}${notes}${inCtx}${asmHint}\n${this.treeOut(doc)}` }
  }

  private async listParts(): Promise<CommandResult> {
    if (this.project) {
      await this.rescan()
      return { ok: true, text: this.projectText() }
    }
    const parts = [...this.docs.values()]
    if (!parts.length) {
      const recent = this.recent.length ? `\n${ta("最近打开过：", "Recently opened:")}\n${this.recent.slice(0, 10).map((p) => `- ${p}`).join("\n")}` : ""
      return { ok: true, text: `${ta("没有打开的零件。", "No parts are open.")}${recent}` }
    }
    const lines = parts.map((d) => {
      const open = d.notes.notes.filter((n) => n.status === "open").length
      const asm = isAssembly(d.path)
      const mark = d.path === this.active ? "▸" : "-"
      return ta(
        `${mark} ${d.path}（${asm ? "装配" : "零件"}）：${d.tree.features.length} 个${asm ? "零件" : "特征"}${open ? `，${open} 条未处理备注` : ""}${d.error ? `，文件有错：${d.error}` : ""}`,
        `${mark} ${d.path} (${asm ? "assembly" : "part"}): ${plural(d.tree.features.length, asm ? "part" : "feature")}${open ? `, ${plural(open, "open note")}` : ""}${d.error ? `, the file has an error: ${d.error}` : ""}`,
      )
    })
    return { ok: true, text: `${ta("打开的零件（▸ = 窗口里正在看的）：", "Open parts (▸ = the one shown in the window):")}\n${lines.join("\n")}` }
  }

  // ---------------------------------------------------------------- renaming

  /**
   * A component's name in this assembly (not its file's): its parts, and the mates, checks and notes
   * that name them, follow. Undoable like any change to the assembly (the notes stay renamed).
   */
  private async renamePart(doc: Doc, input: { id: string; name: string }, ctx: CallContext): Promise<CommandResult> {
    if (!isAssembly(doc.path)) return fail(ta("只有装配里的零件能这样改名；零件文件改的是文件名（rename_file）。", "Only parts in an assembly can be renamed this way. For a part file, rename the file (rename_file)."))
    const hit = componentById(doc.tree, input.id)
    if (!hit) return fail(ta(`装配里没有 id 为 ${input.id} 的零件`, `The assembly has no part with id ${input.id}`))
    const to = input.name.trim()
    const bad = badPartName(to)
    if (bad) return fail(bad)
    if (to === hit.name) return { ok: true, text: ta("名字没变。", "The name didn’t change.") }
    const taken = doc.tree.features.some((f) => f.op === "component" && f.id !== input.id && componentName(f) === to)
    if (taken) return fail(ta(`装配里已经有叫「${to}」的零件了`, `The assembly already has a part called “${to}”`))
    const tree = renameInAssembly(doc.tree, hit.name, to, (f) => (f.id === input.id ? { ...f, name: to } : null))
    const notes = renameInNotes(doc.notes.notes, hit.name, to)
    if (notes !== doc.notes.notes) {
      doc.notes = { ...doc.notes, notes }
      await this.saveNotes(doc)
    }
    await this.adopt(doc, tree, ctx.actor, { summary: ta(`零件「${hit.name}」改名为「${to}」`, `renamed the part “${hit.name}” to “${to}”`) })
    return { ok: true, text: ta(`已把「${hit.name}」改名为「${to}」（只在这个装配里，零件文件不变）。`, `Renamed “${hit.name}” to “${to}” (only in this assembly; the part file is unchanged).`) }
  }

  /**
   * A part or assembly file (or a folder) renamed on disk, its notes with it. Every assembly in the
   * project (and every open one) that uses it is rewritten to the new name; where a component went by the
   * file's name, the mates, checks and notes naming its parts follow. An open file stays open under its
   * new name, with its history.
   */
  private async renameFile(input: { path: string; name: string }, ctx: CallContext): Promise<CommandResult> {
    const files = this.opts.files
    if (!files.rename) return fail(ta("这里不能改文件名。", "Files can’t be renamed here."))
    const asGiven = this.placeKey(input.path, ctx.cwd)
    if (files.list && (await files.list(asGiven)) !== null) return this.renameFolder(asGiven, input.name, ctx)
    const from = this.partKey(input.path, ctx.cwd)
    const base = baseName(from)
    const ext = asmExtOf(base) ?? partExtOf(base)
    if (!ext) return fail(ta("只能改零件和装配文件的名字。", "Only part and assembly files can be renamed."))
    const name = input.name.trim()
    const bad = badFileName(name)
    if (bad) return fail(bad)
    const oldName = base.slice(0, -ext.length)
    if (name === oldName) return { ok: true, text: ta("名字没变。", "The name didn’t change.") }
    const to = this.partKey(`${dirName(from)}/${name}${ext}`)
    if ((await files.read(from)) === null) return fail(ta(`没有这个文件：${from}`, `No such file: ${from}`))
    const res = await this.relocate([{ from, to }], ctx, {
      where: ta("这个文件夹里", "This folder"),
      summary: ta(`文件改名：${oldName} → ${name}`, `renamed the file: ${oldName} → ${name}`),
      failed: (why) => ta(`没能改名：${why}`, `Couldn’t rename: ${why}`),
    })
    if (!res.ok) return fail(res.text)
    const asmText = res.updated.length ? ta(`用到它的 ${res.updated.join("、")} 已经改成新名字。`, ` What uses it now uses the new name: ${res.updated.join(", ")}.`) : ""
    return { ok: true, text: `${ta(`已把 ${base} 改名为 ${name}${ext}。`, `Renamed ${base} to ${name}${ext}.`)}${asmText}${res.warning ? `\n${res.warning}` : ""}` }
  }

  private async renameFolder(from: string, rawName: string, ctx: CallContext): Promise<CommandResult> {
    const root = this.rootKey()
    if (!root || !inside(root, from) || from === root) return fail(ta("只能改项目里文件夹的名字。", "Only a folder inside the project can be renamed."))
    const name = rawName.trim()
    const bad = badFileName(name)
    if (bad) return fail(bad)
    if (name === baseName(from)) return { ok: true, text: ta("名字没变。", "The name didn’t change.") }
    const to = `${dirName(from)}/${name}`
    const res = await this.relocate([{ from, to }], ctx, {
      where: ta("这个文件夹里", "This folder"),
      summary: ta(`文件夹改名：${baseName(from)} → ${name}`, `renamed the folder: ${baseName(from)} → ${name}`),
      failed: (why) => ta(`没能改名：${why}`, `Couldn’t rename: ${why}`),
    })
    if (!res.ok) return fail(res.text)
    return { ok: true, text: `${ta(`已把文件夹 ${baseName(from)} 改名为 ${name}，里面的文件和引用它们的装配都跟着改了。`, `Renamed the folder ${baseName(from)} to ${name}; the files in it and the assemblies that use them follow.`)}${res.warning ? `\n${res.warning}` : ""}` }
  }

  /** The project folder as a path key (symlinks resolved), null without a project. */
  private rootKey() {
    const root = this.project?.root
    return root ? (this.opts.files.canonical?.(normalizePath(root)) ?? normalizePath(root)) : null
  }

  /** A file or folder path as given: absolute against the project (else the caller's folder), `..` worked out, no ending added. */
  private placeKey(path: string, cwd?: string) {
    const base = this.project?.root ?? cwd
    let p = path.trim().replace(/\\/g, "/")
    if (!/^([A-Za-z]:)?\//.test(p) && base) p = `${base.replace(/[\\/]+$/, "")}/${p}`
    p = normalizePath(p).replace(/(.)\/+$/, "$1")
    return this.opts.files.canonical?.(p) ?? p
  }

  private async exists(path: string) {
    const files = this.opts.files
    if (files.list && (await files.list(path)) !== null) return true
    try {
      return (await files.read(path)) !== null
    } catch {
      return true
    }
  }

  /** Every part, assembly and shared parameter file under a folder. */
  private async filesUnder(dir: string, out: string[] = []) {
    const list = (await this.opts.files.list?.(dir)) ?? []
    for (const e of list) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue
      const p = `${dir}/${e.name}`
      if (e.dir) await this.filesUnder(p, out)
      else if (isAssembly(e.name) || partExtOf(e.name) || e.name.endsWith(PARAMS_EXT)) out.push(p)
    }
    return out
  }

  /**
   * Where a folder really lies, links in it resolved too (`canonical` leaves the last name alone, and
   * that may be a link out of the project). A folder that isn't there yet is the nearest one above it
   * that is, with the rest of the name after it.
   */
  private realDir(dir: string) {
    const canonical = this.opts.files.canonical
    return canonical ? normalizePath(canonical(`${dir}/x`)).slice(0, -2) : dir
  }

  /** The first plain file on the way from the project folder down to `dir` (a folder can't be made, or a file put, under it), else null. */
  private async fileInTheWay(root: string, dir: string) {
    const files = this.opts.files
    if (!files.list) return null
    let at = root
    for (const seg of relativePath(root, dir).split("/")) {
      if (seg === ".") break
      at = `${at}/${seg}`
      if ((await files.list(at)) !== null) continue
      return (await this.exists(at)) ? at : null
    }
    return null
  }

  /**
   * move_file: files and folders of the project into another folder of it (made when it isn't there). A
   * file takes its notes with it; whatever names a moved file (or is named by one) is written again for
   * the new places, in assemblies and parts open or not.
   */
  private async moveFile(input: { paths: string[]; to: string }, ctx: CallContext): Promise<CommandResult> {
    const files = this.opts.files
    if (!files.rename) return fail(ta("这里不能移动文件。", "Files can’t be moved here."))
    const root = this.rootKey()
    if (!root) return fail(ta("先打开一个项目：文件只能在项目里移动。", "Open a project first: files can only be moved inside one."))
    const dest = input.to.trim() ? this.placeKey(input.to, root) : root
    if (!inside(root, dest)) return fail(ta("目标文件夹要在项目里面。", "The target folder has to be inside the project."))
    // The names can be inside while the folders are not: a link in the project to a folder elsewhere.
    const realRoot = this.realDir(root)
    if (!inside(realRoot, this.realDir(dest))) return fail(ta("目标文件夹实际在项目外面（路径里有指向项目外的符号链接）。", "The target folder really lies outside the project (a symbolic link in its path leads out)."))
    const rel = relativePath(root, dest)
    for (const seg of rel === "." ? [] : rel.split("/")) {
      const bad = badFileName(seg)
      if (bad) return fail(bad)
    }
    const blocker = await this.fileInTheWay(root, dest)
    if (blocker) return fail(ta(`${relativePath(root, blocker)} 是个文件，不能在它下面放东西。`, `${relativePath(root, blocker)} is a file: nothing can go under it.`))
    const given = [...new Set(input.paths.map((p) => this.placeKey(p, root)))]
    for (const p of given) {
      if (!inside(root, p) || p === root) return fail(ta(`${p} 不在项目里，或者就是项目文件夹本身。`, `${p} is outside the project, or is the project folder itself.`))
      if (!(await this.exists(p))) return fail(ta(`没有这个文件或文件夹：${p}`, `No such file or folder: ${p}`))
      const real = (await files.list?.(p)) != null ? this.realDir(p) : `${this.realDir(dirName(p))}/${baseName(p)}`
      if (!inside(realRoot, real)) return fail(ta(`${p} 实际在项目外面（路径里有指向项目外的符号链接）。`, `${p} really lies outside the project (a symbolic link in its path leads out).`))
    }
    // A folder listed with something inside it takes that along already.
    const top = given.filter((p) => !given.some((q) => q !== p && inside(q, p)))
    for (const p of top) {
      if (inside(p, dest) && (await files.list?.(p)) !== null) return fail(ta(`不能把文件夹「${baseName(p)}」移进它自己里面。`, `A folder can’t be moved into itself: “${baseName(p)}”.`))
    }
    const pairs = top.filter((p) => dirName(p) !== dest).map((from) => ({ from, to: `${dest}/${baseName(from)}` }))
    if (!pairs.length) return { ok: true, text: ta("已经都在那里了，没有移动。", "They are all there already; nothing moved."), moves: [] }
    const where = rel === "." ? ta("项目根", "the project root") : rel
    const res = await this.relocate(pairs, ctx, {
      where: ta(`「${where}」里`, `“${where}”`),
      ensure: dest,
      summary: ta(`移动文件：${pairs.map((m) => baseName(m.from)).join("、")} → ${where}`, `moved: ${pairs.map((m) => baseName(m.from)).join(", ")} → ${where}`),
      failed: (why) => ta(`没能移动：${why}`, `Couldn’t move: ${why}`),
    })
    if (!res.ok) return fail(res.text)
    const refs = res.updated.length ? ta(` 引用它们的 ${res.updated.join("、")} 已经改好。`, ` What refers to them is updated: ${res.updated.join(", ")}.`) : ""
    return { ok: true, text: `${ta(`已把 ${pairs.length} 项移到「${where}」。`, `Moved ${plural(pairs.length, "item")} to “${where}”.`)}${refs}${res.warning ? `\n${res.warning}` : ""}`, moves: pairs }
  }

  /** make_folder: an empty folder in the project. */
  private async makeFolder(input: { path: string }): Promise<CommandResult> {
    const files = this.opts.files
    if (!files.mkdir) return fail(ta("这里不能新建文件夹。", "Folders can’t be made here."))
    const root = this.rootKey()
    if (!root) return fail(ta("先打开一个项目。", "Open a project first."))
    const dir = this.placeKey(input.path, root)
    if (!inside(root, dir) || dir === root) return fail(ta("文件夹要建在项目里面。", "The folder has to be inside the project."))
    for (const seg of relativePath(root, dir).split("/")) {
      const bad = badFileName(seg)
      if (bad) return fail(bad)
    }
    if (!inside(this.realDir(root), this.realDir(dir))) return fail(ta("这个位置实际在项目外面（路径里有指向项目外的符号链接）。", "That place really lies outside the project (a symbolic link in its path leads out)."))
    if (await this.exists(dir)) return fail(ta(`已经有 ${relativePath(root, dir)} 了`, `${relativePath(root, dir)} already exists`))
    const blocker = await this.fileInTheWay(root, dir)
    if (blocker) return fail(ta(`${relativePath(root, blocker)} 是个文件，不能在它下面新建文件夹。`, `${relativePath(root, blocker)} is a file: a folder can’t be made under it.`))
    try {
      await files.mkdir(dir)
    } catch (e) {
      return fail(ta(`没能新建文件夹：${(e as Error).message}`, `Couldn’t make the folder: ${(e as Error).message}`))
    }
    this.createdFolders.add(dir)
    await this.rescan()
    return { ok: true, text: ta(`已新建文件夹 ${relativePath(root, dir)}。`, `Made the folder ${relativePath(root, dir)}.`) }
  }

  /**
   * Files (or folders) to new places, everything that names them following. Checked before anything moves
   * (a name already taken, a reference that would clash, a file from a newer Turnery that would have to be
   * rewritten, a project too big to know what names them); a move that fails halfway puts back what moved.
   * An open file stays open where it now is, with its history. `updated`: the files that were not moved
   * and had to be rewritten.
   */
  private async relocate(
    pairs: Move[],
    ctx: CallContext,
    say: { where: string; ensure?: string; summary: string; failed: (why: string) => string },
  ): Promise<{ ok: true; updated: string[]; warning?: string } | { ok: false; text: string }> {
    const files = this.opts.files
    // Called on `files`: the browser's implementation reads its own state.
    const move = (from: string, to: string) => files.rename!(from, to)
    const map = pathMapper(pairs)
    // A file names another as it likes. Without a link on the way, the path as written moves with what it is under.
    // Through a link the real target is what matters: a link inside a moved folder may be a relative one and
    // lead somewhere else from the new place, so the reference is written as the real target's new place
    // (a link that stays is kept as written while its target doesn't move).
    // Looked up the first time a path is asked about, before anything moves: afterwards a path under a moved
    // folder no longer leads anywhere through its link.
    const reals = new Map<string, string>()
    const mapRef = (p: string) => {
      let real = reals.get(p)
      if (real === undefined) reals.set(p, (real = files.canonical?.(p) ?? p))
      if (real === p) return map(p)
      const to = map(real)
      return to === real && map(p) === p ? p : to
    }
    const refuse = (text: string) => ({ ok: false as const, text })
    const clashText = (path: string, name: string) => ta(`装配「${partName(path)}」里已经有叫「${name}」的零件，换个名字，或者先给那个零件改名`, `The assembly “${partName(path)}” already has a part called “${name}”: pick another name, or rename that part first`)
    const unwritableText = (path: string, why: string) => ta(`「${partName(path)}」里有损坏的内容（${why}），它引用的文件的新位置没法写进去，所以什么都没有动。先修好这个文件`, `“${partName(path)}” is damaged (${why}), so the new places of the files it names can’t be written into it, and nothing was changed. Fix that file first`)
    const newerText = (path: string, why: string) => ta(`「${partName(path)}」里的引用要跟着改，但它是更新版本的 Turnery 存的。${why}`, `The references in “${partName(path)}” have to follow, but it was saved by a newer Turnery. ${why}`)

    // What moves: each one, and a part's or assembly's notes (and their pictures) with it.
    // `present`: false for a notes file this one doesn't have (only its target is checked: it mustn't be taken).
    const steps: (Move & { kind: "file" | "notes" | "pictures"; of: string; present: boolean })[] = []
    for (const p of pairs) {
      const base = baseName(p.from)
      steps.push({ ...p, kind: "file", of: base, present: true })
      if (!(asmExtOf(base) ?? partExtOf(base))) continue
      steps.push({ from: notesPath(p.from), to: notesPath(p.to), kind: "notes", of: base, present: (await files.read(notesPath(p.from))) !== null })
      steps.push({ from: notesDir(p.from), to: notesDir(p.to), kind: "pictures", of: base, present: files.list ? (await files.list(notesDir(p.from))) !== null : false })
    }
    // Everything is checked before anything moves. Something already at a new path is in the way, unless
    // it is this very file under another case (most Mac disks ignore case).
    const spoken = new Set<string>()
    for (const s of steps) {
      const key = s.to.toLowerCase()
      const twice = spoken.has(key)
      spoken.add(key)
      const there = twice || (s.kind === "file" && this.docs.has(s.to)) || (await this.exists(s.to))
      const sameFile = s.from.toLowerCase() === s.to.toLowerCase() && Boolean(await files.same?.(s.from, s.to))
      if (!there || sameFile) continue
      const w = say.where
      if (s.kind === "file") return refuse(ta(`${w}已经有 ${baseName(s.to)} 了`, `${w} already has ${baseName(s.to)}`))
      if (s.kind === "notes") return refuse(ta(`${w}已经有 ${s.of} 的备注文件，先把它移走`, `${w} already has a notes file for ${s.of}: move it away first`))
      return refuse(ta(`${w}已经有 ${baseName(s.to)} 文件夹（备注的截图放在这里），先把它移走`, `${w} already has a folder ${baseName(s.to)} (where the notes’ pictures go): move it away first`))
    }

    // What names what: the project looked at again (not the list the window drew last: a part made since, or
    // one past the scan's limits, would be missed), the open ones, and everything inside a moved folder.
    const known = new Set<string>(this.docs.keys())
    if (this.project) {
      const scan = await scanProject(files, this.project.root, this.scanCache)
      if (scan.truncated) return refuse(ta("这个项目的文件太多，没法确认哪些文件引用了它们，所以什么都没有动。", "This project has too many files to be sure what refers to them, so nothing was changed."))
      for (const e of scan.entries) known.add(e.path)
    }
    for (const p of pairs) {
      if (files.list && (await files.list(p.from)) !== null) for (const f of await this.filesUnder(p.from)) known.add(f)
      else known.add(p.from)
    }
    const plans: { path: string; res: Extract<Retargeting, { kind: "changed" }> }[] = []
    for (const path of known) {
      if (!isAssembly(path) && !partExtOf(path)) continue
      const text = await files.read(path)
      if (text === null) continue
      const res = retargetFile(text, path, map(path), mapRef)
      if (res.kind === "newer") return refuse(newerText(path, res.why))
      if (res.kind === "unwritable") return refuse(unwritableText(path, res.why))
      if (res.kind !== "changed") continue
      if (res.clash) return refuse(clashText(path, res.clash))
      plans.push({ path, res })
    }
    const planned = new Set(plans.map((p) => p.path))
    /** The parts and assemblies that change place. */
    const movers = [...known].filter((p) => (isAssembly(p) || partExtOf(p)) && map(p) !== p)

    // The folder they go into, before anything else changes: if it can't be made, nothing was closed or touched.
    const made: string[] = []
    if (say.ensure && files.mkdir) {
      const missing: string[] = []
      for (let d = say.ensure; dirName(d) !== d && !(await this.exists(d)); d = dirName(d)) missing.push(d)
      if (missing.length) {
        try {
          await files.mkdir(say.ensure)
        } catch (e) {
          return refuse(say.failed((e as Error).message))
        }
        made.push(...missing)
      }
    }

    // Open files that move go with what they remember (undo, activity, what the agents have seen).
    const kept = [...this.docs.values()]
      .filter((d) => map(d.path) !== d.path)
      .map((d) => ({ doc: d, from: d.path, to: map(d.path), undo: d.undo, redo: d.redo, changes: d.changes, seq: d.seq, seen: d.seen, context: d.context, active: this.active === d.path, sessions: [...this.sessions].filter(([, p]) => p === d.path).map(([s]) => s) }))
    for (const k of kept) this.closePart(k.from, false)
    /**
     * A file's text on disk before and after this change rewrote it, by where it was. What an earlier edit
     * of another file remembers (a colour given from an assembly: that file's text before and after) is
     * brought along, so undo still finds the file as that edit left it. What isn't one of these two is
     * retargeted the same way a file's text is, so a real outside change still differs.
     */
    const swapped = new Map<string, { before: string; after: string }>()
    const fixEdit = (f: FileEdit): FileEdit => {
      const sw = swapped.get(f.path)
      const conv = (text: string) => (sw && text === sw.before ? sw.after : (retargetText(text, f.path, map(f.path), mapRef)?.text ?? text))
      return { path: map(f.path), before: conv(f.before), after: conv(f.after) }
    }
    /** The files opened again where they are now, as they were. */
    const reopen = async (back: boolean, summary?: string) => {
      for (const k of kept) {
        const at = back ? k.from : k.to
        let doc: Doc
        try {
          doc = await this.load(at, {})
        } catch (e) {
          if (!back) throw e
          // Put back where it was but unreadable now (saved as something that isn't a part since the check): the
          // document the person had stays as it was, with its history, and the file is the outside change that broke it.
          doc = k.doc
          this.docs.set(at, doc)
          doc.assetWatch.clear()
          doc.assetSeen.clear()
          doc.unwatch = this.opts.files.watch(at, () => this.onDisk(() => this.fileChanged(doc)))
          await this.fileChanged(doc)
          // What it reads besides itself is watched again too: the shared parameters may change while it is broken.
          await this.refreshShared(doc).catch(() => {})
          const probe = await gather(this.opts.files, at, doc.tree, [], false).catch(() => null)
          this.assetsKeys.delete(at)
          this.watchAssets(doc, [...(probe?.watch ?? []), ...(doc.shared ? [doc.shared.path] : [])])
          for (const s of k.sessions) this.sessions.set(s, at)
          if (k.active) this.active = at
          continue
        }
        // Its earlier versions name files from where it was: from where it is now they read the same.
        const entry = (x: Entry): Entry => (back ? x : { ...x, tree: refit(x.tree, k.from, k.to, mapRef), ...(x.files ? { files: x.files.map(fixEdit) } : {}) })
        Object.assign(doc, { undo: k.undo.map(entry), redo: k.redo.map(entry), changes: k.changes, seq: k.seq, seen: k.seen })
        if (summary) doc.changes = [{ rev: doc.rev, actor: ctx.actor, at: Date.now(), summary, seq: ++doc.seq }, ...doc.changes].slice(0, MAX_CHANGES)
        if (k.context) {
          doc.context = back ? k.context : map(k.context)
          await this.ensureKernel(doc, true)
        }
        for (const s of k.sessions) this.sessions.set(s, at)
        if (k.active) this.active = at
      }
    }
    /** The window told what it shows now (the files reopened, or what was active before). */
    const publish = () => {
      const now = this.active ? this.docs.get(this.active) : null
      if (now) this.emitDoc(now)
      else this.emitSnapshot()
    }
    /**
     * The file's text as it is now, retargeted: someone may have saved it since it was looked at, and that
     * is what has to be kept. Null: nothing to change. A file that was to be rewritten and no longer can be
     * stops the move.
     */
    const again = (path: string, text: string) => {
      const res = retargetFile(text, path, map(path), mapRef)
      if (res.kind === "newer") throw new InputError(newerText(path, res.why))
      if (res.kind === "unwritable") throw new InputError(unwritableText(path, res.why))
      if (res.kind === "invalid") {
        if (planned.has(path)) throw new InputError(ta(`「${partName(path)}」在这期间被改成了读不懂的内容，没有动它`, `“${partName(path)}” was changed in the meantime into something that can’t be read as a part, so it was left alone`))
        return null
      }
      if (res.kind === "changed" && res.clash) throw new InputError(clashText(path, res.clash))
      return res.kind === "changed" ? res : null
    }

    // The project's own file names the file that opens first: looked at before anything moves, written with the move.
    const manifest = await this.movedManifest(mapRef)
    const done: Move[] = []
    const wrote: { path: string; text: string }[] = []
    const edits: FileEdit[] = []
    const updated: string[] = []
    /** Open files rewritten for the move: rebuilt after the window has been told where everything is now. */
    const later = new Set<Doc>()
    try {
      for (const s of steps) {
        if (!s.present) continue
        await move(s.from, s.to)
        done.push(s)
      }
      if (manifest) {
        wrote.push({ path: manifest.path, text: manifest.before })
        await files.write(manifest.path, manifest.after)
      }
      // The files that moved have their references written for the new place, where they now are, from
      // what they hold now (not from what was read before the move).
      for (const path of movers) {
        const at = map(path)
        const latest = await files.read(at)
        if (latest === null) {
          if (planned.has(path)) throw new InputError(ta(`读不到 ${at}`, `Can’t read ${at}`))
          continue
        }
        const res = again(path, latest)
        if (!res) continue
        wrote.push({ path: at, text: latest })
        await files.write(at, res.text)
        swapped.set(path, { before: latest, after: res.text })
      }
      // The others (open ones through their document, so their history has it too).
      for (const p of plans.filter((x) => map(x.path) === x.path)) {
        const edit = await this.rewrite(p.path, (text) => again(p.path, text)?.text ?? null, ctx, say.summary, undefined, { undoable: false, later })
        if (edit) {
          edits.push(edit)
          swapped.set(p.path, { before: edit.before, after: edit.after })
          updated.push(partName(p.path))
        }
      }
      // Its earlier versions, one undo away, name the files as they now are too: also when it no longer
      // uses a moved file but an undo would bring it back.
      for (const doc of this.docs.values()) {
        const entry = (x: Entry): Entry => ({ ...x, tree: refit(x.tree, doc.path, doc.path, mapRef), ...(x.files ? { files: x.files.map(fixEdit) } : {}) })
        doc.undo = doc.undo.map(entry)
        doc.redo = doc.redo.map(entry)
      }
    } catch (e) {
      // Halfway is worse than not at all: what was written and what moved goes back.
      for (const w of wrote.reverse()) await files.write(w.path, w.text).catch(() => {})
      for (const d of [...done].reverse()) await move(d.to, d.from).catch(() => {})
      for (const ed of edits.reverse()) await this.rewrite(ed.path, () => ed.before, ctx, say.summary, undefined, { undoable: false, later }).catch(() => {})
      // The folders made for it go too, when nothing else came to be in them.
      for (const dir of made) await files.rmdir?.(dir).catch(() => {})
      await reopen(true)
      for (const d of later) if (this.docs.get(d.path) === d) await this.ensureKernel(d).catch(() => {})
      publish()
      return refuse(say.failed(e instanceof InputError ? e.message : (e as Error).message))
    }
    this.createdFolders = new Set([...this.createdFolders].map(map))
    this.recent = this.recent.map(map)
    this.opts.onRecent?.(this.recent)
    for (const p of plans) for (const [was, now] of p.res.renamed) await this.renameNotesOf(map(p.path), was, now)

    // The file list first: the files are where they are going and their text is written, so the window can show
    // that now, whatever the rebuilds below take.
    if (this.project) this.project = await scanProject(files, this.project.root, this.scanCache)
    this.emitSnapshot()

    // From here the move has happened: a rebuild that fails is told on the side, never as a failed move (the
    // window would not learn what moved, and could not offer to move it back).
    const broke: string[] = []
    const rebuilding = async (work: () => Promise<unknown>) => {
      try {
        await work()
      } catch (e) {
        broke.push((e as Error).message)
      }
    }
    // A part being edited inside a moved assembly stays in it.
    for (const d of this.docs.values()) {
      if (!d.context || map(d.context) === d.context) continue
      d.context = map(d.context)
      await rebuilding(() => this.ensureKernel(d))
    }
    await rebuilding(() => reopen(false, say.summary))
    for (const d of later) if (this.docs.get(d.path) === d) await rebuilding(() => this.ensureKernel(d))
    if (this.project) this.project = await scanProject(files, this.project.root, this.scanCache)
    publish()
    return { ok: true, updated, ...(broke.length ? { warning: ta(`已移动，但重建出错：${[...new Set(broke)].join("；")}`, `Moved, but rebuilding failed: ${[...new Set(broke)].join("; ")}`) } : {}) }
  }

  /**
   * The project's turnery-project.json as it has to read once the files in `map` have moved: its `entry`
   * follows the file it names. Null: no project or manifest, no entry, or the entry doesn't move.
   */
  private async movedManifest(map: (p: string) => string): Promise<{ path: string; before: string; after: string } | null> {
    const root = this.rootKey()
    if (!root) return null
    const path = `${root}/${PROJECT_MANIFEST}`
    const before = await this.opts.files.read(path).catch(() => null)
    if (before === null) return null
    let raw: unknown
    try {
      raw = JSON.parse(before)
    } catch {
      return null
    }
    const entry = raw && typeof raw === "object" ? (raw as { entry?: unknown }).entry : undefined
    const want = typeof entry === "string" ? entry.trim().replace(/\\/g, "/").replace(/^\.\//, "") : ""
    if (!want) return null
    const from = this.partKey(`${root}/${want}`)
    const to = map(from)
    if (to === from || !inside(root, to)) return null
    return { path, before, after: `${JSON.stringify({ ...(raw as object), entry: relativePath(root, to) }, null, 2)}\n` }
  }

  /** An assembly's notes on parts that were renamed (open or not). */
  private async renameNotesOf(asm: string, from: string, to: string) {
    const open = this.docs.get(asm)
    const file = open?.notes ?? parseNotes(await this.opts.files.read(notesPath(asm)))
    const notes = renameInNotes(file.notes, from, to)
    if (notes === file.notes) return
    if (open) {
      open.notes = { ...open.notes, notes }
      await this.saveNotes(open)
    } else await this.opts.files.write(notesPath(asm), `${JSON.stringify({ ...file, notes }, null, 2)}\n`)
  }

  // ---------------------------------------------------------------- project

  /** The project the file just opened belongs to (project.ts `rootFor`), scanned again. */
  private async joinProject(path: string) {
    if (!this.opts.files.list) return
    const root = await rootFor(this.opts.files, path, this.project?.root ?? null, this.opts.home)
    if (!root) return
    if (this.project && this.project.root !== root) await this.saveQuietly()
    this.project = await scanProject(this.opts.files, root, this.scanCache)
    await this.followProject()
  }

  private async rescan(): Promise<CommandResult> {
    if (!this.project) return { ok: true, text: ta("没有打开项目。", "No project is open.") }
    this.project = await scanProject(this.opts.files, this.project.root, this.scanCache)
    this.emitSnapshot()
    return { ok: true, text: this.projectText() }
  }

  private projectText() {
    const p = this.projectSummary()
    if (!p) return ta("没有打开项目。", "No project is open.")
    const line = (f: ProjectFile) => {
      const mark = f.path === this.active ? "▸" : "-"
      const asm = f.kind === "assembly"
      return ta(
        `${mark} ${relativePath(p.root, f.path)}（${asm ? "装配" : "零件"}）：${f.features ?? "?"} 个${asm ? "零件" : "特征"}${f.open ? "，打开着" : ""}${f.openNotes ? `，${f.openNotes} 条未处理备注` : ""}`,
        `${mark} ${relativePath(p.root, f.path)} (${asm ? "assembly" : "part"}): ${f.features == null ? `? ${asm ? "parts" : "features"}` : plural(f.features, asm ? "part" : "feature")}${f.open ? ", open" : ""}${f.openNotes ? `, ${plural(f.openNotes, "open note")}` : ""}`,
      )
    }
    const asm = p.files.filter((f) => f.kind === "assembly")
    const parts = p.files.filter((f) => f.kind === "part")
    const others = [...this.docs.values()].filter((d) => !inside(p.root, d.path))
    return [
      ta(`项目 ${p.name}（${p.root}）。▸ = 窗口里正在看的；路径相对项目文件夹。`, `Project ${p.name} (${p.root}). ▸ = the one shown in the window; paths are relative to the project folder.`),
      asm.length ? `${ta("装配：", "Assemblies:")}\n${asm.map(line).join("\n")}` : ta("还没有装配。", "No assemblies yet."),
      parts.length ? `${ta("零件：", "Parts:")}\n${parts.map(line).join("\n")}` : ta("还没有零件。", "No parts yet."),
      others.length ? `${ta("项目外打开着的：", "Open outside the project:")}\n${others.map((d) => `- ${d.path}`).join("\n")}` : "",
      p.truncated ? ta("（文件太多，只列出了一部分）", "(Too many files: only some are listed)") : "",
    ]
      .filter(Boolean)
      .join("\n")
  }

  /** A folder as the project: `create` writes an empty assembly and parameter file named after it, and opens the assembly. */
  private async openProject(input: { path: string; create?: boolean }, ctx: CallContext): Promise<CommandResult> {
    const files = this.opts.files
    if (!files.list) return fail(ta("这里不能打开项目（没有文件夹列表）", "Projects can’t be opened here (no folder listing)"))
    let root = input.path.trim().replace(/\\/g, "/").replace(/\/+$/, "")
    if (!/^([A-Za-z]:)?\//.test(root) && ctx.cwd) root = `${ctx.cwd.replace(/[\\/]+$/, "")}/${root}`
    root = files.canonical?.(root) ?? root
    if (!canBeRoot(root, this.opts.home)) return fail(ta(`${root} 不能做项目文件夹（不能是主目录或更上层）`, `${root} can’t be a project folder (it can’t be the home folder or above it)`))
    const list = await files.list(root)
    let created = ""
    if (input.create) {
      const sk = projectSkeleton(root)
      if (!list?.some((e) => !e.dir && isAssemblyFile(e.name))) {
        // An existing parameter file is the project's: keep it, the new assembly uses it.
        const hadParams = (await files.read(sk.params)) !== null
        if (!hadParams) await files.write(sk.params, sk.paramsText)
        await files.write(sk.assembly, sk.assemblyText)
        // A folder that already has these keeps them.
        if ((await files.read(sk.manifest)) === null) await files.write(sk.manifest, sk.manifestText)
        if ((await files.read(sk.gitignore)) === null) await files.write(sk.gitignore, sk.gitignoreText)
        created = ta(
          `新建了装配 ${baseName(sk.assembly)}${hadParams ? `，用已有的参数文件 ${baseName(sk.params)}` : ` 和参数文件 ${baseName(sk.params)}`}。`,
          `Created the assembly ${baseName(sk.assembly)}${hadParams ? `, using the existing parameter file ${baseName(sk.params)}` : ` and the parameter file ${baseName(sk.params)}`}. `,
        )
      }
    } else if (list === null) return fail(ta(`没有这个文件夹：${root}。要新建就设 create=true。`, `No such folder: ${root}. To create it, set create=true.`))
    // Another project: what was open from the last one goes (else the window keeps showing it, and its sidebar mixes both).
    if (this.project?.root !== root) {
      await this.saveQuietly()
      const left = this.rootKey()
      this.leavePreviewNow()
      await this.purgeVersions(left)
      for (const p of [...this.docs.keys()]) if (!inside(root, p)) this.closePart(p, false)
    }
    this.project = await scanProject(files, root, this.scanCache)
    await this.followProject()
    // The top-level assembly is what the project is about: the only one, or the one named after the folder.
    const top = this.project.entries.filter((e) => e.kind === "assembly" && e.folder === "")
    const main = entryOf(this.project) ?? (top.length === 1 ? top[0] : top.find((e) => e.name === baseName(root)))
    if (main) {
      const r = await this.openPart({ path: main.path }, ctx)
      if (!r.ok) return r
    } else this.emitSnapshot()
    return {
      ok: true,
      text: `${created ? created : ""}${this.projectText()}\n${ta(
        "多个零件的东西：零件放在 parts/ 下（open_part path=parts/<名字>.turnery.json create=true），用装配里的 component 放进来；共用的尺寸写进项目的参数文件（share_params）。",
        "For something made of several parts: put the parts under parts/ (open_part path=parts/<name>.turnery.json create=true) and place them with component in the assembly. Put shared dimensions in the project’s parameter file (share_params).",
      )}`,
    }
  }

  /** Run saved checks synchronously without adopting a new tree or writing the source. */
  private async remeasure(doc: Doc) {
    doc.report = await this.port(doc, false).rebuild(doc.tree)
    return doc.report
  }

  private async openCoupon(path: string, tree: Tree, into: string, ctx: CallContext): Promise<CommandResult> {
    const folder = this.folderAt(into, ctx)
    if ((await this.opts.files.list?.(folder))?.length) return fail(ta("试片需要空文件夹，换一个 into。", "Choose an empty folder for the coupon (into)."))
    const trial = await testCoupon(this.opts.files, path, tree)
    const opened = await this.unpack(trial.bytes, folder, { title: trial.title }, ctx)
    if (!opened.ok) return opened
    const plate = opened.path && this.docs.get(opened.path)
    if (!plate) return fail(ta("试片装配未打开。", "The coupon assembly did not open."))
    const report = await this.remeasure(plate)
    const result = [plate.path, checkText(report)]
    if (!this.allOk(plate) || report.body?.solids !== 4 || report.checksError || report.checksPending ||
        report.checks?.length !== plate.tree.checks?.length || report.checks?.some((c) => !c.pass || c.invalid)) {
      return fail([this.treeOut(plate), ...result].join("\n"))
    }
    const values = trial.values.join(" / ")
    result.push(ta(
      `1 / 2 / 3 点对应单边 fit = ${values} mm。用 export 导出 3mf。保持 +Z 向上、同料同工艺，用同一轴颈试转，选不卡滞且晃动最小的一档。在原项目副本改共享 fit，再核对所有受影响的接口。尚未试打。`,
      `1 / 2 / 3 dots correspond to radial fit = ${values} mm. Export as 3mf. Keep +Z up, material and settings fixed. Turn the same journal in each and choose the least play without binding. Change shared fit on a copy of the source project and recheck all affected interfaces. No physical trial yet.`,
    ))
    return { ok: true, path: plate.path, text: result.join("\n") }
  }

  /** `template`: the list, or one template copied into a new project and opened. */
  private async template(input: { id?: string; into?: string }, ctx: CallContext): Promise<CommandResult> {
    const source = this.opts.templates
    const list = source ? await source.list() : []
    if (!source || !list.length) return fail(ta("这里没有模板库。", "There is no template library here."))
    const lang = agentLang()
    if (!input.id) {
      const line = (t: (typeof list)[number]) => {
        const kind = t.kind === "assembly" ? ta("装配", "assembly") : ta("零件", "part")
        return ta(
          `- ${t.id}：${t.title[lang]}（${kind}，${t.files} 个文件）— ${t.summary[lang]} 试试：${t.try[lang]}`,
          `- ${t.id}: ${t.title[lang]} (${kind}, ${plural(t.files, "file")}) — ${t.summary[lang]} Try: ${t.try[lang]}`,
        )
      }
      const lines = templatesByCategory(list).flatMap((g) => [ta(`${CATEGORY_TITLES[g.category][lang]}：`, `${CATEGORY_TITLES[g.category][lang]}:`), ...g.items.map(line)])
      return {
        ok: true,
        text: `${ta(`模板（${list.length} 个）：`, `Templates (${list.length}):`)}\n${lines.join("\n")}\n${ta("用 template id=<id> into=<文件夹> 从一个模板开始。", "Start from one with template id=<id> into=<folder>.")}`,
      }
    }
    const t = list.find((x) => x.id === input.id)
    if (!t) return fail(ta(`没有模板 ${input.id}：有 ${list.map((x) => x.id).join("、")}`, `No template ${input.id}: there are ${list.map((x) => x.id).join(", ")}`))
    const bytes = await source.read(t.packages[lang])
    if (!bytes) return fail(ta(`读不到模板 ${t.id} 的文件`, `Can’t read template ${t.id}’s files`))
    const into = input.into ? this.folderAt(input.into, ctx) : await this.freeFolder(this.folderAt(t.id, ctx))
    return this.unpack(bytes, into, { title: t.title[lang], template: t.id }, ctx)
  }

  /** `open_package`: a .turnery file's model, checked, into a new project, opened. */
  private async openPackage(input: { path: string; into?: string }, ctx: CallContext): Promise<CommandResult> {
    const path = this.folderAt(input.path, ctx)
    const size = (await this.opts.files.stat?.(path))?.size ?? 0
    if (size > PACKAGE_LIMITS.bytes) return fail(ta(`${path} 超过 ${PACKAGE_LIMITS.bytes / 1048576} MB，不是能打开的分享包`, `${path} is over ${PACKAGE_LIMITS.bytes / 1048576} MB: not a package that can be opened`))
    const bytes = await this.opts.files.readBytes?.(path)
    if (!bytes) return fail(ta(`读不到 ${path}`, `Can’t read ${path}`))
    let title: string
    try {
      title = (await readPackage(bytes)).manifest.title
    } catch (e) {
      return fail((e as Error).message)
    }
    const into = input.into ? this.folderAt(input.into, ctx) : await this.freeFolder(`${dirName(path)}/${folderName(title)}`)
    return this.unpack(bytes, into, { title }, ctx)
  }

  /** A path the caller gave, made absolute against its folder. */
  private folderAt(given: string, ctx: CallContext) {
    const p = given.trim().replace(/\\/g, "/").replace(/\/+$/, "")
    const abs = /^([A-Za-z]:)?\//.test(p) ? p : ctx.cwd ? `${ctx.cwd.replace(/[\\/]+$/, "")}/${p}` : null
    if (!abs) throw new InputError(ta(`${given} 要写成绝对路径`, `Write ${given} as an absolute path`))
    return normalizePath(abs)
  }

  /** `dir`, or `dir 2`, `dir 3`… : the first that doesn't exist or is empty. */
  private async freeFolder(dir: string) {
    for (let i = 1; i < 100; i++) {
      const d = i === 1 ? dir : `${dir} ${i}`
      if (!(await this.opts.files.list?.(d))?.some((e) => !e.name.startsWith("."))) return d
    }
    return `${dir} ${Date.now()}`
  }

  /**
   * A package's files into the folder `into` (empty or new), with where they came from, then that folder
   * opened as the project and the package's entry opened in it. Nothing is written unless the whole
   * package checks out.
   */
  private async unpack(bytes: Uint8Array, into: string, origin: Origin, ctx: CallContext): Promise<CommandResult> {
    const files = this.opts.files
    if (!files.list) return fail(ta("这里不能新建项目文件夹", "Project folders can’t be made here"))
    let opened: Awaited<ReturnType<typeof readPackage>>
    try {
      opened = await readPackage(bytes)
    } catch (e) {
      return fail((e as Error).message)
    }
    const root = files.canonical?.(into) ?? into
    if (!canBeRoot(root, this.opts.home)) return fail(ta(`${root} 不能做项目文件夹（不能是主目录或更上层）`, `${root} can’t be a project folder (it can’t be the home folder or above it)`))
    if ((await files.list(root))?.some((e) => !e.name.startsWith(".")))
      return fail(ta(`${root} 里已经有文件了：换一个空文件夹（into）`, `${root} already has files in it: choose an empty folder (into)`))
    const dec = new TextDecoder()
    for (const f of opened.files) await files.write(`${root}/${f.path}`, /\.json$/i.test(f.path) ? dec.decode(f.data) : f.data)
    await files.write(`${root}/${ORIGIN}`, originText(origin))
    await files.write(`${root}/${PROJECT_MANIFEST}`, projectManifestOf(opened.manifest))
    const project = await this.openProject({ path: root }, ctx)
    if (!project.ok) return project
    const path = `${root}/${opened.manifest.entry}`
    const entry = await this.openPart({ path }, ctx)
    const head = ta(`已把「${origin.title}」放进新项目 ${root}（${opened.files.length} 个文件）。`, `Put “${origin.title}” into a new project, ${root} (${plural(opened.files.length, "file")}).`)
    return { ...entry, path, text: `${head}\n${entry.text}` }
  }

  /**
   * The window's 「+ 零件」 on an assembly: `name` makes parts/<name>.turnery.json (using the assembly's
   * parameter file) and opens it inside the assembly; `file` puts an existing part, assembly or STEP in.
   */
  private async addPart(input: { name?: string; file?: string; color?: string; finish?: Finish }, ctx: CallContext): Promise<CommandResult> {
    const asm = await this.resolveDoc(ctx)
    if (!asm || !isAssembly(asm.path)) return fail(ta("先打开一个装配", "Open an assembly first"))
    await this.fileChanged(asm)
    if (asm.newer) return fail(asm.newer)
    const dir = dirName(asm.path)
    let file: string
    let label: string
    if (input.name !== undefined) {
      const fname = partFileName(input.name)
      if (!fname) return fail(ta("零件要有名字", "The part needs a name"))
      const path = `${dir}/parts/${fname}`
      if ((await this.opts.files.read(path)) !== null) return fail(ta(`已经有这个零件了：parts/${fname}`, `This part already exists: parts/${fname}`))
      const uses = asm.tree.uses ? relativePath(`${dir}/parts`, besides(asm.path, asm.tree.uses)) : undefined
      // A colour chosen with the name: the part file's own, so it shows wherever the part is used.
      const look = applyLook(undefined, { color: input.color, finish: input.finish })
      await this.opts.files.write(path, `${JSON.stringify({ ...(uses ? { uses } : {}), params: {}, features: [], ...(look ? { appearance: look } : {}) }, null, 2)}\n`)
      file = `parts/${fname}`
      label = stripEnding(fname)
    } else if (input.file) {
      const abs = this.opts.files.canonical?.(input.file) ?? input.file
      if (abs === asm.path) return fail(ta("装配不能放进它自己", "An assembly can’t go into itself"))
      file = relativePath(dir, abs)
      label = stripEnding(baseName(abs)).replace(/\.(step|stp)$/i, "")
    } else return fail(ta("写 name（新零件）或 file（已有的文件）", "Write name (a new part) or file (an existing file)"))
    const { id, name } = this.freeSlot(asm.tree, label)
    const res = await this.addComponent(asm, { id, name, file }, { ...ctx, part: asm.path }, input.name !== undefined)
    if (!res.ok) return res
    if (input.name !== undefined) return this.openPart({ path: besides(asm.path, file), context: asm.path }, ctx)
    await this.rescan()
    return res
  }

  /**
   * A component the window or the library puts in the assembly: beside the parts already there, not on top
   * of them at the origin (#172). `at` given: there. Nothing built yet: the origin (the first part sets the
   * frame). `empty`: a new part with no shape yet.
   */
  private async addComponent(asm: Doc, f: Record<string, unknown>, ctx: CallContext, empty = false): Promise<CommandResult> {
    const body = f.at === undefined ? (await this.ensureKernel(asm)).body : null
    if (!body) return this.onDoc(asm, "component", f, ctx)
    const spot = besideBox(body.bbox)
    if (empty) return this.onDoc(asm, "component", { ...f, at: [spot.empty, 0, 0] }, ctx)
    // Its own box is known only once it is built: placed first as if drawn from its origin toward +X; one that
    // starts elsewhere (drawn round its origin, as a screw is) is moved to keep the gap, and built again. Only
    // the last placement is adopted: one undo step, one line in the activity.
    const before = this.effective(asm, asm.tree)
    const place = (x: number) => executeTool(this.port(asm), before, "component", { ...f, at: [x, 0, 0] })
    let run = await place(spot.x)
    const name = String(f.name)
    const mine = (run.report?.parts ?? []).map((p) => p.name).filter((n) => n === name || n.startsWith(`${name}/`) || n.startsWith(`${name}#`))
    const box = mine.length ? (await this.opts.kernel.sizes(mine))?.box : undefined
    const x = box ? spot.from(box[0][0] - spot.x) : spot.x
    if (x !== spot.x) run = await place(x)
    if (run.tree !== before) await this.adopt(asm, this.unshare(asm, run.tree), ctx.actor, { report: run.report })
    return { ok: run.output.ok, text: run.output.text }
  }

  /** The id and name a new component of `label` gets in the assembly: a second copy of the same part (or another file with the same name) is called 「名字-2」. */
  private freeSlot(tree: Tree, label: string): { id: string; name: string } {
    const taken = new Set(tree.features.map((f) => f.id))
    let n = tree.features.length + 1
    while (taken.has(`c${n}`)) n++
    const names = new Set(tree.features.flatMap((f) => (f.op === "component" ? [componentName(f)] : [])))
    let name = label
    for (let k = 2; names.has(name); k++) name = `${label}-${k}`
    return { id: `c${n}`, name }
  }

  /** The window's 「回到首页」: every open file closed (files untouched), no project. */
  private async closeProject(): Promise<CommandResult> {
    await this.saveQuietly()
    const root = this.rootKey()
    for (const p of [...this.docs.keys()]) this.closePart(p, false)
    this.preview = null
    await this.purgeVersions(root)
    this.project = null
    this.createdFolders.clear()
    await this.followProject()
    this.active = null
    this.sessions.clear()
    this.emitSnapshot()
    return { ok: true, text: ta("已关闭项目。", "Closed the project.") }
  }

  private closePart(path: string, emit = true): CommandResult {
    const doc = this.docs.get(path)
    if (!doc) return { ok: true, text: ta("没有打开这个零件。", "This part isn’t open.") }
    doc.unwatch()
    for (const stop of doc.assetWatch.values()) stop()
    this.docs.delete(path)
    this.built.delete(path)
    this.assetsKeys.delete(path)
    for (const [s, p] of this.sessions) if (p === path) this.sessions.delete(s)
    if (this.active === path) this.active = [...this.docs.keys()].pop() ?? null
    if (this.pending?.request.path === path) this.settlePick(null)
    if (!emit) return { ok: true, text: ta("已关闭。", "Closed.") }
    const next = this.active ? this.docs.get(this.active) : null
    if (next) this.emitDoc(next)
    else this.emitSnapshot()
    return { ok: true, text: ta("已关闭。", "Closed.") }
  }

  /** Open a part for the window (File → Open, the parts list): same as the agent's open_part, as the person. */
  openForUser(path: string, create = false) {
    return this.run("open_part", { path, create }, { actor: "user" })
  }

  /** One file, one part: the same file reached by different paths gets the same key. */
  private partKey(path: string, cwd?: string) {
    const p = normalizePartPath(path, cwd)
    return this.opts.files.canonical?.(p) ?? p
  }

  private async resolveDoc(ctx: CallContext): Promise<Doc | null> {
    if (ctx.part) {
      const path = this.partKey(ctx.part, ctx.cwd)
      return this.docs.get(path) ?? (await this.load(path, {}))
    }
    const path = (ctx.session && this.sessions.get(ctx.session)) || this.active
    return path ? (this.docs.get(path) ?? null) : null
  }

  private async load(path: string, opts: { create?: boolean; template?: string; existing?: string | null; inContext?: boolean }): Promise<Doc> {
    const existing = this.docs.get(path)
    if (existing) return existing
    const text = opts.existing === undefined ? await this.opts.files.read(path) : opts.existing
    let tree: Tree
    if (text === null) {
      if (!opts.create) throw new InputError(ta(`没有这个文件：${path}。要新建就设 create=true。`, `No such file: ${path}. To create it, set create=true.`))
      tree = (opts.template && STARTERS.find((s) => s.id === opts.template)?.tree) || EMPTY_TREE
    } else {
      const parsed = parseTree(text)
      if (!parsed.ok) throw new InputError(ta(`${path} 不是合法的特征树：${parsed.error}`, `${path} is not a valid feature tree: ${parsed.error}`))
      tree = parsed.tree
    }
    const notes = parseNotes(await this.opts.files.read(notesPath(path)))
    const doc: Doc = {
      path,
      name: partName(path),
      tree,
      rev: 0,
      report: null,
      undo: [],
      redo: [],
      changes: [],
      notes,
      written: text,
      unwatch: () => {},
      assetWatch: new Map(),
      assetSeen: new Map(),
      shared: null,
      context: null,
      seq: 0,
      seen: { agent: { seq: 0, note: 0 }, assistant: { seq: 0, note: 0 } },
    }
    this.docs.set(path, doc)
    await this.refreshShared(doc)
    if (text === null) await this.save(doc, "agent")
    doc.unwatch = this.opts.files.watch(path, () => this.onDisk(() => this.fileChanged(doc)))
    try {
      // finishOpenPart will supply the containing assembly before the first build.
      if (!opts.inContext) await this.ensureKernel(doc, false, true)
    } catch (e) {
      // Cancelled before it ever showed: as if it hadn't been opened (opening it again carries on).
      if (e instanceof BuildStopped) this.closePart(path, false)
      throw e
    }
    // A preview of a saved version is a look, not a file the person works on.
    if (!this.isPreviewPath(path)) {
      this.recent = [path, ...this.recent.filter((p) => p !== path)].slice(0, 20)
      this.opts.onRecent?.(this.recent)
    }
    return doc
  }

  /** Someone (the agent with its own editor, git, a person in another editor) changed the file. */
  private async fileChanged(doc: Doc) {
    if (this.docs.get(doc.path) !== doc) return
    const text = await this.opts.files.read(doc.path)
    if (text === doc.written) return
    if (text === null) {
      doc.error = ta("文件被删除或移走了；窗口里还是删之前的模型", "The file was deleted or moved; the window still shows the model from before")
      this.emitDoc(doc)
      return
    }
    doc.written = text
    const parsed = parseTree(text)
    doc.newer = !parsed.ok && parsed.newer ? parsed.error : undefined
    if (!parsed.ok) {
      doc.error = parsed.newer ? parsed.error : ta(`文件不是合法的特征树：${parsed.error}`, `The file is not a valid feature tree: ${parsed.error}`)
      this.emitDoc(doc)
      return
    }
    // Don't write it back: an editor that just saved it would see the file change under it.
    await this.adopt(doc, parsed.tree, "file", { save: false })
  }

  // ---------------------------------------------------------- tree changes

  /** Make `tree` the part's current tree: rebuild, record who did what, save, tell the window. Undoable. */
  private async adopt(
    doc: Doc,
    tree: Tree,
    actor: CallContext["actor"],
    opts: { report?: BuildReport; save?: boolean; summary?: string; undoable?: boolean; files?: FileEdit[]; group?: string; unbuilt?: boolean } = {},
  ) {
    if (doc.newer) throw new InputError(doc.newer)
    // A form's later edit, nothing having changed the tree since its last one: one undo step back to
    // before the form. Back where the form started (it was cancelled): no step at all.
    const top = doc.undo[doc.undo.length - 1]
    const same = Boolean(opts.group) && opts.undoable !== false && top?.group === opts.group && top.wrote === doc.tree
    const undone = same && JSON.stringify(top.tree) === JSON.stringify(tree)
    const summary = opts.summary ?? (describeTreeChange(same && !undone ? top.tree : doc.tree, tree) || ta("重新保存（内容没变）", "saved again (no change)"))
    if (undone) {
      doc.undo = doc.undo.slice(0, -1)
      doc.redo = []
    } else if (same) {
      doc.undo = [...doc.undo.slice(0, -1), { ...top, summary, wrote: tree }]
      doc.redo = []
    } else if (opts.undoable !== false) {
      const group = opts.group ? { group: opts.group, wrote: tree } : {}
      doc.undo = [...doc.undo, { tree: doc.tree, summary, ...(opts.files?.length ? { files: opts.files } : {}), ...group }].slice(-MAX_UNDO)
      doc.redo = []
    }
    // The form's line in the activity, if nothing (a note) came after it: replaced, or dropped when undone.
    const line = same && doc.changes[0]?.group === opts.group
    const prev = doc.tree
    const usesChanged = doc.tree.uses !== tree.uses
    doc.tree = tree
    doc.rev += 1
    doc.error = undefined
    if (usesChanged) await this.refreshShared(doc)
    // Superseded: the report stays the last build's until the newer edit builds (the kernel knows it holds an older tree).
    if (opts.unbuilt) this.built.delete(doc.path)
    else if (opts.report && this.slot === doc.path && this.built.get(doc.path) === tree) doc.report = opts.report
    else if (!(await this.restyle(doc, prev))) await this.ensureKernel(doc, true)
    const earlier = doc.changes.slice(line ? 1 : 0)
    doc.changes = (undone && line ? earlier : [{ rev: doc.rev, actor, at: Date.now(), summary, seq: ++doc.seq, ...(opts.group ? { group: opts.group } : {}) }, ...earlier]).slice(0, MAX_CHANGES)
    if (!this.isPreviewPath(doc.path)) this.keeper?.touch(actor, doc.name, summary)
    if (opts.save !== false && !(await this.save(doc, actor))) {
      // Someone saved the file while this ran: theirs wins, ours stays one undo away.
      doc.conflict = true
      await this.fileChanged(doc)
      return
    }
    this.emitDoc(doc)
  }

  private async undoRedo(doc: Doc, which: "undo" | "redo", ctx: CallContext): Promise<CommandResult> {
    const from = which === "undo" ? doc.undo : doc.redo
    const entry = from[from.length - 1]
    if (!entry) return fail(which === "undo" ? ta("没有可以撤销的改动。", "Nothing to undo.") : ta("没有可以重做的改动。", "Nothing to redo."))
    const files = entry.files
    if (which === "undo") {
      doc.undo = doc.undo.slice(0, -1)
      doc.redo = [...doc.redo, { tree: doc.tree, summary: entry.summary, ...(files ? { files } : {}) }]
    } else {
      doc.redo = doc.redo.slice(0, -1)
      doc.undo = [...doc.undo, { tree: doc.tree, summary: entry.summary, ...(files ? { files } : {}) }]
    }
    // A colour given from the assembly went into a component's file: that file goes back (or forward) too,
    // unless someone changed it since (theirs stays, and the result says so).
    const kept: string[] = []
    const undo = which === "undo"
    const summary = ta(`${undo ? "撤销" : "重做"}：${entry.summary}`, `${undo ? "undo" : "redo"}: ${entry.summary}`)
    // Files that went back to another version change geometry: what reads them is built again, not just restyled.
    const regeometry = Boolean(files?.some((f) => f.rebuild))
    const later = new Set<Doc>()
    for (const f of files ?? []) {
      const [from, to] = undo ? [f.after, f.before] : [f.before, f.after]
      let changed = false
      await this.rewrite(f.path, (text) => (text === from ? to : ((changed = text !== to), null)), ctx, summary, doc, regeometry ? { later } : {})
      if (changed) kept.push(partName(f.path))
    }
    if (regeometry) this.built.delete(doc.path)
    await this.adopt(doc, entry.tree, ctx.actor, { summary, undoable: false })
    for (const d of later) {
      if (d === doc || this.docs.get(d.path) !== d) continue
      await this.ensureKernel(d).catch(() => {})
      this.emitDoc(d)
    }
    const note = kept.length ? ta(`\n⚠ ${kept.join("、")} 之后又被改过，没有${undo ? "改回去" : "重新写入"}。`, `\n⚠ ${kept.join(", ")} changed again after that: not ${undo ? "changed back" : "written again"}.`) : ""
    return { ok: true, text: `${ta(`已${undo ? "撤销" : "重做"}：${entry.summary}`, `${undo ? "Undid" : "Redid"}: ${entry.summary}`)}${note}\n${this.treeOut(doc)}` }
  }

  /** Notes don't change the tree (no new version) but belong in the activity list: who wrote, handled or removed what. */
  private logNote(doc: Doc, actor: CallContext["actor"], summary: string, note: "added" | "changed" = "changed") {
    doc.changes = [{ rev: doc.rev, actor, at: Date.now(), summary, note, seq: ++doc.seq }, ...doc.changes].slice(0, MAX_CHANGES)
    this.keeper?.touch(actor, doc.name, summary)
  }

  private allOk(doc: Doc) {
    return !!doc.report && !doc.report.paramError && doc.report.features.every((f) => f.state === "ok" || f.state === "suppressed")
  }

  /** Write the tree, unless the file changed since we last read or wrote it (returns false: don't overwrite). */
  private async save(doc: Doc, actor: CallContext["actor"]) {
    const disk = await this.opts.files.read(doc.path)
    if (disk !== null && doc.written !== null && disk !== doc.written) return false
    const text = treeFileText(doc.tree)
    doc.written = text
    // An assembly watching this part file sees the change as made by `actor`, not by "the file".
    this.wrote.set(doc.path, { text, actor })
    await this.opts.files.write(doc.path, text)
    return true
  }

  private async saveNotes(doc: Doc) {
    await this.opts.files.write(notesPath(doc.path), `${JSON.stringify(doc.notes, null, 2)}\n`)
  }

  /**
   * Who wrote a note on this file, as a shared space names them: the person signed in, when the file is in the
   * open project and that project is in a space (elsewhere a note names nobody).
   */
  private spaceLogin(path: string): string | undefined {
    if (!this.spaceView || !this.spaceRoot || !inside(this.spaceRoot, path)) return undefined
    return this.opts.spaces?.identity()?.login
  }

  /** A note was handled or opened again: when, and by whom (a GitHub name in a space, else who did it). */
  private noteStatusBy(doc: Doc, note: PartNote, actor: Actor) {
    note.statusAt = Date.now()
    note.statusBy = actor === "user" || actor === "file" ? (this.spaceLogin(doc.path) ?? actor) : actor
  }

  /** A framed or drawn area's picture (a PNG data URL), saved beside the notes as <note id>.png (no two machines pick the same). */
  private async saveNoteImage(doc: Doc, id: string, url: string) {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(url)
    if (!m) return undefined
    const name = `${id}.png`
    await this.opts.files.write(`${notesDir(doc.path)}/${name}`, fromBase64(m[1]))
    return name
  }

  /**
   * Editing a part inside its assembly: the assembly's notes on this part (by the names its components
   * give it there), which the person may have written while looking at the whole.
   */
  private async contextNotes(doc: Doc, all: boolean, reader: Reader | null = null) {
    const asm = doc.context
    if (!asm) return ""
    const parsed = parseTree((await this.opts.files.read(asm)) ?? "")
    if (!parsed.ok) return ""
    const about = this.aboutPart(parsed.tree, asm, doc)
    if (!about) return ""
    const file = this.docs.get(asm)?.notes ?? parseNotes(await this.opts.files.read(notesPath(asm)))
    const list = file.notes.filter((n) => (all || n.status === "open") && about(n))
    if (!list.length) return ""
    // Read here: not news on the next call either.
    const open = this.docs.get(asm)
    if (open) this.toldOf([{ doc: open, notes: list }], reader)
    const head = ta(
      `装配「${partName(asm)}」里关于这个零件的 ${list.length} 条备注（记在装配上：处理完用 open_part 打开装配再 resolve_note；位置是装配里的坐标）：`,
      `${plural(list.length, "note")} about this part in the assembly “${partName(asm)}” (kept on the assembly: when done, open the assembly with open_part, then resolve_note; positions are in the assembly’s coordinates):`,
    )
    return `${head}\n\n${notesText(list, true, ta("装配", "assembly"))}`
  }

  /** Whether an assembly's note is about the part `doc`, by the names the assembly's components give it (none: null). */
  private aboutPart(asmTree: Tree, asm: string, doc: Doc) {
    const names = asmTree.features.flatMap((f) => (f.op === "component" && f.file && this.partKey(besides(asm, f.file)) === doc.path ? [componentName(f)] : []))
    if (!names.length) return null
    const mine = (n: string) => names.some((b) => n === b || n.startsWith(`${b}#`) || n.startsWith(`${b}/`))
    return (n: PartNote) => Boolean((n.part && mine(n.part)) || n.parts?.some(mine))
  }

  /**
   * Open notes on the project's other open files: the agent works on one file at a time, and a note
   * left on another part would go unseen. With `fresh`, only the ones this reader hasn't been told of;
   * without, the assembly the part is edited in leaves out its notes on this part (get_notes lists those).
   */
  private notesElsewhere(doc: Doc, reader: Reader | null, fresh = false) {
    const root = this.project?.root
    const out: { doc: Doc; notes: PartNote[] }[] = []
    for (const d of this.docs.values()) {
      if (d === doc || (root && !inside(root, d.path))) continue
      const seen = reader ? d.seen[reader].note : 0
      const listed = !fresh && d.path === doc.context ? this.aboutPart(d.tree, d.path, doc) : null
      const notes = d.notes.notes.filter((n) => n.status === "open" && (!fresh || n.n > seen) && !listed?.(n))
      if (notes.length) out.push({ doc: d, notes })
    }
    return out
  }

  /** The reader has now been told of these notes: the per-call notice doesn't repeat them. */
  private toldOf(list: { doc: Doc; notes: PartNote[] }[], reader: Reader | null) {
    if (!reader) return
    for (const { doc, notes } of list) doc.seen[reader] = { ...doc.seen[reader], note: Math.max(doc.seen[reader].note, ...notes.map((n) => n.n)) }
  }

  /** For get_notes: which other files still have open notes, and how to read them (full paths: open_part takes them as they are). */
  private notesElsewhereText(doc: Doc, reader: Reader | null) {
    const list = this.notesElsewhere(doc, reader)
    if (!list.length) return ""
    this.toldOf(list, reader)
    const items = list.map(({ doc: d, notes }) => ta(`${d.path}（${notes.length} 条：${notes.map((n) => `${n.id}「${clip(n.text)}」`).join("、")}）`, `${d.path} (${notes.map((n) => `${n.id} “${clip(n.text)}”`).join(", ")})`))
    return ta(
      `别的文件上还有未处理的备注：${items.join("；")}。用 open_part 打开那个文件，再用 get_notes 读详情。`,
      `Other files have open notes: ${items.join("; ")}. Open that file with open_part, then read the details with get_notes.`,
    )
  }

  /**
   * For any call: notes on other files this reader hasn't heard of. Not "new": a file opened in the
   * window may bring notes written long ago. Marked as told by the caller once the call went through.
   */
  private newNotesElsewhere(doc: Doc, reader: Reader) {
    const list = this.notesElsewhere(doc, reader, true)
    if (!list.length) return null
    const items = list.map(({ doc: d, notes }) => ta(`${d.path} 上的 ${notes.map((n) => `${n.id}「${clip(n.text)}」`).join("、")}`, `${notes.map((n) => `${n.id} “${clip(n.text)}”`).join(", ")} on ${d.path}`))
    const text = ta(
      `◆ 别的文件上有你还没看过的备注：${items.join("；")}。用 open_part 打开那个文件，再用 get_notes 读详情。`,
      `◆ Other files have notes you haven’t seen: ${items.join("; ")}. Open that file with open_part, then read the details with get_notes.`,
    )
    return { text, list }
  }

  /** Where a note's picture is, as the agent can open it. */
  private noteImagePath(doc: Doc, name: string) {
    return `${notesDir(doc.path)}/${name}`
  }

  private async dataUrl(path: string) {
    const bytes = await this.opts.files.readBytes?.(path)
    return bytes ? `data:image/png;base64,${toBase64(bytes)}` : null
  }

  // ------------------------------------------------------------------ looks

  /**
   * Only colours or finishes changed since the kernel built `prev` (in the tree, or in a component's
   * file): hand it the new sources and tree, no rebuild. False when anything else changed: rebuild.
   */
  private async restyle(doc: Doc, prev: Tree): Promise<boolean> {
    const k = this.opts.kernel
    if (!k.restyle || !sameShape(prev, doc.tree)) return false
    await this.select(doc)
    if (this.built.get(doc.path) !== prev) return false
    // Handing over new sources stops the background checks of the last build: then only a rebuild restarts them.
    if ((await this.syncAssets(doc, doc.tree)) && doc.report?.checksPending) return false
    if (!(await k.restyle(this.effective(doc, doc.tree)))) return false
    this.built.set(doc.path, doc.tree)
    return true
  }

  /**
   * Rewrite a file besides the doc being changed: a component's part file given a colour from its
   * assembly, or put back by undo. `change` gets the text on disk and returns the new text (null: leave
   * it). Through its doc when that is open (its own undo list gets it too). The other open files that
   * read it (assemblies) restyle; `origin` is left to the caller, who adopts it. Returns the edit, or
   * null when nothing was written.
   */
  private async rewrite(path: string, change: (text: string) => string | null, ctx: CallContext, summary: string, origin?: Doc, opts: { undoable?: boolean; later?: Set<Doc> } = {}): Promise<FileEdit | null> {
    const open = this.docs.get(path)
    if (open) await this.fileChanged(open)
    const before = await this.opts.files.read(path)
    if (before === null) throw new InputError(ta(`读不到 ${path}`, `Can’t read ${path}`))
    const after = change(before)
    if (after === null || after === before) return null
    if (open) {
      const parsed = parseTree(after)
      if (!parsed.ok) throw new InputError(ta(`${path} 不是合法的特征树：${parsed.error}`, `${path} is not a valid feature tree: ${parsed.error}`))
      // `later`: the caller rebuilds the documents it collects here once it has told the window what changed.
      await this.adopt(open, parsed.tree, ctx.actor, { summary, undoable: opts.undoable, unbuilt: Boolean(opts.later) })
      opts.later?.add(open)
    } else {
      this.wrote.set(path, { text: after, actor: ctx.actor })
      await this.opts.files.write(path, after)
      await this.notesWritten(path)
    }
    const written = open?.written ?? after
    for (const d of this.docs.values()) {
      if (!d.assetWatch.has(path)) continue
      // Its watcher would take this write for news: it is ours, followed right here.
      d.assetSeen.set(path, `text:${written}`)
      // Shared parameters it reads: the new values are read before anything is built (its watcher would have, but it was told this write is ours).
      // Also for `origin`, which the caller adopts and so builds.
      const shared = d.shared?.path === path
      if (shared) {
        await this.refreshShared(d)
        this.assetsKeys.delete(d.path)
        this.built.delete(d.path)
      }
      if (d === origin) continue
      d.rev += 1
      d.changes = [{ rev: d.rev, actor: ctx.actor, at: Date.now(), summary, seq: ++d.seq }, ...d.changes].slice(0, MAX_CHANGES)
      if (opts.later) {
        this.built.delete(d.path)
        opts.later.add(d)
      } else if (shared || !(await this.restyle(d, d.tree))) await this.ensureKernel(d, true)
      // The window shows a new version only when told (a restyle doesn't go through the loading state).
      this.emitDoc(d)
    }
    return { path, before, after: written }
  }

  /** A notes file was written behind its document's back (restored, undone, redone): the notes in memory are read again, so the next note is added to these. */
  private async notesWritten(path: string) {
    for (const d of this.docs.values()) {
      if (notesPath(d.path) !== path) continue
      d.notes = parseNotes(await this.opts.files.read(path))
      this.emitDoc(d)
    }
  }

  /** A shared parameter file was written behind its users' back and nothing rewrote them: the documents using it read it again and are built again (collected in `later`). */
  private async sharedWritten(path: string, later: Set<Doc>) {
    for (const d of this.docs.values()) {
      if (!d.tree.uses || besides(d.path, d.tree.uses) !== path) continue
      await this.refreshShared(d)
      this.assetsKeys.delete(d.path)
      this.built.delete(d.path)
      d.rev += 1
      later.add(d)
    }
  }

  /**
   * The tree with `change` written into its info, or into one component's (a bought-in or standard part has
   * no file to carry it). A string is why it can't be done.
   */
  private infoEdit(tree: Tree, input: { info?: InfoChange; component?: string }): { tree: Tree; changed: boolean; on: string; who: string; now: PartInfo | undefined } | string {
    const patch = InfoPatch.safeParse(input.info ?? {})
    if (!patch.success) return ta(`info 里有不认识的字段或类型不对：${patch.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "info"} ${i.message}`).join("；")}。可写 title、partNumber、material、supplier、category、tags（字符串数组）、description。`, `info has an unknown field or a wrong type: ${patch.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "info"} ${i.message}`).join("; ")}. Fields: title, partNumber, material, supplier, category, tags (array of strings), description.`)
    const change: InfoChange = patch.data
    if (!infoFieldsOf(change)) return ta("info 里写要改的字段：title、partNumber、material、supplier、category、tags、description（写 null 是删掉）。", "Write the fields to change in info: title, partNumber, material, supplier, category, tags, description (null removes one).")
    if (input.component) {
      const key = input.component.trim()
      const comp = tree.features.find((f): f is Extract<Feature, { op: "component" }> => f.op === "component" && (f.id === key || componentName(f) === key))
      if (!comp) {
        const have = tree.features.flatMap((f) => (f.op === "component" ? [componentName(f)] : []))
        return ta(`没有叫「${key}」的零件：现在有 ${have.join("、") || "（还没有零件）"}。component 写零件的名字或 id，只有装配里有。`, `No part called “${key}”: there are ${have.join(", ") || "(no parts yet)"}. component is a part's name or id, and only an assembly has them.`)
      }
      const now = applyInfo(comp.info, change)
      const on = ta(`「${componentName(comp)}」`, `“${componentName(comp)}”`)
      return { tree: { ...tree, features: tree.features.map((f) => (f === comp ? withInfo(comp, now) : f)) }, changed: JSON.stringify(now) !== JSON.stringify(comp.info), on, who: on, now }
    }
    const now = applyInfo(tree.info, change)
    return { tree: withInfo(tree, now), changed: JSON.stringify(now) !== JSON.stringify(tree.info), on: ta("这个文件", "this file"), who: "", now }
  }

  private infoResult(e: Exclude<ReturnType<Engine["infoEdit"]>, string>): CommandResult {
    const text = infoText(e.now) || ta("（没有）", "(none)")
    return e.changed
      ? { ok: true, text: ta(`已更新${e.on}的零件信息（不改形状，不重建）：${text}`, `Updated the part info of ${e.on} (the shape is unchanged, no rebuild): ${text}`) }
      : { ok: true, text: ta(`零件信息没变：${text}`, `The part info didn’t change: ${text}`) }
  }

  private infoSummary(e: { who: string }, input: { info?: InfoChange }) {
    const touched = infoFieldsOf(input.info ?? {})
    return ta(`${e.who}零件信息：${touched}`, `part info${e.who ? ` of ${e.who}` : ""}: ${touched}`)
  }

  /** set_info on an open file: nothing is rebuilt, since info is not part of what a build reads. */
  private async setInfo(doc: Doc, input: { info?: InfoChange; component?: string }, ctx: CallContext): Promise<CommandResult> {
    const e = this.infoEdit(doc.tree, input)
    if (typeof e === "string") return fail(e)
    if (e.changed) await this.adopt(doc, e.tree, ctx.actor, { summary: this.infoSummary(e, input) })
    return this.infoResult(e)
  }

  /** set_info on a file that isn't open: written to the file, without opening it (a build would be for nothing). */
  private async setInfoFile(abs: string, input: { info?: InfoChange; component?: string }, ctx: CallContext): Promise<CommandResult> {
    let result: CommandResult | null = null
    const edit = await this.rewrite(
      abs,
      (text) => {
        const parsed = parseTree(text)
        if (!parsed.ok) throw new InputError(ta(`${abs} 不是合法的特征树：${parsed.error}`, `${abs} is not a valid feature tree: ${parsed.error}`))
        const e = this.infoEdit(parsed.tree, input)
        if (typeof e === "string") throw new InputError(e)
        result = this.infoResult(e)
        return e.changed ? treeFileText(e.tree) : null
      },
      ctx,
      ta("零件信息", "part info"),
    )
    if (edit) await this.rescan()
    return result ?? fail(ta(`读不到 ${abs}`, `Can’t read ${abs}`))
  }

  /**
   * set_appearance. In a part file: the whole part, or the parts named. In an assembly: a self-made
   * part's colour goes into its part file (every assembly using it follows); a standard part, a STEP
   * file, a sub-assembly, or `where: assembly` goes onto the component in this assembly.
   */
  private async setAppearance(doc: Doc, input: { parts?: string[]; color?: string | null; finish?: Finish | null; where?: "file" | "assembly" }, ctx: CallContext): Promise<CommandResult> {
    const change: LookChange = { color: input.color, finish: input.finish }
    if (change.color === undefined && change.finish === undefined) return fail(ta("写 color 或 finish（写 null 是清除）。", "Write color or finish (null clears it)."))
    const what = changeText(change)
    const parts = [...new Set((input.parts ?? []).map((p) => p.trim()).filter(Boolean))]
    if (!isAssembly(doc.path)) {
      await this.ensureKernel(doc)
      const names = doc.report?.parts?.map((p) => p.name) ?? []
      const unknown = parts.filter((p) => !names.includes(p))
      if (unknown.length)
        return fail(
          names.length
            ? ta(`没有叫「${unknown.join("、")}」的零件：现在有 ${names.join("、")}`, `No part called “${unknown.join(", ")}”: there are ${names.join(", ")}`)
            : ta("这个零件没有拆开：不写 parts，就是整个零件。", "This part isn’t split: leave out parts for the whole part."),
        )
      const tree = setPartLook(doc.tree, parts.length ? parts : undefined, change)
      if (tree === doc.tree) return { ok: true, text: `${ta("外观没变。", "The appearance didn’t change.")}\n${await this.looksText(doc)}` }
      await this.adopt(doc, tree, ctx.actor, { summary: ta(`${parts.length ? `「${parts.join("」「")}」` : "整个零件"}：${what}`, `${parts.length ? quoted(parts) : "the whole part"}: ${what}`) })
      const own = !parts.length ? Object.keys(doc.tree.appearance?.parts ?? {}) : []
      const ownText = own.length ? ta(`\n${own.join("、")} 另有自己的外观，以它们自己的为准。`, `\n${own.join(", ")} have their own appearance, which wins.`) : ""
      return { ok: true, text: `${ta("已设置（不改几何，不重建）。", "Set (the geometry is unchanged, no rebuild).")}${ownText}\n${await this.looksText(doc)}` }
    }

    if (!parts.length) return fail(ta("装配里要写 parts：装配里的零件名（get_state 的「外观」一行列着）。", "In an assembly, write parts: the names of the parts in the assembly (the “Appearance” line of get_state lists them)."))
    // The part names below come from the last build: catch up with component files saved since.
    await this.ensureKernel(doc)
    const comps = doc.tree.features.filter((f): f is Extract<Feature, { op: "component" }> => f.op === "component")
    // 「螺钉#3/垫圈」: the component with the longest name the part's name starts with, followed by # or /.
    const owner = (name: string) =>
      comps
        .map((f) => ({ f, base: componentName(f) }))
        .filter(({ base }) => name === base || name.startsWith(`${base}#`) || name.startsWith(`${base}/`))
        .sort((a, b) => b.base.length - a.base.length)[0]
    // A part's name inside its component (「外壳/上盖」→「上盖」); null: the component as a whole.
    const subOf = (name: string, base: string) => {
      const rest = name.slice(base.length).replace(/^#\d+/, "")
      return rest.startsWith("/") ? rest.slice(1) : null
    }
    const built = doc.report?.parts?.map((p) => p.name) ?? []
    // On this assembly, per component: the whole of it, and its parts by their names inside it.
    const onAssembly = new Map<string, { whole: boolean; subs: Set<string>; names: string[] }>()
    const inFiles = new Map<string, { file: string; parts: Set<string> | null; names: string[] }>()
    // Written into a part file, but what this assembly sets for the part still shows here.
    const shadowed: string[] = []
    for (const name of parts) {
      const hit = owner(name)
      if (!hit) {
        const have = comps.map((f) => componentName(f))
        return fail(ta(`装配里没有叫「${name}」的零件：现在有 ${have.join("、") || "（还没有零件）"}`, `The assembly has no part called “${name}”: it has ${have.join(", ") || "(no parts yet)"}`))
      }
      const sub = subOf(name, hit.base)
      if (sub && built.length && !built.includes(name)) return fail(ta(`装配里没有叫「${name}」的零件：现在有 ${built.join("、")}`, `The assembly has no part called “${name}”: it has ${built.join(", ")}`))
      const file = hit.f.file
      const own = !!file && !hit.f.standard && !/\.(step|stp)$/i.test(file) && !isAssembly(file)
      if (input.where === "assembly" || !own) {
        const e = onAssembly.get(hit.f.id) ?? { whole: false, subs: new Set<string>(), names: [] }
        if (sub) e.subs.add(sub)
        else e.whole = true
        e.names.push(name)
        onAssembly.set(hit.f.id, e)
        continue
      }
      const here = ownLook(hit.f.appearance, sub)
      if ((change.color !== undefined && here.color) || (change.finish !== undefined && here.finish)) shadowed.push(ta(`「${name}」${lookText(here)}`, `“${name}” ${lookText(here)}`))
      const abs = this.partKey(besides(doc.path, file!))
      const entry = inFiles.get(abs) ?? { file: file!, parts: new Set<string>(), names: [] }
      // The whole part (no sub) covers any of its parts named too.
      if (!sub) entry.parts = null
      else entry.parts?.add(sub)
      entry.names.push(name)
      inFiles.set(abs, entry)
    }
    if (input.where === "file" && onAssembly.size) {
      const names = [...onAssembly.values()].flatMap((e) => e.names)
      return fail(
        ta(
          `「${names.join("、")}」没有自己的零件文件（标准件、STEP 外购件或子装配）：颜色只能写在装配里，去掉 where 或写 where: "assembly"。`,
          `“${names.join(", ")}” have no part file of their own (standard parts, bought-in STEP parts or subassemblies): their color can only be written in the assembly. Leave out where, or write where: "assembly".`,
        ),
      )
    }

    const summary = ta(`「${parts.join("」「")}」：${what}`, `${quoted(parts)}: ${what}`)
    const features = doc.tree.features.map((f) => {
      const e = f.op === "component" ? onAssembly.get(f.id) : undefined
      if (!e || f.op !== "component") return f
      let next = e.whole ? setPartLook(f, undefined, change) : f
      if (e.subs.size) {
        // Clearing, for some of its parts, what the whole component sets: the others keep it, written for each.
        const top = next.appearance
        const cleared: LookChange = {}
        if (change.color === null && top?.color) cleared.color = null
        if (change.finish === null && top?.finish) cleared.finish = null
        if (cleared.color === null || cleared.finish === null) {
          const keep = { ...(cleared.color === null ? { color: top!.color } : {}), ...(cleared.finish === null ? { finish: top!.finish } : {}) }
          const map = { ...top?.parts }
          for (const n of built) {
            const s = owner(n)?.f.id === f.id ? subOf(n, componentName(f)) : null
            if (s && !e.subs.has(s)) map[s] = mergeLook(map[s], keep)
          }
          next = setPartLook({ ...next, appearance: { ...top, ...(Object.keys(map).length ? { parts: map } : {}) } }, undefined, cleared)
        }
        next = setPartLook(next, [...e.subs], change)
      }
      return next
    })
    const tree: Tree = features.some((f, i) => f !== doc.tree.features[i]) ? { ...doc.tree, features } : doc.tree
    const files: FileEdit[] = []
    const lines: string[] = []
    for (const [abs, e] of inFiles) {
      const edit = await this.rewrite(
        abs,
        (text) => {
          const parsed = parseTree(text)
          if (!parsed.ok) throw new InputError(ta(`${e.file} 不是合法的特征树：${parsed.error}`, `${e.file} is not a valid feature tree: ${parsed.error}`))
          const next = setPartLook(parsed.tree, e.parts ? [...e.parts] : undefined, change)
          return next === parsed.tree ? null : treeFileText(next)
        },
        ctx,
        summary,
        doc,
      )
      if (edit) files.push(edit)
      lines.push(
        ta(
          `「${e.names.join("」「")}」写进 ${e.file}${edit ? "" : "（本来就是这样）"}：用到这个零件的装配都跟着变。`,
          `${quoted(e.names)} written into ${e.file}${edit ? "" : " (it already was)"}: every assembly that uses this part follows.`,
        ),
      )
    }
    for (const [id, e] of onAssembly) {
      const f = comps.find((x) => x.id === id)!
      const several = e.names.some((n) => /^#\d+/.test(n.slice(componentName(f).length)))
      const copies = several ? ta("；同一个 component 放的几个一起变", "; the copies one component places change together") : ""
      lines.push(ta(`「${e.names.join("」「")}」写在装配的 component「${componentName(f)}」上，只在这个装配里${copies}。`, `${quoted(e.names)} written on the assembly’s component “${componentName(f)}”, only in this assembly${copies}.`))
    }
    if (shadowed.length)
      lines.push(
        ta(
          `这个装配里单独设过的仍然优先，这里看不到变化：${shadowed.join("、")}。要改回跟零件文件一致，parts 写它们、where 写 "assembly"，color 和 finish 写 null。`,
          `What this assembly sets on its own still wins, so no change shows here: ${shadowed.join(", ")}. To make them match the part file again, write them in parts, where: "assembly", and color and finish: null.`,
        ),
      )
    if (tree === doc.tree && !files.length) return { ok: true, text: `${ta("外观没变。", "The appearance didn’t change.")}\n${await this.looksText(doc)}` }
    await this.adopt(doc, tree, ctx.actor, { summary, files })
    return { ok: true, text: `${ta("已设置（不改几何，不重建）。", "Set (the geometry is unchanged, no rebuild).")}\n${lines.join("\n")}\n${await this.looksText(doc)}` }
  }

  /** 「外观：上盖 橙、底壳 未设置（白模）」 ("Appearance: …") for get_state and set_appearance. */
  private async looksText(doc: Doc) {
    await this.ensureKernel(doc)
    const list = (await this.opts.kernel.looks?.()) ?? []
    if (!list.length) return ta("外观：还没有实体。", "Appearance: no solid yet.")
    const one = (l: Look) =>
      isSet(l)
        ? lookText(l)
        : l.fileColor
          ? ta(`未设置（按 STEP 自带的颜色，主要是${colorWord(l.fileColor)}）`, `not set (the STEP file’s own colors, mostly ${colorWord(l.fileColor).trim()})`)
          : ta(`未设置（${SOURCE_DEFAULT[l.source]}）`, `not set (${SOURCE_DEFAULT[l.source]})`)
    if (list.length === 1 && !isAssembly(doc.path)) return `${ta("外观：", "Appearance: ")}${one(list[0].look)}`
    return `${ta("外观：", "Appearance: ")}${listed(list.map((p) => `${p.name} ${one(p.look)}${p.here ? ta("（这个装配里单独设的）", " (set in this assembly)") : ""}`))}`
  }

  // ------------------------------------------------------------------ kernel

  /**
   * Point the kernel at this part. A host with one kernel per part keeps each part's last build, so
   * switching back is a lookup, not a rebuild; a plain host holds one tree, rebuilt on every switch.
   */
  private async select(doc: Doc) {
    if (this.slot === doc.path) return
    if (this.opts.kernel.use) {
      // That part's kernel came back empty (first use, or dropped to make room): hand everything over again.
      if (await this.opts.kernel.use(doc.path)) {
        this.built.delete(doc.path)
        this.assetsKeys.delete(doc.path)
      }
    } else {
      // One kernel for every part: it now holds another part's tree and files.
      this.built.clear()
      this.assetsKeys.clear()
    }
    this.slot = doc.path
  }

  /**
   * Make the kernel hold this part's current tree (with its shared parameters). `opening`: the part is being
   * opened or shown (the person may cancel that); an edit being applied never is. `by`: who asked, when it's
   * the window (its loads give way when it opens another part).
   */
  private async ensureKernel(doc: Doc, force = false, opening = false, by?: Actor) {
    let sourcesChanged = false
    if (!force && this.slot === doc.path && this.built.get(doc.path) === doc.tree) {
      sourcesChanged = await this.syncAssets(doc, doc.tree)
      if (!sourcesChanged) return doc.report!
    }
    return this.withLoading(doc, opening, by, async () => {
      this.checkStop()
      await this.select(doc)
      sourcesChanged = (await this.syncAssets(doc, doc.tree)) || sourcesChanged
      if (force || sourcesChanged || this.built.get(doc.path) !== doc.tree) {
        this.checkStop()
        // Not built until this rebuild is done: one that is stopped half way leaves the part to build again.
        this.built.delete(doc.path)
        const tree = doc.tree
        doc.report = await this.opts.kernel.rebuild(this.effective(doc, tree), { background: true })
        this.built.set(doc.path, tree)
      }
      return doc.report!
    })
  }

  /** `cancellable`: opening the part, which the person may stop (an edit being applied isn't). */
  private async withLoading<T>(doc: Doc, cancellable: boolean, by: Actor | undefined, work: () => Promise<T>): Promise<T> {
    const previous = this.loading
    if (!previous || previous.path !== doc.path) this.loading = { path: doc.path, name: doc.name, startedAt: Date.now(), ...(cancellable ? { cancellable } : {}), ...(by ? { by } : {}) }
    this.emitDoc(doc)
    try {
      const result = await work()
      // Set in either language (it can change between the two builds).
      if (LOAD_FAILED.some((p) => doc.error?.startsWith(p))) doc.error = undefined
      return result
    } catch (e) {
      doc.error =
        e instanceof BuildStopped
          ? ta("已取消加载。再打开这个零件会接着加载。", "Loading was canceled. Open the part again to carry on.")
          : ta(`加载失败：${(e as Error)?.message ?? e}`, `Failed to load: ${(e as Error)?.message ?? e}`)
      throw e
    } finally {
      doc.preview = undefined
      this.loading = previous
      this.emitDoc(doc)
    }
  }

  /** The tree the kernel builds: the part's own, with its shared parameters (which win). */
  private effective(doc: Doc, tree: Tree) {
    return effectiveTree(tree, doc.shared)
  }

  /** The shared parameter file a part uses, as the tree text lists it (none, or one that failed to load: nothing). */
  private sharedOf(doc: Doc) {
    const sh = doc.shared
    return sh && !sh.error ? { file: sh.file, params: sh.params } : undefined
  }

  /** The tree and each step's result, the way most commands end their reply. */
  private treeOut(doc: Doc) {
    return treeText(doc.tree, doc.report!, this.sharedOf(doc))
  }

  /** The tree the window shows: shared parameters in the table, their notes saying where they come from. */
  private windowTree(doc: Doc): Tree {
    const sh = doc.shared
    if (!sh || sh.error) return doc.tree
    const eff = effectiveTree(doc.tree, sh)
    const notes = { ...(eff.paramNotes ?? {}) }
    for (const k of Object.keys(sh.params)) notes[k] = ta(`${sh.notes[k] ? `${sh.notes[k]}` : ""}（共享：${sh.file}）`, `${sh.notes[k] ? `${sh.notes[k]} ` : ""}(shared: ${sh.file})`)
    return { ...eff, paramNotes: notes }
  }

  /** (Re)load the part's shared parameter file, if it names one. */
  private async refreshShared(doc: Doc) {
    doc.shared = doc.tree.uses ? await loadShared(this.opts.files, doc.path, doc.tree.uses) : null
  }

  /**
   * What the part reads besides its own file, handed to the kernel when it changes: STEP imports, an
   * assembly's components (recursively, with their shared parameters), and the assembly around a part
   * edited in context. Unchanged files (by size and modification time) aren't read again. Returns
   * whether anything changed.
   */
  private async syncAssets(doc: Doc, tree: Tree) {
    const files = this.opts.files
    const scan = new SourceScan()
    const probe = await gather(files, doc.path, tree, [], false, scan)
    const ctx = doc.context ? await this.contextOf(doc, false, scan) : null
    this.watchAssets(doc, [...probe.watch, ...(doc.shared ? [doc.shared.path] : []), ...(ctx?.watch ?? [])])
    const key = JSON.stringify([doc.path, probe.signature, ctx?.key ?? null])
    if (key === this.assetsKeys.get(doc.path)) return false
    await scan.hydrate()
    const full = probe
    const context = ctx?.source ?? null
    await this.opts.kernel.preparePreview?.(doc.path, this.effective(doc, tree), full.assets, full.components, context, this.project && inside(this.project.root, doc.path) ? this.project.root : null)
    this.checkStop()
    await this.opts.kernel.setAssets?.(full.assets)
    this.checkStop()
    await this.opts.kernel.setComponents?.(full.components)
    this.checkStop()
    await this.opts.kernel.setContext?.(context)
    this.assetsKeys.set(doc.path, key)
    return true
  }

  /**
   * The assembly a part is edited in: this part's placement and every other component's, worked out
   * with the assembly's parameters. `read`: with the components' contents (else only what to watch).
   */
  private async contextOf(doc: Doc, read: boolean, scan?: SourceScan): Promise<{ source: ContextSource; watch: string[]; key: string; note?: string } | null> {
    const asm = doc.context!
    const files = this.opts.files
    const text = await files.read(asm)
    if (text === null) return null
    const parsed = parseTree(text)
    if (!parsed.ok) return null
    const shared = parsed.tree.uses ? await loadShared(files, asm, parsed.tree.uses) : null
    const tree = effectiveTree(parsed.tree, shared)
    try {
      resolveParams(tree.params)
    } catch {
      return null
    }
    const g = await gather(files, asm, tree, [], read, scan)
    const comps = tree.features.filter((f): f is Extract<Feature, { op: "component" }> => f.op === "component" && !f.hidden && !!f.file)
    const canon = (f: string) => files.canonical?.(besides(asm, f)) ?? besides(asm, f)
    const mine = comps.filter((c) => canon(c.file!) === doc.path)
    if (!mine.length) return null
    // The kernel builds the assembly to place everything (mates need the parts' shapes).
    const source: ContextSource = { assembly: partName(asm), tree, components: g.components, self: mine[0].file! }
    const watch = [asm, ...g.watch, ...(shared ? [shared.path] : [])]
    const first = mine[0].name ?? mine[0].id
    const note = mine.length > 1 ? ta(`这个零件在装配里用了 ${mine.length} 次，按第一个（${first}）的位置显示其他零件`, `This part is used ${mine.length} times in the assembly: the other parts are shown around the first one (${first})`) : undefined
    return { source, watch, key: JSON.stringify([text, g.signature, shared?.text ?? null]), note }
  }

  /** A STEP file the part imports changed on disk: rebuild, as a change by 「文件」. */
  private watchAssets(doc: Doc, paths: string[]) {
    for (const [p, stop] of doc.assetWatch) {
      if (paths.includes(p)) continue
      stop()
      doc.assetWatch.delete(p)
      doc.assetSeen.delete(p)
    }
    for (const p of paths) {
      if (doc.assetWatch.has(p)) continue
      void this.assetState(p).then((st) => doc.assetSeen.set(p, st))
      doc.assetWatch.set(
        p,
        this.opts.files.watch(p, () =>
          this.onDisk(async () => {
            if (this.docs.get(doc.path) !== doc) return
            // Saved again with the same content (an editor, another engine's check): nothing to rebuild.
            const st = await this.assetState(p)
            if (st === doc.assetSeen.get(p)) return
            doc.assetSeen.set(p, st)
            const ours = this.wrote.get(p)
            const mine = ours !== undefined && st === `text:${ours.text}`
            // Our own writes went through the history's wrapper already; this one came from outside (an editor, git).
            if (!mine && !this.isPreviewPath(doc.path)) this.trackedChange(p, "file")
            if (doc.shared?.path === p) {
              await this.refreshShared(doc)
              // writeShared already rebuilt every part using it and logged who changed what.
              if (mine) return
            }
            this.assetsKeys.delete(doc.path)
            doc.rev += 1
            // Only its colours changed: no rebuild (the shapes are cached by geometry).
            const restyled = await this.restyle(doc, doc.tree)
            const file = p.split(/[\\/]/).pop()
            const summary = ta(`${file} 更新了${restyled ? "（只改了外观）" : "，已重建"}`, `${file} changed${restyled ? " (appearance only)" : ", rebuilt"}`)
            doc.changes = [{ rev: doc.rev, actor: mine ? ours.actor : ("file" as const), at: Date.now(), summary, seq: ++doc.seq }, ...doc.changes].slice(0, MAX_CHANGES)
            if (!restyled) await this.ensureKernel(doc, true)
            this.emitDoc(doc)
          }),
        ),
      )
    }
  }

  /** A watched file's content as a string to compare: the text of a part or parameter file, size and time of a STEP file. */
  private async assetState(p: string): Promise<string> {
    if (/\.json$/i.test(p)) return `text:${(await this.opts.files.read(p)) ?? ""}`
    const st = (await this.opts.files.stat?.(p)) ?? null
    return st ? `stat:${st.size}:${st.mtimeMs}` : "missing"
  }

  /** A superseded edit's port: no build, the last report stands in (the edit's own reply is all that reads it). */
  private unbuilt(doc: Doc): KernelPort {
    return {
      rebuild: async () => doc.report ?? (await this.ensureKernel(doc)),
      inspect: (what, selector) => this.opts.kernel.inspect(what, selector),
    }
  }

  private port(doc: Doc, background = true): KernelPort {
    return {
      rebuild: async (t) => this.withLoading(doc, false, undefined, async () => {
        await this.select(doc)
        this.built.delete(doc.path)
        if (t.uses !== doc.shared?.file) doc.shared = t.uses ? await loadShared(this.opts.files, doc.path, t.uses) : null
        await this.syncAssets(doc, t)
        const r = await this.opts.kernel.rebuild(this.effective(doc, t), { background })
        this.built.set(doc.path, t)
        return r
      }),
      inspect: (what, selector) => this.opts.kernel.inspect(what, selector),
    }
  }

  /** The window's own kernel calls: drawing, clicking, measuring, exporting the part it shows. */
  kernelCall(path: string, call: KernelCall, currentOnly = path === this.active): Promise<unknown> {
    const shown = this.docs.get(path)
    return this.exclusive(async () => {
      const doc = this.docs.get(path)
      if (currentOnly && (!shown || doc !== shown || path !== this.active)) throw new BuildStopped()
      if (!doc) throw new Error(ta("这个零件已经关闭了", "This part has been closed"))
      // The person cancelled its load: the window doesn't start it again by asking to draw it (opening it does).
      if (CANCELLED.some((p) => doc.error?.startsWith(p)) && this.built.get(doc.path) !== doc.tree) throw new BuildStopped()
      await this.ensureKernel(doc, false, true, "user")
      const k = this.opts.kernel
      switch (call.op) {
        case "display":
          return k.display(call.index)
        case "pick":
          return k.pick(call.kind, call.hash, call.point)
        case "locate":
          return k.locate(call.kind, call.selector, call.before)
        case "selectorFor":
          return k.selectorFor(call.kind, call.hashes, call.before)
        case "faceEdges":
          return k.faceEdges(call.hash, call.before)
        case "measure":
          return k.measure(call.targets)
        case "sizes":
          return k.sizes(call.parts)
        case "dims":
          return k.dimensions()
        case "drawing":
          return k.drawing(call.iso, drawingRequest(call))
        case "export":
          return k.exportBody(call.format, call.index)
      }
    })
  }

  private async one(t: Target): Promise<MeasureSpec> {
    if (t.feature) return { kind: "feature", id: t.feature }
    if (t.part) return { kind: "part", name: t.part }
    if (t.point) return { kind: "point", at: t.point }
    const kind = t.face ? "face" : "edge"
    const selector = t.face ?? t.edge
    if (!selector) throw new InputError(ta("要写 face、edge、feature、part 或 point 之一", "Write one of face, edge, feature, part or point"))
    const hashes = await this.opts.kernel.locate(kind, selector)
    if (!hashes?.length) throw new InputError(ta(`选择器什么都没选中：${JSON.stringify(selector)}`, `The selector selects nothing: ${JSON.stringify(selector)}`))
    if (hashes.length > 1)
      throw new InputError(ta(`选择器选中了 ${hashes.length} 个，要正好一个（加 near 或更多条件）：${JSON.stringify(selector)}`, `The selector selects ${hashes.length}; it must select exactly one (add near or more conditions): ${JSON.stringify(selector)}`))
    return { kind, hash: hashes[0], point: [0, 0, 0] }
  }

  // ----------------------------------------------------------- observation

  private async stateText(doc: Doc, reader: Reader | null = null) {
    const report = await this.ensureKernel(doc)
    const open = doc.notes.notes.filter((n) => n.status === "open")
    const lines = [ta(`${isAssembly(doc.path) ? "装配" : "零件"}：${doc.path}（第 ${doc.rev} 版）`, `${isAssembly(doc.path) ? "Assembly" : "Part"}: ${doc.path} (version ${doc.rev})`)]
    if (doc.error) lines.push(`⚠ ${doc.error}`)
    // A shared file that loads and has values is named on the parameters line below.
    if (doc.tree.uses) {
      if (doc.shared?.error) lines.push(`⚠ ${doc.shared.error}`)
      else if (!Object.keys(doc.shared?.params ?? {}).length) lines.push(ta(`共享参数文件：${doc.tree.uses}（空）`, `Shared parameter file: ${doc.tree.uses} (empty)`))
    }
    const shadow = shadowed(doc.tree, doc.shared)
    if (shadow.length) lines.push(shadowWarning(shadow))
    const clash = sharedNameClash(doc.shared)
    if (clash) lines.push(`⚠ ${clash}`)
    if (doc.context) {
      const refs = (report.refs ?? []).map((r) => r.name)
      lines.push(ta(`在装配「${partName(doc.context)}」里编辑：其他零件 ${refs.join("、") || "（没有）"} 半透明显示，只读`, `Editing inside the assembly “${partName(doc.context)}”: the other parts ${refs.join(", ") || "(none)"} are shown see-through, read-only`))
    }
    if (report.parts?.length) {
      const sized = report.parts.map((p) => ({ name: p.name, size: p.size.map((x) => Math.round(x * 10) / 10).join("×") }))
      lines.push(ta(`零件：${sized.map((p) => `${p.name}（${p.size}）`).join("、")}`, `Parts: ${sized.map((p) => `${p.name} (${p.size})`).join(", ")}`))
    }
    if (report.body) lines.push(await this.looksText(doc))
    if (infoText(doc.tree.info)) lines.push(ta(`零件信息：${infoText(doc.tree.info)}`, `Part info: ${infoText(doc.tree.info)}`))
    lines.push(treeText(doc.tree, report, this.sharedOf(doc)))
    lines.push(
      open.length
        ? ta(`未处理的备注 ${open.length} 条：${open.map((n) => `${n.id}「${clip(n.text)}」`).join("、")}（get_notes 看详情）`, `${plural(open.length, "open note")}: ${open.map((n) => `${n.id} “${clip(n.text)}”`).join(", ")} (get_notes for details)`)
        : ta("没有未处理的备注。", "No open notes."),
    )
    if (doc.changes.length) {
      const who = (a: Actor) => (a === reader ? ta("你", "you") : WHO(a).trim())
      const changes = doc.changes.slice(0, 6).map((c) => ta(`- 第 ${c.rev} 版 · ${who(c.actor)}：${c.summary}`, `- version ${c.rev} · ${who(c.actor)}: ${c.summary}`))
      lines.push(`${ta("最近的改动：", "Recent changes:")}\n${changes.join("\n")}`)
    }
    return lines.join("\n")
  }

  /**
   * The part info of each part the build reported (by the name its parts carry), as the BOM lists it. Starts
   * from the part file the part really is, and puts over it, field by field, what the assembly that holds the
   * part says on the component. For a part inside a sub-assembly that is the sub-assembly's component for it,
   * not the outer assembly's component for the sub-assembly: that one describes the sub-assembly itself. A STEP
   * file or a standard part has no file info, only its component's. Where a part came from is the kernel's
   * `trail` (the components it came through, by id); a build without one is followed by the part's name.
   */
  private async partInfos(doc: Doc, parts: { name: string; trail?: Trail }[]): Promise<Map<string, PartInfo>> {
    const out = new Map<string, PartInfo>()
    if (!isAssembly(doc.path)) return out
    const trees = new Map<string, Tree | null>()
    const treeOf = async (abs: string) => {
      if (trees.has(abs)) return trees.get(abs)!
      let tree = this.docs.get(abs)?.tree ?? null
      if (!tree) {
        const text = await this.opts.files.read(abs)
        const parsed = text === null ? null : parseTree(text)
        tree = parsed?.ok ? parsed.tree : null
      }
      trees.set(abs, tree)
      return tree
    }
    type Comp = Extract<Feature, { op: "component" }>
    const componentsOf = (tree: Tree) => tree.features.filter((f): f is Comp => f.op === "component")
    /** The info of `comp` as a part of its assembly: its file's info (when it is a part file) under its own. */
    const infoOf = async (at: { path: string; tree: Tree }, comp: Comp) => {
      if (!comp.file || comp.standard || /\.(step|stp)$/i.test(comp.file)) return { info: mergedInfo(undefined, comp.info) }
      const abs = this.partKey(besides(at.path, comp.file))
      const sub = await treeOf(abs)
      return { info: mergedInfo(sub?.info, comp.info), abs, sub, assembly: isAssembly(comp.file) }
    }
    for (const { name, trail } of parts) {
      let at: { path: string; tree: Tree } | null = { path: doc.path, tree: doc.tree }
      let info: PartInfo | undefined
      if (trail?.length) {
        for (let i = 0; at && i < trail.length; i++) {
          const comp = componentsOf(at.tree).find((f) => f.id === trail[i].component)
          if (!comp) break
          const got = await infoOf(at, comp)
          if (i === trail.length - 1 || !("assembly" in got) || !got.assembly) {
            info = got.info
            break
          }
          at = got.sub ? { path: got.abs!, tree: got.sub } : null
        }
      } else {
        const rest = name.split("/")
        for (let depth = 0; at && depth < 8; depth++) {
          const seg = rest.shift()
          const comp = seg === undefined ? undefined : componentsOf(at.tree).find((f) => componentName(f) === seg.replace(/#\d+$/, ""))
          if (!comp) break
          const got = await infoOf(at, comp)
          if (!("assembly" in got) || !got.assembly) {
            info = got.info
            break
          }
          at = got.sub ? { path: got.abs!, tree: got.sub } : null
        }
      }
      if (info) out.set(name, info)
    }
    return out
  }

  /** The parts list of what was built, with the info of each part. */
  private async bomOf(doc: Doc, report: BuildReport) {
    const built = (await this.opts.kernel.looks?.()) ?? []
    const looks = new Map(built.map((l) => [l.name, l.look]))
    const trails = new Map(built.flatMap((l) => (l.trail ? [[l.name, l.trail] as const] : [])))
    return bomText(doc, report, looks, await this.partInfos(doc, bomParts(doc, report, looks).map((p) => ({ name: p.name, trail: trails.get(p.name) }))))
  }

  private async look(doc: Doc, input: Record<string, unknown>): Promise<CommandResult> {
    const screen = this.opts.screen?.()
    if (!screen)
      return fail(
        ta(
          "看图要在 Turnery 窗口里渲染：先打开 Turnery App（命令行 turnery open <零件>），再调用 look。其余命令不需要窗口。",
          "Pictures are rendered in the Turnery window: open the Turnery app first (from the command line: turnery open <part>), then call look. The other commands don’t need the window.",
        ),
      )
    const report = await this.ensureKernel(doc)
    const at = input.at as string | undefined
    const index = at ? doc.tree.features.findIndex((f) => f.id === at) : -1
    if (at && index < 0) return fail(ta(`找不到特征「${at}」`, `Can’t find the feature “${at}”`))
    const display = await this.opts.kernel.display(index >= 0 ? index : undefined)
    if (!display.mesh && !display.refs?.length) return fail(ta("还没有实体可以看。", "There is no solid to look at yet."))
    const size = (input.size as "normal" | "large" | undefined) ?? "normal"
    const H = LOOK_SIZE[size][1]
    const whole = modelBox(display) ?? refsBox(display)

    // A cut: which side goes, and the view that looks straight at the cut.
    const sec = input.section as { plane: "XY" | "XZ" | "YZ"; offset?: number | string } | undefined
    let section: LookSection | undefined
    if (sec) {
      const axis = ({ XY: "Z", XZ: "Y", YZ: "X" } as const)[sec.plane]
      const i = { X: 0, Y: 1, Z: 2 }[axis]
      const atValue = sec.offset !== undefined ? evalNum(sec.offset, report.params) : whole ? (whole[0][i] + whole[1][i]) / 2 : 0
      section = { axis, at: atValue }
    }
    const hide = (input.hide as string[] | undefined) ?? []
    const known = new Set([...(display.parts ?? []).map((p) => p.name), ...(display.refs ?? []).flatMap((r) => [r.name, r.id])])
    const unknown = hide.filter((n) => !known.has(n))
    if (unknown.length)
      return fail(
        ta(
          `hide 里的「${unknown.join("、")}」不是零件或参考体的名字${known.size ? `：现在有 ${[...known].join("、")}` : "：现在只有一个没名字的实体"}`,
          `“${unknown.join(", ")}” in hide: not the name of a part or a reference body${known.size ? `: there are ${[...known].join(", ")}` : ": there is only one solid, with no name"}`,
        ),
      )

    // Parts pulled apart by the same explode as the window's and export's.
    const explode = display.parts?.length ? Math.min(1, Math.max(0, Number(input.explode ?? 0) || 0)) : 0

    // Framing: an explicit focus frames every view on it; otherwise a small last change gets a close-up of its own.
    const focusIn = input.focus as string | { part: string } | { faces: Record<string, unknown> } | undefined
    let focus: { box: Box; name: string; facing?: V3 } | null = null
    if (focusIn !== undefined) {
      const res = await this.focusBox(doc, display, focusIn)
      if ("error" in res) return fail(res.error)
      focus = res
      // A part pulled apart is framed where it is drawn.
      const moved = explode && typeof focusIn === "object" && "part" in focusIn ? display.parts?.find((p) => p.name === focusIn.part) : undefined
      if (moved) focus.box = focus.box.map((c) => c.map((x, i) => x + moved.explode[i] * explode)) as Box
    }
    const sectionView = section ? ({ Z: "top", Y: "front", X: "right" } as const)[section.axis] : null
    const views = (input.views as string[] | undefined)?.length
      ? (input.views as string[])
      : sectionView
        ? [sectionView, "iso"]
        : focus?.facing
          ? ["iso"]
          : focus
            ? ["iso", "front"]
            : ["iso", "front", "top", "right"]
    const closeUp = ta("特写：", "Close-up: ")
    // names: one per shot, for the files the command line writes (turnery look / call look).
    const names: string[] = views.map((v) => (VIEW_DIR[v] ? v : "iso"))
    const shots: LookShot[] = views.map((v) =>
      focus
        ? { label: `${closeUp}${focus.name} · ${viewLabel(v) ?? v}`, dir: VIEW_DIR[v] ?? VIEW_DIR.iso, box: focus.box, padding: FOCUS_PADDING }
        : { label: viewLabel(v) ?? v, dir: VIEW_DIR[v] ?? VIEW_DIR.iso },
    )
    // Faces that all face one way: one more picture straight at them (a front view would show a side wall edge-on).
    if (focus?.facing && !(input.views as string[] | undefined)?.length) {
      const f = focus.facing
      // Never exactly along Z: the snapshotter's up vector is +Z.
      const dir: V3 = Math.abs(f[2]) > 0.9999 ? [0, -1e-4 * Math.sign(f[2] || 1), f[2]] : f
      shots.push({ label: `${closeUp}${focus.name} · ${ta("正对着看", "looking straight at them")}`, dir, box: focus.box, padding: FOCUS_PADDING })
      names.push("facing")
    }
    const dir = input.dir as number[] | undefined
    if (dir) {
      const l = Math.hypot(...dir)
      if (!l) return fail(ta("dir 不能是 [0, 0, 0]", "dir can’t be [0, 0, 0]"))
      const label = ta(`从 (${dir.join(", ")}) 方向看${focus ? `（特写：${focus.name}）` : ""}`, `From direction (${dir.join(", ")})${focus ? ` (close-up: ${focus.name})` : ""}`)
      shots.push({ label, dir: [dir[0] / l, dir[1] / l, dir[2] / l], box: focus?.box, padding: focus ? FOCUS_PADDING : undefined })
      names.push("dir")
    }
    let auto: Box | null = null
    // The last change's close-up is framed where the parts are assembled: not while they are pulled apart.
    if (!focus && !explode) {
      auto = autoFocus(display)
      const f = doc.tree.features[display.index]
      if (auto) {
        shots.push({ label: ta(`特写：${f ? displayName(doc.tree, f) : "最后一步"}（自动）`, `Close-up: ${f ? displayName(doc.tree, f) : "the last step"} (automatic)`), dir: VIEW_DIR.iso, box: auto, padding: FOCUS_PADDING })
        names.push("closeup")
      }
    }

    const pins = input.notes === false ? [] : doc.notes.notes.filter((n) => n.status === "open" && pinned(n)).map((n) => ({ n: n.n, point: n.point, ...(n.part ? { part: n.part } : {}) }))
    const plain = input.plain === true
    const images = await screen.look({ display, views, highlight: input.highlight as string | undefined, pins, shots, section, hide: hide.length ? hide : undefined, size, plain, ...(explode ? { explode } : {}) })
    const exploded = explode ? ta(`，爆炸 ${Math.round(explode * 100)}%`, `, exploded ${Math.round(explode * 100)}%`) : ""
    const step = (at ? ta(`（回滚到「${displayName(doc.tree, doc.tree.features[index])}」这一步）`, ` (rolled back to the step “${displayName(doc.tree, doc.tree.features[index])}”)`) : "") + exploded
    const colours = plain ? "" : lookLegend(display, hide)
    const legend = input.highlight
      ? ta(`蓝色 = 高亮的特征，${colours ? "其余按零件的颜色" : "灰色 = 其余"}`, `Blue = the highlighted feature, ${colours ? "the rest in the parts’ colors" : "gray = the rest"}`)
      : colours
        ? ta(`按零件的颜色画（${colours}）`, `Drawn in the parts’ colors (${colours})`)
        : plain
          ? ta("白模", "Clay")
          : ta("蓝色 = 这一步新生成的面，橙色 = 被它修改的面", "Blue = faces this step created, orange = faces it changed")
    const labels = shots.map((s) => s.label)
    const pinsText = pins.length ? ta("；圆圈数字 = 备注编号", "; circled numbers = note numbers") : ""
    const lines = [ta(`视图：${labels.join("、")}${step}。${legend}${pinsText}。`, `Views: ${labels.join(", ")}${step}. ${legend}${pinsText}.`)]
    if (section) {
      const cut = round2(section.at)
      lines.push(
        ta(
          `剖视：在 ${section.axis} = ${cut} 处剖开，去掉了${{ Z: "上面（+Z）", Y: "前面（-Y）", X: "右面（+X）" }[section.axis]}那一侧。`,
          `Section: cut at ${section.axis} = ${cut}, with the ${{ Z: "top (+Z)", Y: "front (-Y)", X: "right (+X)" }[section.axis]} side removed.`,
        ),
      )
    }
    if (whole) {
      // The whole picture frames the parts that are drawn, where they are drawn: pulled apart, without hidden ones.
      const apart = display.parts?.length ? drawnBox(display, { explode, hidden: new Set(display.parts.flatMap((p, k) => (hide.includes(p.name) ? [k] : []))) }) : null
      const drawn: Box = apart ? [apart.min.toArray(), apart.max.toArray()] : whole
      const scales = [...new Set(shots.map((s) => s.box ?? null))].map((b) => {
        const scale = scaleText(mmPerPixel(b ?? drawn, H, b ? FOCUS_PADDING : LOOK_PADDING))
        return ta(`${b ? `特写（${sizeText(b)} mm）` : "整件"} 1 px ≈ ${scale} mm`, `${b ? `close-up (${sizeText(b)} mm)` : "whole model"} 1 px ≈ ${scale} mm`)
      })
      lines.push(
        ta(
          `整件 ${sizeText(whole)} mm；${scales.join("；")}。小于 3 px 的细节看不清：用 focus（特征 id、{ part } 或 { faces }）放大，用 section 剖开看里面。`,
          `Whole model ${sizeText(whole)} mm; ${scales.join("; ")}. Details under 3 px can’t be made out: zoom in with focus (a feature id, { part } or { faces }), cut it open with section to see inside.`,
        ),
      )
    }
    if (auto) lines.push(ta("最后一步的改动只占整件的一小块，已自动加了一张特写。", "The last step changed only a small area of the model: a close-up was added automatically."))
    return { ok: true, text: lines.join("\n"), images, imageNames: names }
  }

  /** The box `look` frames for a feature id, a part (or reference body) by name, or a face selector. */
  private async focusBox(doc: Doc, d: DisplayData, focus: string | { part: string } | { faces: Record<string, unknown> }): Promise<{ box: Box; name: string; facing?: V3 } | { error: string }> {
    if (typeof focus === "string") {
      const f = doc.tree.features.find((x) => x.id === focus)
      if (!f) return { error: ta(`找不到特征「${focus}」`, `Can’t find the feature “${focus}”`) }
      const box = boxOfGroups(d, (g) => g.origin === focus)
      if (box) return { box, name: displayName(doc.tree, f) }
      const name = displayName(doc.tree, f)
      return {
        error: ta(
          `「${name}」生成的面现在都不在了（被后面的特征盖掉或切掉了），框不出来：换一个特征，或者用 at 回滚到它那一步看`,
          `None of the faces “${name}” made are left (later features covered or cut them away), so it can’t be framed: pick another feature, or roll back to its step with at and look there`,
        ),
      }
    }
    if ("part" in focus) {
      const k = d.parts?.findIndex((p) => p.name === focus.part) ?? -1
      if (k >= 0) return { box: boxOfGroups(d, (g) => g.part === k)!, name: focus.part }
      const ref = d.refs?.find((r) => r.name === focus.part || r.id === focus.part)
      if (ref) return { box: meshBox(ref.mesh.vertices), name: ref.name }
      const names = [...(d.parts ?? []).map((p) => p.name), ...(d.refs ?? []).map((r) => r.name)]
      return { error: ta(`没有叫「${focus.part}」的零件或参考体${names.length ? `：现在有 ${names.join("、")}` : ""}`, `No part or reference body called “${focus.part}”${names.length ? `: there are ${names.join(", ")}` : ""}`) }
    }
    const hashes = await this.opts.kernel.locate("face", focus.faces)
    if (!hashes?.length) return { error: ta(`选择器什么都没选中：${JSON.stringify(focus.faces)}`, `The selector selects nothing: ${JSON.stringify(focus.faces)}`) }
    const set = new Set(hashes)
    const box = boxOfGroups(d, (g) => set.has(g.hash))
    // A flat face is framed with some of what is around it, and looked at straight on.
    const facing = facingOf(d, (g) => set.has(g.hash)) ?? undefined
    return box
      ? { box: padFlat(box), name: ta(`${hashes.length} 个面`, plural(hashes.length, "face")), facing }
      : { error: ta("选中的面不在显示的这一步里（用了 at 时，focus.faces 按最新一步选）", "The selected faces aren’t in the step shown (with at, focus.faces selects on the latest step)") }
  }

  private async show(doc: Doc, input: Record<string, unknown>): Promise<CommandResult> {
    if (this.active !== doc.path) {
      this.active = doc.path
      this.emitDoc(doc)
    }
    if (input.clear) {
      this.emit({ type: "show", request: { path: doc.path, clear: true } })
      return { ok: true, text: ta("已取消高亮。", "Cleared the highlight.") }
    }
    const label = input.label as string | undefined
    if (input.feature) {
      const f = doc.tree.features.find((x) => x.id === input.feature)
      if (!f) return fail(ta(`找不到特征「${input.feature}」`, `Can’t find the feature “${input.feature}”`))
      this.emit({ type: "show", request: { path: doc.path, feature: f.id, label: label ?? displayName(doc.tree, f) } })
      return { ok: true, text: ta(`已在窗口里高亮「${displayName(doc.tree, f)}」。`, `Highlighted “${displayName(doc.tree, f)}” in the window.`) }
    }
    const kind = input.faces ? "face" : input.edges ? "edge" : null
    if (!kind) return fail(ta("写 feature、faces 或 edges 之一。", "Write one of feature, faces or edges."))
    await this.ensureKernel(doc)
    const hashes = await this.opts.kernel.locate(kind, input.faces ?? input.edges)
    if (!hashes?.length) return fail(ta("选择器什么都没选中。", "The selector selects nothing."))
    this.emit({ type: "show", request: { path: doc.path, kind, hashes, label } })
    return { ok: true, text: ta(`已在窗口里高亮 ${hashes.length} ${kind === "face" ? "个面" : "条边"}。`, `Highlighted ${plural(hashes.length, kind)} in the window.`) }
  }

  private async openNote(path: string, format: ExportAnyFormat, input: Pick<ExportInput, "open" | "app">): Promise<string> {
    if (!input.open) return ""
    if (!this.opts.openFile)
      return ta(
        "。当前模式不能自动打开外部软件（无窗口模式），文件已保存，可手动打开",
        ". Can't open an external app in this mode (windowless); the file is saved so you can open it yourself",
      )
    const res = await this.opts.openFile(path, { format, app: input.app })
    if (res.ok) return res.app ? ta(`，已在 ${res.app} 中打开`, `, opened in ${res.app}`) : ta("，已在默认软件中打开", ", opened in the default app")
    return ta(`。⚠ 没能打开外部软件：${res.reason}`, `. ⚠ Couldn't open an external app: ${res.reason}`)
  }

  private async exportPart(doc: Doc, input: ExportInput, ctx: CallContext): Promise<CommandResult> {
    const rawPath = input.path?.trim()
    const ext = rawPath?.split(".").pop()?.toLowerCase()
    const inferred = ext === "stp" ? "step" : ext === "md" ? "bom" : ext
    const format = input.format ?? (rawPath ? inferred : input.open ? "3mf" : undefined)
    if (format !== "step" && format !== "stl" && format !== "3mf" && format !== "py" && format !== "json" && format !== "bom" && format !== "png" && format !== "svg" && format !== "turnery")
      return fail(
        ta(
          "不知道导出成什么：写 format（step / stl / 3mf / py / json / bom / png / svg / turnery），或者给 path 带上对应扩展名。",
          "Unknown export format: pass format (step / stl / 3mf / py / json / bom / png / svg / turnery), or give path with a matching extension.",
        ),
      )
    let path = rawPath
      ? !/^([A-Za-z]:)?[\\/]/.test(rawPath) && ctx.cwd
        ? `${ctx.cwd.replace(/[\\/]+$/, "")}/${rawPath}`
        : rawPath
      : defaultExportPath(doc.path, doc.name, format, this.project?.root)
    if (format === "png" || format === "svg") return this.exportFigure(doc, input, path, format)
    if (format === "turnery") return this.exportPackage(doc, input, path)
    let data: string | Uint8Array | null
    if (format === "py") {
      if (isAssembly(doc.path)) return fail(ta("装配不能导出成 build123d 代码：请分别打开每个零件导出", "An assembly can’t be exported as build123d code: open each part and export it on its own"))
      data = toBuild123d(this.effective(doc, doc.tree), { title: doc.name })
    } else if (format === "json") data = treeFileText(doc.tree)
    else if (format === "bom") {
      const report = await this.ensureKernel(doc)
      data = await this.bomOf(doc, report)
    } else {
      const report = await this.ensureKernel(doc)
      data = await this.opts.kernel.exportBody(format)
      // Several parts: one STL each, zipped.
      if (format === "stl" && (report.parts?.length ?? 0) > 1 && !/\.zip$/i.test(path)) path = path.replace(/\.stl$/i, "") + ".zip"
    }
    if (!data) return fail(ta("还没有实体可以导出。", "There is no solid to export yet."))
    await this.opts.files.write(path, data)
    const bytes = typeof data === "string" ? new TextEncoder().encode(data).length : data.byteLength
    const failed = format === "step" || format === "stl" || format === "3mf" ? doc.report?.features.filter((f) => f.state === "error").length : 0
    const kb = (bytes / 1024).toFixed(1)
    const opened = await this.openNote(path, format, input)
    return {
      ok: true,
      path,
      text: ta(
        `已导出 ${format.toUpperCase()} 到 ${path}（${kb} KB）${failed ? `。注意：有 ${failed} 个特征失败，导出的是最后一个成功的步骤` : ""}${opened}`,
        `Exported ${format.toUpperCase()} to ${path} (${kb} KB)${failed ? `. Note: ${plural(failed, "feature")} failed; the export is the last step that succeeded` : ""}${opened}`,
      ),
    }
  }

  /** A picture of the model, as the window draws it (a PNG); null without a window to draw it, or when the model has no solid yet. */
  private async picture(doc: Doc): Promise<Uint8Array | null> {
    const screen = this.opts.screen?.()
    if (!screen) return null
    try {
      await this.ensureKernel(doc)
      const display = await this.opts.kernel.display()
      if (!display.mesh) return null
      const [image] = await screen.look({ display, views: [], pins: [], figure: { dir: VIEW_DIR.iso, projection: "perspective", style: "shaded", explode: 0, hide: [], background: "white", looks: true } })
      return image?.startsWith(PNG_DATA) ? Uint8Array.from(atob(image.slice(PNG_DATA.length)), (c) => c.charCodeAt(0)) : null
    } catch {
      return null
    }
  }

  /**
   * A .turnery package (package.ts) of the part or assembly and everything it reads, with a picture
   * when the window can draw one, and where the project came from when it says.
   */
  private async exportPackage(doc: Doc, input: ExportInput, path: string): Promise<CommandResult> {
    // No picture is not an error: the package is the model, the picture only shows it.
    const preview = await this.picture(doc)
    // The project the part is in: the open one, or (a part open from elsewhere) the one its folder makes.
    const root = this.project && inside(this.project.root, doc.path) ? this.project.root : ((await rootFor(this.opts.files, doc.path, null, this.opts.home)) ?? dirName(doc.path))
    const from = await readOrigin(this.opts.files, root)
    let made: Awaited<ReturnType<typeof buildPackage>>
    try {
      made = await buildPackage(this.opts.files, doc.path, { title: input.title ?? doc.name, madeWith: this.opts.version, preview, from, root })
    } catch (e) {
      return fail((e as Error).message)
    }
    await this.opts.files.write(path, made.bytes)
    const kb = (made.bytes.byteLength / 1024).toFixed(1)
    const n = made.manifest.files.length
    return {
      ok: true,
      path,
      text: ta(
        `已打成分享包 ${path}（${n} 个文件，${kb} KB${preview ? "，带预览图" : ""}）。用 Turnery 打开它会得到一个有这些文件的新项目；窗口里的备注没有放进去。`,
        `Packed ${path} (${plural(n, "file")}, ${kb} KB${preview ? ", with a preview picture" : ""}). Opening it in Turnery makes a new project with these files; notes left in the window are not included.`,
      ),
    }
  }

  /**
   * A picture of the model to keep: a PNG drawn by the window (as `look` is), or an SVG line drawing
   * made here (kernel/hlr.ts on the mesh: no window needed, a second or two for a big assembly).
   */
  private async exportFigure(doc: Doc, input: ExportInput, path: string, format: FigureFormat): Promise<CommandResult> {
    await this.ensureKernel(doc)
    const display = await this.opts.kernel.display()
    if (!display.mesh) return fail(ta("还没有实体可以出图。", "There is no solid to draw yet."))
    const names = (display.parts ?? []).map((p) => p.name)
    const hide = input.hide ?? []
    const unknown = hide.filter((n) => !names.includes(n))
    if (unknown.length)
      return fail(
        ta(
          `hide 里的「${unknown.join("、")}」不是零件的名字${names.length ? `：现在有 ${names.join("、")}` : "：现在只有一个没名字的实体"}`,
          `“${unknown.join(", ")}” in hide: not the name of a part${names.length ? `: there are ${names.join(", ")}` : ": there is only one solid, with no name"}`,
        ),
      )
    let dir: V3 = VIEW_DIR[input.view ?? "iso"] ?? VIEW_DIR.iso
    if (input.dir) {
      const l = Math.hypot(...input.dir)
      if (!l) return fail(ta("dir 不能是 [0, 0, 0]", "dir can’t be [0, 0, 0]"))
      dir = input.dir.map((x) => x / l) as V3
    }
    const explode = Math.min(1, Math.max(0, input.explode ?? 0))
    const label = input.dir ? ta(`从 (${input.dir.join(", ")}) 方向看`, `from direction (${input.dir.join(", ")})`) : (viewLabel(input.view ?? "iso") ?? input.view ?? ta("等轴测", "Isometric"))
    const exploded = explode ? ta(`，爆炸 ${Math.round(explode * 100)}%`, `, exploded ${Math.round(explode * 100)}%`) : ""
    if (format === "png") {
      const screen = this.opts.screen?.()
      if (!screen) return fail(ta("png 要在 Turnery 窗口里画：先打开 Turnery App（命令行 turnery open <零件>）。svg 线稿不需要窗口。", "png is drawn in the Turnery window: open the Turnery app first (from the command line: turnery open <part>). An svg line drawing doesn’t need the window."))
      const style = input.style ?? "shaded"
      const [image] = await screen.look({ display, views: [], pins: [], figure: { dir, projection: input.projection ?? "perspective", style, explode, hide, background: input.background ?? "white", looks: true } })
      if (!image?.startsWith("data:image/png;base64,")) return fail(ta("窗口没画出图片。", "The window didn’t draw a picture."))
      const bytes = Uint8Array.from(atob(image.slice("data:image/png;base64,".length)), (c) => c.charCodeAt(0))
      await this.opts.files.write(path, bytes)
      const kb = (bytes.byteLength / 1024).toFixed(1)
      const opened = await this.openNote(path, format, input)
      return {
        ok: true,
        path,
        text: ta(
          `已导出图片到 ${path}（${label}，${{ shaded: "着色", lines: "线描", xray: "半透明" }[style]}${exploded}，${kb} KB）${opened}`,
          `Exported the picture to ${path} (${label}, ${{ shaded: "shaded", lines: "line drawing", xray: "see-through" }[style]}${exploded}, ${kb} KB)${opened}`,
        ),
      }
    }
    const hidden = new Set(names.flatMap((n, i) => (hide.includes(n) ? [i] : [])))
    const view: PartsView = { explode, hidden }
    const box = drawnBox(display, view)
    if (!box) return fail(ta("hide 把零件都去掉了，没有可画的。", "hide leaves out every part: nothing to draw."))
    const W = 1600
    const H = 1200
    const camera = fitCamera(box, new THREE.Vector3(...dir), input.projection ?? "orthographic", W, H)
    const labels: FigureLabels = input.labels ?? "none"
    if (typeof labels === "object") {
      const wrong = Object.keys(labels).filter((n) => !names.includes(n) && !names.some((x) => x.split("/").pop() === n))
      if (wrong.length) return fail(ta(`labels 里的「${wrong.join("、")}」不是零件的名字：现在有 ${names.join("、")}`, `“${wrong.join(", ")}” in labels: not the name of a part. There are ${names.join(", ")}`))
    }
    const figure = lineFigure(display, { camera, width: W, height: H, view, section: null, hidden: input.hidden_lines, labels })
    if (!figure) return fail(ta("这个视角下没有可画的线。", "There are no lines to draw from this view."))
    await this.opts.files.write(path, figure.svg)
    const numbered =
      labels === "none"
        ? ""
        : ta(
            `，${labels === "numbers" ? "按 10、20、30… 标号" : labels === "names" ? "标了零件名" : "按 labels 标号"}（${figure.labels} 个）`,
            `, ${labels === "numbers" ? "numbered 10, 20, 30…" : labels === "names" ? "labeled with part names" : "labeled as labels says"} (${figure.labels})`,
          )
    const crowded =
      figure.labels > 40
        ? ta(
            `\n⚠ 标了 ${figure.labels} 个零件，两边的标号排得很长，引线会斜着拉很远：用 labels 写 { "零件名": "标号" } 只标要说明的几个零件更清楚。`,
            `\n⚠ ${figure.labels} parts are labeled: the labels make long columns on both sides, and the leader lines run far at a slant. It is clearer to label only the parts that need explaining: write labels as { "part name": "label" }.`,
          )
        : ""
    const projection = input.projection === "perspective" ? ta("透视", "perspective") : ta("正交", "orthographic")
    const dashed = input.hidden_lines ? ta("，挡住的线画成虚线", ", hidden lines dashed") : ""
    const opened = await this.openNote(path, format, input)
    return {
      ok: true,
      path,
      text: ta(
        `已导出线稿到 ${path}（${label}，${projection}${exploded}${numbered}${dashed}，${figure.lines} 段线）${opened}${crowded}`,
        `Exported the line drawing to ${path} (${label}, ${projection}${exploded}${numbered}${dashed}, ${figure.lines} line segments)${opened}${crowded}`,
      ),
    }
  }

  // ------------------------------------------------------------------ picks

  private async requestPick(input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    const screen = this.opts.screen?.()
    if (!screen || screen.offscreen) return fail(ta("要请用户在 Turnery 窗口里点选：先打开 Turnery App。", "To ask the user to pick in the Turnery window, open the Turnery app first."))
    const doc = await this.exclusive(() => this.resolveDoc(ctx))
    if (!doc) return fail(ta("还没有打开零件：先用 open_part。", "No part is open yet: call open_part first."))
    const prompt = String(input.prompt)
    if (this.late && this.late.path === doc.path && this.late.prompt === prompt) {
      const { answer } = this.late
      this.late = null
      return pickResult(answer)
    }
    if (this.active !== doc.path) {
      this.active = doc.path
      this.emitDoc(doc)
    }
    let p = this.pending
    if (!p || p.request.path !== doc.path || p.request.prompt !== prompt) {
      if (p) this.settlePick(null)
      p = this.pending = { request: { id: `pick-${Date.now().toString(36)}`, path: doc.path, prompt, kind: (input.kind as PickRequest["kind"]) ?? "any" }, waiters: [] }
      this.emit({ type: "pick", request: p.request })
    }
    const req = p
    const answer = await new Promise<PickAnswer | null | "timeout">((resolve) => {
      const waiter = (a: PickAnswer | null) => {
        clearTimeout(timer)
        resolve(a)
      }
      const timer = setTimeout(() => {
        req.waiters = req.waiters.filter((w) => w !== waiter)
        resolve("timeout")
      }, ((input.timeout_sec as number | undefined) ?? 120) * 1000)
      req.waiters.push(waiter)
    })
    if (answer === "timeout")
      return {
        ok: false,
        text: ta(
          "用户还没点。请求还显示在窗口里：可以用同一句 prompt 再调用 request_pick 接着等，或者先做别的。",
          "The user hasn’t picked yet. The request is still shown in the window: call request_pick again with the same prompt to keep waiting, or do something else first.",
        ),
      }
    if (!answer) return { ok: false, text: ta("用户取消了点选。", "The user canceled the pick.") }
    return pickResult(answer)
  }

  /** The person clicked (or cancelled) in the window. */
  answerPick(id: string, answer: PickAnswer | null) {
    const p = this.pending
    if (!p || p.request.id !== id) return
    if (answer && !p.waiters.length) this.late = { path: p.request.path, prompt: p.request.prompt, answer }
    this.settlePick(answer)
  }

  private settlePick(answer: PickAnswer | null) {
    const p = this.pending
    if (!p) return
    this.pending = null
    for (const w of p.waiters) w(answer)
    this.emit({ type: "pick", request: null })
  }

  // ----------------------------------------------------------------- agent

  /** What changed under the agent since its last call: told first, so it doesn't undo the person's edits. */
  private noticeFor(doc: Doc, reader: Reader, skipNewNotes = false) {
    const seen = doc.seen[reader]
    const theirs = doc.changes.filter((c) => c.actor !== reader && (c.seq ?? 0) > seen.seq).reverse()
    const tree = theirs.filter((c) => !c.note)
    // New notes get their own line below; what happened to existing ones (handled, removed) goes here.
    const notes = theirs.filter((c) => c.note === "changed")
    const fresh = skipNewNotes ? [] : doc.notes.notes.filter((n) => n.status === "open" && n.n > seen.note)
    const lines: string[] = []
    if (tree.length) {
      lines.push(ta(`⚠ 自你上次调用以来，模型被改过（以现在的状态为准，不要改回去）：`, `⚠ Since your last call, the model was changed (go by its current state; don’t change it back):`))
      for (const c of tree.slice(-8)) lines.push(`- ${BY(c.actor)}${ta("：", ": ")}${c.summary}`)
      lines.push(ta(`现在是第 ${doc.rev} 版。`, `It is now at version ${doc.rev}.`))
    }
    if (notes.length) {
      const what = notes.slice(-6).map((c) => ta(`${c.actor === "user" ? "用户" : WHO(c.actor)}${c.summary}`, `${WHO(c.actor)} ${c.summary}`))
      lines.push(ta(`备注有变化：${what.join("；")}。`, `Notes changed: ${what.join("; ")}.`))
    }
    if (fresh.length)
      lines.push(
        ta(
          `◆ 用户在窗口里留了 ${fresh.length} 条新备注：${fresh.map((n) => `${n.id}「${clip(n.text)}」`).join("、")}。用 get_notes 读详情。`,
          `◆ The user left ${plural(fresh.length, "new note")} in the window: ${fresh.map((n) => `${n.id} “${clip(n.text)}”`).join(", ")}. Read the details with get_notes.`,
        ),
      )
    return lines.join("\n")
  }

  /** The agent has seen the part as it is now. */
  private markSeen(doc: Doc, reader: Reader) {
    doc.seen[reader] = { seq: doc.seq, note: Math.max(doc.seen[reader].note, ...doc.notes.notes.map((n) => n.n)) }
  }

  // -------------------------------------------------------- version history

  private keeper: HistoryKeeper | null = null
  /** Who runs the command in progress: the files it writes are theirs. */
  private curActor: Actor | null = null
  /** When the newest saved version was made, as far as this engine has looked. */
  private savedAt: number | null = null
  private historyRoot: string | null = null
  /** The saved version on show (read-only), and where to go back to. */
  private preview: Preview | null = null
  /** Tells this engine's preview copies from another process's, which may be on show in a window at the same time. */
  // getRandomValues, not randomUUID: the web workbench opened over plain http (another machine on the LAN) has no randomUUID.
  private readonly instance = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("")

  /** Watch what is written to the project, so a quiet spell ends in a saved version. */
  private startHistory(opts: EngineOptions) {
    this.keeper = new HistoryKeeper(opts.timers ?? realTimers, () => {
      if (!this.disposed) this.exclusive(() => this.saveQuietly()).catch(() => {})
    })
    const files = opts.files
    const wrote = (p: string, any = false) => this.trackedChange(p, this.curActor ?? "file", any)
    this.opts = {
      ...opts,
      files: {
        ...files,
        write: async (p, d) => {
          await files.write(p, d)
          wrote(p)
        },
        ...(files.rename
          ? {
              rename: async (a: string, b: string) => {
                await files.rename!(a, b)
                wrote(b, true)
              },
            }
          : {}),
        ...(files.unlink
          ? {
              unlink: async (p: string) => {
                await files.unlink!(p)
                wrote(p)
              },
            }
          : {}),
      },
    }
  }

  /** A file of the project was written or changed: when it is one the history keeps, there is something to save. */
  private trackedChange(p: string, actor: string, any = false) {
    const root = this.project?.root
    if (!root || !inside(root, p) || p.includes("/.turnery/") || p.slice(root.length).startsWith("/exports/")) return
    if (any || isHistoryFile(baseName(p))) {
      this.keeper?.touch(actor)
      this.spaceSoon()
    }
  }

  private isPreviewPath(path: string) {
    return isVersionPath(path)
  }

  private historyState(): HistoryState {
    const p = this.preview && [...this.docs.keys()].some((k) => this.isPreviewPath(k)) ? this.preview : null
    return {
      saved: this.savedAt,
      unsaved: Boolean(this.keeper?.dirty),
      preview: p ? { id: p.version.id, at: p.version.at, message: p.version.message, actor: p.version.actor, milestone: p.version.milestone, entry: p.entry, diff: p.diff } : null,
    }
  }

  /** The project changed (opened, switched, closed): when its newest version was made. */
  private async followProject() {
    await this.followSpace()
    const root = this.rootKey()
    if (!this.opts.history || root === this.historyRoot) return
    this.historyRoot = root
    this.savedAt = null
    // Copies left by a session that ended while one was on show: only the ones nobody has touched for a day.
    await this.sweepVersions(root)
    if (root) this.savedAt = (await this.opts.history.list(root, { limit: 1 }).catch(() => []))[0]?.at ?? null
    this.emitSnapshot()
  }

  /**
   * Save the project as a version now. Without `message` it is the line from what changed since the last
   * one; `actor`: who made those changes (else the ones the engine saw, else `fallbackActor`). Null: nothing
   * changed. Throws HistoryBusy when another process was saving: the changes stay to be saved by the next quiet spell.
   */
  private async saveVersion(o: { message?: string; actor?: string; fallbackActor?: string; milestone?: boolean } = {}): Promise<Version | null> {
    const port = this.opts.history
    const root = this.rootKey()
    const keeper = this.keeper
    if (!port || !root || !keeper || this.isPreviewPath(root)) return null
    const taken = keeper.take()
    let version: Version | null
    try {
      version = await port.checkpoint(root, {
        message: o.message?.trim() || taken.message,
        // Nobody the engine saw wrote anything: whatever changed on disk, changed by itself.
        actor: o.actor ?? (taken.actors.join(",") || o.fallbackActor || "file"),
        milestone: o.milestone,
      })
    } catch (e) {
      // Not saved: what was taken from the keeper is still unsaved.
      if (e instanceof HistoryBusy) for (const a of taken.actors.length ? taken.actors : [o.fallbackActor ?? "file"]) keeper.touch(a)
      throw e
    }
    if (version) this.savedAt = version.at
    this.emitSnapshot()
    return version
  }

  /** Saving that must never get in the way of what the person or the agent is doing. */
  private async saveQuietly() {
    try {
      await this.saveVersion()
    } catch {
      /* the history is a convenience: a failed save is tried again next time */
    }
  }

  /** An agent's turn ended: save what it did as a version. */
  turnEnded(): Promise<void> {
    if (this.disposed || !this.keeper) return Promise.resolve()
    return this.exclusive(() => this.saveQuietly())
  }

  /** Before the window closes or the app quits: save what is not saved yet. */
  flushHistory(): Promise<void> {
    return this.turnEnded()
  }

  private noHistory() {
    return fail(ta("这个功能只在桌面版有。", "This is only in the desktop app."))
  }

  /**
   * No project is open (a one-shot call from the command line, or a session that never opened one): the
   * project the call is about is found the way open_part would find it, from the part it names, else the
   * folder it runs in, so these commands answer the same there and in a session that opened the project first.
   * A folder only counts as a project when it holds models: a history is never started in an arbitrary folder.
   */
  private async projectForHistory(ctx: CallContext, input: Record<string, unknown>) {
    const files = this.opts.files
    if (this.project || !this.opts.history || !files.list) return
    const named = ctx.part ?? (typeof input.path === "string" && input.path.trim() ? input.path : null)
    const at = named ? this.partKey(named, ctx.cwd) : ctx.cwd ? `${normalizePath(ctx.cwd)}/.` : null
    if (!at) return
    if (!named) {
      const root = await rootFor(files, at, null, this.opts.home)
      if (!root) return
      const scan = await scanProject(files, root, this.scanCache)
      if (!scan.entries.length && !scan.manifest) return
    }
    await this.joinProject(at)
  }

  /** The port, the project folder and the version asked for (a short id is enough), else the reason it can't be. */
  private async findVersion(id: string): Promise<{ port: HistoryPort; root: string; version: Version; files: string[] } | CommandResult> {
    const port = this.opts.history
    if (!port) return this.noHistory()
    const root = this.rootKey()
    if (!root) return fail(ta("还没有打开项目：版本历史是按项目存的。", "No project is open: the history is kept per project."))
    // The whole id matches exactly; a short one only when it fits one version, never "the newest that fits".
    const hit = await port.version(root, id)
    if (hit && "ambiguous" in hit) return fail(ta(`版本号 ${id} 对得上好几个版本：${hit.ambiguous.join("、")}。多写几位。`, `The version id ${id} fits several versions: ${hit.ambiguous.join(", ")}. Give more characters.`))
    const files = hit ? await port.files(root, hit.version.oid) : null
    if (!hit || !files) return fail(ta(`没有这个版本：${id}。用 history 看有哪些。`, `No such version: ${id}. Call history to see which there are.`))
    return { port, root, version: hit.version, files }
  }

  private async versionsJson(input: { path?: string; limit?: number }): Promise<CommandResult> {
    const port = this.opts.history
    const root = this.rootKey()
    const versions = port && root ? await port.list(root, { path: input.path ? relativePath(root, this.placeKey(input.path, root)) : undefined, limit: input.limit ?? 100 }) : []
    return { ok: true, text: JSON.stringify({ versions }) }
  }

  private async saveVersionCommand(input: { message: string; milestone?: boolean }, ctx: CallContext): Promise<CommandResult> {
    if (!this.opts.history) return this.noHistory()
    if (!this.rootKey()) return fail(ta("还没有打开项目。", "No project is open."))
    let v: Version | null
    try {
      v = await this.saveVersion({ message: input.message, milestone: input.milestone, fallbackActor: ctx.actor })
    } catch (e) {
      return e instanceof HistoryBusy ? fail(ta("另一个进程正在存这个项目的历史，稍后再存一次。", "Another process is saving this project’s history: try again in a moment.")) : fail(ta(`存不了：${(e as Error).message}`, `Couldn’t save: ${(e as Error).message}`))
    }
    return v
      ? { ok: true, text: ta(`已存为版本 ${v.id}。`, `Saved as version ${v.id}.`) }
      : { ok: true, text: ta("没有改动，没存新的一版。", "Nothing changed, so no new version was saved.") }
  }

  /** The model of a version, file by file, against the one now: lines to list, and the files made since. */
  private async compareWith(root: string, v: Version, files: string[]): Promise<{ lines: string[]; fresh: string[] }> {
    const port = this.opts.history!
    const lines: string[] = []
    for (const rel of files.filter((f) => isAssembly(f) || partExtOf(f)).slice(0, 80)) {
      const bytes = await port.read(root, v.oid, rel)
      const then = bytes ? parseTree(decodeText(bytes)) : null
      if (!then?.ok) continue
      const abs = `${root}/${rel}`
      const label = partName(abs)
      let now = this.docs.get(abs)?.tree ?? null
      if (!now) {
        const text = await this.opts.files.read(abs)
        if (text === null) {
          lines.push(ta(`${label}：现在没有这个文件`, `${label}: this file is gone now`))
          continue
        }
        const parsed = parseTree(text)
        if (!parsed.ok) continue
        now = parsed.tree
      }
      for (const line of versionDiff(then.tree, now)) lines.push(`${label}：${line}`)
    }
    // The shared parameter files too: a model's sizes can differ between two versions with its own file untouched.
    for (const rel of files.filter((f) => f.endsWith(PARAMS_EXT)).slice(0, 40)) {
      const bytes = await port.read(root, v.oid, rel)
      const then = bytes ? sharedParamsOf(decodeText(bytes)) : null
      if (!then) continue
      const text = await this.opts.files.read(`${root}/${rel}`)
      if (text === null) {
        lines.push(ta(`${baseName(rel)}：现在没有这个文件`, `${baseName(rel)}: this file is gone now`))
        continue
      }
      const now = sharedParamsOf(text)
      if (now) for (const line of paramsDiff(then, now, true)) lines.push(`${baseName(rel)}：${line}`)
    }
    const have = new Set(files)
    const fresh = (await this.filesUnder(root)).map((p) => relativePath(root, p)).filter((p) => !have.has(p) && !p.startsWith("exports/"))
    return { lines, fresh }
  }

  private async historyText(input: { version?: string; path?: string; limit?: number }): Promise<CommandResult> {
    const port = this.opts.history
    if (!port) return this.noHistory()
    const root = this.rootKey()
    if (!root) return fail(ta("还没有打开项目：版本历史是按项目存的。", "No project is open: the history is kept per project."))
    if (input.version) {
      const found = await this.findVersion(input.version)
      if (!("version" in found)) return found
      const { version: v, files } = found
      const { lines, fresh } = await this.compareWith(root, v, files)
      const shown = lines.slice(0, MAX_DIFF_LINES)
      return {
        ok: true,
        text: [
          versionLine(v),
          ta(`这一版改了：${v.files.join("、") || "（无）"}`, `It changed: ${v.files.join(", ") || "(nothing)"}`),
          shown.length
            ? `${ta("和现在比：", "Compared with now:")}\n${shown.map((l) => `- ${l}`).join("\n")}${lines.length > shown.length ? `\n${ta(`…还有 ${lines.length - shown.length} 处`, `… ${lines.length - shown.length} more`)}` : ""}`
            : ta("和现在比：零件和装配的参数、步骤没有不同。", "Compared with now: the parameters and steps of the parts and assemblies are the same."),
          fresh.length ? ta(`那一版之后新建的文件：${fresh.join("、")}`, `Files made after that version: ${fresh.join(", ")}`) : "",
          ta(`要恢复：restore_version version=${v.id}`, `To restore it: restore_version version=${v.id}`),
        ]
          .filter(Boolean)
          .join("\n"),
      }
    }
    const rel = input.path ? relativePath(root, this.placeKey(input.path, root)) : undefined
    const list = await port.list(root, { path: rel, limit: input.limit ?? 20 })
    if (!list.length) return { ok: true, text: rel ? ta(`没有动过 ${rel} 的版本。`, `No version changed ${rel}.`) : ta("还没有存下来的版本。", "No version has been saved yet.") }
    return { ok: true, text: `${ta("最近的版本（新的在前）：", "Latest versions (newest first):")}\n${list.map(versionLine).join("\n")}\n${ta("history version=<id> 看那一版改了什么、和现在差在哪。", "history version=<id> shows what one changed and how it differs from now.")}` }
  }

  /**
   * Put the project (or one file of it) back as a version held it. The state now is saved first, and the
   * restore after; files made since stay. Open files go through their documents (undo works), the ones that
   * aren't open are rewritten, and the document being worked on carries all of that in one undo step.
   * A file is only overwritten when what it holds now is in the history (it is the newest version's copy):
   * what the history couldn't take (too big, or another process was saving) is never lost to a restore.
   */
  private async restoreVersion(input: { version: string; path?: string }, ctx: CallContext): Promise<CommandResult> {
    const found = await this.findVersion(input.version)
    if (!("version" in found)) return found
    const { port, root, version: v, files: versionFiles } = found
    let target = versionFiles
    if (input.path) {
      const rel = relativePath(root, this.placeKey(input.path, root))
      if (rel.startsWith("..") || rel.startsWith(".turnery")) return fail(ta("只能恢复项目里的文件。", "Only files of the project can be restored."))
      if (!versionFiles.includes(rel)) return fail(ta(`那一版里没有 ${rel}。`, `${rel} isn’t in that version.`))
      target = [rel]
    }
    // Before anything is written: every target really lies in the project (a folder in it may be a link to somewhere else).
    const realRoot = this.realDir(root)
    const outside = target.filter((rel) => !inside(realRoot, this.realDir(dirName(`${root}/${rel}`))))
    if (outside.length) {
      return fail(
        ta(
          `这些文件的位置实际在项目外面（文件夹是指向别处的链接），没有恢复任何文件：${listed(outside.slice(0, 8))}`,
          `These files actually lie outside the project (a folder is a link to somewhere else), so nothing was restored: ${listed(outside.slice(0, 8))}`,
        ),
      )
    }
    // The preview is only a look: leave it so the file being restored is the real one.
    if (this.preview) await this.leavePreview()
    // What an editor saved a moment ago and the watcher hasn't brought in yet is part of "now": taken in before it is saved.
    const targetPaths = new Set(target.map((rel) => `${root}/${rel}`))
    for (const d of [...this.docs.values()]) if (targetPaths.has(d.path)) await this.fileChanged(d).catch(() => {})
    try {
      await this.saveVersion({ message: ta("恢复前", "Before the restore"), fallbackActor: ctx.actor })
    } catch (e) {
      const why = e instanceof HistoryBusy ? ta("另一个进程正在存这个项目的历史", "another process is saving this project’s history") : (e as Error).message
      return fail(ta(`恢复前存不了当前的版本，没有动任何文件：${why}`, `Couldn’t save the current state first, so nothing was touched: ${why}`))
    }
    const newest = (await port.list(root, { limit: 1 }))[0]
    const todo: WriteBack[] = []
    const failed: string[] = []
    for (const rel of target) {
      const bytes = await port.read(root, v.oid, rel)
      if (!bytes) continue
      const abs = `${root}/${rel}`
      const now = await this.bytesOf(abs)
      if (now && sameBytes(now, bytes)) continue
      if (now) {
        // The file as it is must be what the newest version holds, else it exists nowhere else and would be lost.
        if (!(await this.heldByHistory(port, root, newest, rel, now))) {
          failed.push(ta(`${rel}（现在的内容不在历史里：超过 ${HISTORY_MAX_BYTES / 1024 / 1024} MB，或者另一个进程正在存，没有覆盖）`, `${rel} (what it holds now isn’t in the history: over ${HISTORY_MAX_BYTES / 1024 / 1024} MB, or another process is saving; not overwritten)`))
          continue
        }
      }
      todo.push({ rel, bytes, exists: now !== null })
    }
    if (!todo.length) {
      return failed.length
        ? fail(ta(`没有恢复任何文件。⚠ ${failed.join("；")}`, `Nothing was restored. ⚠ ${failed.join("; ")}`))
        : { ok: true, text: ta(`现在就是版本 ${v.id} 的样子，没有改动。`, `The project already is as version ${v.id} had it; nothing changed.`) }
    }

    const { done, failed: unwritten } = await this.writeBack(root, todo, ta(`恢复到版本 ${v.id}`, `restored to version ${v.id}`), ctx)
    failed.push(...unwritten)
    let saved: Version | null = null
    try {
      saved = await this.saveVersion({ message: ta(`恢复到 ${v.id} ${clip(v.message, 100)}`.trim(), `Restored to ${v.id} ${clip(v.message, 100)}`.trim()), actor: ctx.actor })
    } catch {
      /* the restore is done; the next quiet spell saves it */
    }
    const have = new Set(versionFiles)
    const since = input.path ? [] : (await this.filesUnder(root)).map((p) => relativePath(root, p)).filter((p) => !have.has(p) && !p.startsWith("exports/"))
    return {
      ok: failed.length === 0,
      text: [
        ta(`已恢复到版本 ${v.id}（${clip(v.message, 60)}）：改回了 ${done.length} 个文件：${listed(done.slice(0, 8))}${done.length > 8 ? "…" : ""}。`, `Restored to version ${v.id} (${clip(v.message, 60)}): ${plural(done.length, "file")} put back: ${listed(done.slice(0, 8))}${done.length > 8 ? "…" : ""}.`),
        since.length ? ta(`那一版之后新建的文件没有删，还在原处：${listed(since)}。`, `Files made after that version were not deleted, they are still there: ${listed(since)}.`) : "",
        failed.length ? ta(`⚠ 没能恢复：${failed.join("；")}`, `⚠ Couldn’t restore: ${failed.join("; ")}`) : "",
        saved ? ta(`已存为新的一版 ${saved.id}。undo 可以撤回（图片、STEP 这类素材除外）。`, `Saved as the new version ${saved.id}. undo takes it back (not the pictures and STEP files).`) : "",
      ]
        .filter(Boolean)
        .join("\n"),
    }
  }

  /**
   * Put files into the project, the way a restore or a sync does: an open model goes through adopt (undo
   * takes it back, and what reads it is built again), any other file is written as bytes, and `bytes: null`
   * removes one (closed first when it is open). `ready`: asked just before a file is touched, why not to
   * touch it (null: go ahead). The files touched, and the ones not with why.
   */
  private async writeBack(root: string, todo: WriteBack[], summary: string, ctx: CallContext, ready?: (rel: string) => Promise<string | null>): Promise<{ done: string[]; failed: string[] }> {
    const origin = this.docs.get(this.active ?? "")
    const edits: FileEdit[] = []
    const later = new Set<Doc>()
    const done: string[] = []
    const failed: string[] = []
    let originText: string | null = null
    for (const t of todo) {
      const abs = `${root}/${t.rel}`
      const json = /\.json$/i.test(t.rel)
      try {
        const why = ready ? await ready(t.rel) : null
        if (why) throw new Error(why)
        if (t.bytes === null) {
          if (!this.opts.files.unlink) throw new Error(ta("这里删不了文件", "files can't be removed here"))
          if (this.docs.has(abs)) this.closePart(abs, false)
          await this.opts.files.unlink(abs)
          if (abs.endsWith(PARAMS_EXT)) await this.sharedWritten(abs, later)
        } else if (!json || !t.exists) {
          // A file that is gone, and anything that isn't a model file (pictures, STEP), is written as it comes.
          await this.opts.files.write(abs, json ? decodeText(t.bytes) : t.bytes)
          if (abs.endsWith(PARAMS_EXT)) await this.sharedWritten(abs, later)
        } else if (origin && abs === origin.path) originText = decodeText(t.bytes)
        else {
          const bytes = t.bytes
          const edit = await this.rewrite(abs, () => decodeText(bytes), ctx, summary, origin, { later })
          // Saved by someone else while this ran: theirs stands, so this file is not written.
          const open = this.docs.get(abs)
          if (open?.conflict) {
            open.conflict = false
            throw new Error(ta("写入时文件刚被别人保存过，以那边为准", "someone else saved the file while it was written: theirs stands"))
          }
          if (edit) edits.push({ ...edit, rebuild: true })
        }
        done.push(t.rel)
      } catch (e) {
        failed.push(`${t.rel}（${(e as Error).message}）`)
      }
    }
    if (origin && this.docs.get(origin.path) === origin && (originText !== null || edits.length)) {
      try {
        const parsed = originText === null ? null : parseTree(originText)
        if (parsed && !parsed.ok) throw new InputError(parsed.error)
        // What it reads changed too: built again, not only restyled.
        this.built.delete(origin.path)
        await this.adopt(origin, parsed?.ok ? parsed.tree : origin.tree, ctx.actor, { summary, files: edits.map((e) => ({ ...e, rebuild: true })) })
        if (origin.conflict) {
          origin.conflict = false
          throw new Error(ta("写入时文件刚被别人保存过，以那边为准", "someone else saved the file while it was written: theirs stands"))
        }
      } catch (e) {
        const i = done.indexOf(relativePath(root, origin.path))
        if (i >= 0) done.splice(i, 1)
        failed.push(`${relativePath(root, origin.path)}（${(e as Error).message}）`)
      }
    }
    for (const d of later) {
      if (this.docs.get(d.path) !== d) continue
      await this.ensureKernel(d).catch((e) => failed.push(`${partName(d.path)}（${(e as Error).message}）`))
      this.emitDoc(d)
    }
    // Notes that came back as files (written directly, when the notes file was gone): the ones in memory are read again.
    for (const rel of done) if (/\.notes\.json$/i.test(rel)) await this.notesWritten(`${root}/${rel}`)
    if (this.project) this.project = await scanProject(this.opts.files, this.project.root, this.scanCache)
    this.emitSnapshot()
    return { done, failed }
  }

  /** Whether the newest version holds `now` as the content of `rel`: only then is overwriting the file no loss. */
  private async heldByHistory(port: HistoryPort, root: string, newest: Version | undefined, rel: string, now: Uint8Array) {
    const kept = newest ? await port.read(root, newest.oid, rel) : null
    return Boolean(kept && sameBytes(kept, now))
  }

  /** Which of `rels` (relative to the project) a write would lose for good: they hold something the newest version doesn't. */
  private async lostIfOverwritten(port: HistoryPort, root: string, rels: string[]): Promise<string[]> {
    const newest = (await port.list(root, { limit: 1 }))[0]
    const lost: string[] = []
    for (const rel of rels) {
      const now = await this.bytesOf(`${root}/${rel}`)
      if (now && !(await this.heldByHistory(port, root, newest, rel, now))) lost.push(rel)
    }
    return lost
  }

  private async bytesOf(path: string): Promise<Uint8Array | null> {
    const files = this.opts.files
    if (files.readBytes) return files.readBytes(path)
    const text = await files.read(path)
    return text === null ? null : new TextEncoder().encode(text)
  }

  /**
   * Look at a saved version: its file (the one being worked on, else the project's main assembly) and what
   * that needs are unpacked under `.turnery/versions/<id>/` at the same relative places, and opened read-only.
   */
  private async previewVersion(input: { version: string }, ctx: CallContext): Promise<CommandResult> {
    const found = await this.findVersion(input.version)
    if (!("version" in found)) return found
    const { port, root, version: v, files } = found
    const back = this.preview?.back ?? (this.active && !this.isPreviewPath(this.active) ? this.active : null)
    const trees = files.filter((f) => isAssembly(f) || partExtOf(f))
    const wanted = back ? relativePath(root, back) : null
    const entryRel = wanted && files.includes(wanted) ? wanted : (trees.find((f) => isAssembly(f) && !f.includes("/")) ?? trees.find(isAssembly) ?? trees[0])
    if (!entryRel) return fail(ta("那一版里没有零件或装配。", "That version has no part or assembly."))
    this.leavePreviewNow()
    // The copies of whatever was looked at before: only the one on show is kept.
    await this.purgeVersions(root)
    const dir = `${this.versionsHome(root)}/${v.oid}`
    await this.opts.files.write(`${this.versionsHome(root)}/${ALIVE}`, String(this.now()))
    const inVersion = new Set(files)
    const queue = [entryRel]
    const seen = new Set<string>()
    // What the models name inside the project is read from the copies of the same version. Something the
    // version didn't have (made later) can't be: it is read as it is now, and the list of differences says so.
    const missing = new Set<string>()
    const map = (p: string) => {
      if (!inside(root, p)) return p
      const r = relativePath(root, p)
      if (inVersion.has(r)) return `${dir}/${r}`
      missing.add(r)
      return p
    }
    while (queue.length) {
      const rel = queue.shift()!
      if (seen.has(rel)) continue
      seen.add(rel)
      const bytes = await port.read(root, v.oid, rel)
      if (!bytes) continue
      const isModel = isAssembly(rel) || partExtOf(rel)
      const text = isModel ? decodeText(bytes) : null
      const moved = text === null ? null : retargetFile(text, `${root}/${rel}`, `${dir}/${rel}`, map)
      await this.opts.files.write(`${dir}/${rel}`, moved?.kind === "changed" ? moved.text : bytes)
      if (text === null) continue
      const parsed = parseTree(text)
      if (!parsed.ok) continue
      for (const dep of dependencies(parsed.tree, `${root}/${rel}`)) {
        const r = relativePath(root, dep)
        if (!r.startsWith("..") && inVersion.has(r)) queue.push(r)
      }
    }
    const entry = `${dir}/${entryRel}`
    this.preview = { version: v, entry, back, diff: [] }
    try {
      const result = await this.openPart({ path: entry }, { actor: ctx.actor })
      if (!result.ok) {
        this.leavePreviewNow()
        return result
      }
    } catch (e) {
      this.leavePreviewNow()
      throw e
    }
    const { lines, fresh } = await this.compareWith(root, v, files)
    this.preview.diff = [...lines.slice(0, MAX_DIFF_LINES), ...(lines.length > MAX_DIFF_LINES ? [ta(`…还有 ${lines.length - MAX_DIFF_LINES} 处`, `… ${lines.length - MAX_DIFF_LINES} more`)] : []), ...(fresh.length ? [ta(`那一版之后新建的文件：${fresh.join("、")}`, `Files made after that version: ${fresh.join(", ")}`)] : []), ...[...missing].map((m) => ta(`那一版没有 ${m}，预览用的是现在的`, `That version has no ${m}: the preview uses the one from now`))]
    this.emitSnapshot()
    return { ok: true, text: ta(`正在看版本 ${v.id}（只读）。`, `Looking at version ${v.id} (read-only).`) }
  }

  /** The preview's files are closed; the one worked on before is next. */
  private leavePreviewNow() {
    for (const p of [...this.docs.keys()]) if (this.isPreviewPath(p)) this.closePart(p, false)
    this.preview = null
  }

  /** Where this engine unpacks versions to look at: its own folder under the project's `.turnery/versions/`. */
  private versionsHome(root: string) {
    return `${root}/${VERSIONS_DIR}/${this.instance}`
  }

  private now() {
    return (this.opts.now ?? Date.now)()
  }

  /**
   * Remove this engine's unpacked copies of old versions. Only ever its own folder under
   * `<project>/.turnery/versions/`: the path is built here and checked again to still lie there once links are
   * resolved, so nothing else can be reached, and another process's copies (a window may be showing them) stay.
   */
  private async purgeVersions(root: string | null) {
    const purge = this.opts.files.purge
    if (!root || !purge) return
    const dir = this.versionsHome(root)
    if (this.realDir(dir) !== `${this.realDir(root)}/${VERSIONS_DIR}/${this.instance}`) return
    if (this.opts.files.list && (await this.opts.files.list(dir)) === null) return
    await purge.call(this.opts.files, dir).catch(() => {})
  }

  /** Copies another session left under the project that nobody has touched for a day (it ended without leaving the preview). */
  private async sweepVersions(root: string | null) {
    const files = this.opts.files
    if (!root || !files.purge || !files.list) return
    const base = `${root}/${VERSIONS_DIR}`
    if (this.realDir(base) !== `${this.realDir(root)}/${VERSIONS_DIR}`) return
    for (const e of (await files.list(base).catch(() => null)) ?? []) {
      if (!e.dir || e.name === this.instance) continue
      const dir = `${base}/${e.name}`
      // A session writes the time into its folder whenever it unpacks a version; one from before that is dated by the folder.
      const stamp = Number(await files.read(`${dir}/${ALIVE}`).catch(() => null))
      const at = Number.isFinite(stamp) && stamp > 0 ? stamp : await this.newestIn(dir)
      if (at !== null && this.now() - at > STALE_PREVIEW_MS) await files.purge(dir).catch(() => {})
    }
  }

  /** When a file directly in `dir` was last written (null: none there, or no way to tell). */
  private async newestIn(dir: string): Promise<number | null> {
    const files = this.opts.files
    let at: number | null = null
    for (const e of (await files.list?.(dir).catch(() => null)) ?? []) {
      if (e.dir) continue
      const t = (await files.stat?.(`${dir}/${e.name}`).catch(() => null))?.mtimeMs
      if (t !== undefined && (at === null || t > at)) at = t
    }
    return at
  }

  private async leavePreview(): Promise<CommandResult> {
    const p = this.preview
    if (!p) return { ok: true, text: ta("现在没有在看旧版本。", "No old version is on show.") }
    this.leavePreviewNow()
    await this.purgeVersions(this.rootKey())
    if (p.back && this.docs.has(p.back)) this.active = p.back
    else if (p.back) await this.openPart({ path: p.back }, { actor: "user" }).catch(() => undefined)
    const doc = this.docs.get(this.active ?? "")
    if (doc) this.emitDoc(doc)
    else this.emitSnapshot()
    return { ok: true, text: ta("已回到现在的模型。", "Back to the model as it is now.") }
  }

  // ---------------------------------------------------------------- component library

  private noLibrary() {
    return fail(ta("元件库只在桌面版有。", "The component library is only in the desktop app."))
  }

  private async libraryCommand(name: string, input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    const port = this.opts.library
    if (!port) return this.noLibrary()
    const json = (v: unknown): CommandResult => ({ ok: true, text: JSON.stringify(v) })
    const save = (place?: string) => this.librarySave(port, input as { path: string; title?: string; category?: string | null; tags?: string[] | null }, ctx, place)
    switch (name) {
      case "library_search":
        return this.librarySearch(port, input as { query?: string; category?: string })
      case "library_list":
        return json(await this.libraryList(port, input as { query?: string; category?: string }))
      case "library_preview": {
        const bytes = await port.preview(String(input.id))
        return json({ image: bytes ? `${PNG_DATA}${base64(bytes)}` : null })
      }
      case "library_insert":
        return this.libraryInsert(port, input as Parameters<Engine["libraryInsert"]>[1], ctx)
      case "library_save":
        return save()
      case "library_store":
        return save(typeof input.place === "string" ? input.place : undefined)
      case "library_folder":
        return (await port.addFolder(String(input.path))) ? { ok: true, text: ta("已添加元件库文件夹。", "Added the library folder.") } : fail(ta("这不是一个文件夹。", "That is not a folder."))
      case "library_status":
        return json(await this.libraryStatus(port, ctx))
      case "library_update":
        return this.libraryUpdate(port, input as { file: string; apply?: boolean; token?: string }, ctx)
    }
    return fail(ta(`没有这个命令：${name}`, `No such command: ${name}`))
  }

  /** The standard parts as library entries, for a search; `category` names the shelf (standard, 标准件). */
  private standardItems(query?: string, category?: string): LibraryListItem[] {
    if (category && ![STANDARD, "标准件", "standard parts"].includes(category.trim().toLowerCase())) return []
    return standardKinds()
      .filter((k) => matchesText(`${k.type} ${STANDARD_TYPE_NAMES[k.type].zh} ${STANDARD_TYPE_NAMES[k.type].en} ISO ${STANDARD}`, query))
      .map((k) => ({ id: k.id, name: k.type, title: ta(STANDARD_TYPE_NAMES[k.type].zh, STANDARD_TYPE_NAMES[k.type].en), category: STANDARD, tags: [], preview: false, kind: "standard" as const, standard: k }))
  }

  private async libraryList(port: LibraryPort, q: { query?: string; category?: string }): Promise<LibraryList> {
    const found = await port.search(q)
    const items: LibraryListItem[] = [
      ...this.standardItems(q.query, q.category),
      ...found.map((e) => ({ id: e.id, name: e.name, title: e.title, category: e.category, partNumber: e.partNumber, tags: e.tags, description: e.description, preview: e.preview, kind: e.kind, library: e.library })),
    ]
    const all = q.query || q.category ? await port.search({}) : found
    const categories = [...new Set(all.flatMap((e) => (e.category ? [e.category] : [])))].sort((a, b) => a.localeCompare(b))
    return { items, categories, places: await port.places() }
  }

  private async librarySearch(port: LibraryPort, q: { query?: string; category?: string }): Promise<CommandResult> {
    const { items } = await this.libraryList(port, q)
    if (!items.length)
      return { ok: true, text: ta("元件库里没有匹配的元件。可以去掉 category 或换个词再搜；存进去用 library_save。", "No component in the library matches. Drop category or try another word; library_save stores one.") }
    const shown = items.slice(0, 40)
    const line = (i: LibraryListItem) => [i.id, i.title, i.category ?? "-", i.partNumber ?? "-", i.tags.join("/") || "-"].join(" | ")
    return {
      ok: true,
      text: [
        ta(`找到 ${items.length} 个（id | 名称 | 分类 | 料号 | 标签）：`, `${items.length} found (id | title | category | part number | tags):`),
        ...shown.map(line),
        ...(items.length > shown.length ? [ta(`…还有 ${items.length - shown.length} 个，缩小范围再搜`, `… ${items.length - shown.length} more: narrow the search`)] : []),
        ta("用 library_insert 放进装配。", "Put one in the assembly with library_insert."),
      ].join("\n"),
    }
  }

  /** The folder a project's `lib/` is under: the project, or for an assembly outside one, its own folder. */
  private libraryRoot(asm: Doc) {
    const root = this.rootKey()
    return root && inside(root, asm.path) ? root : dirName(asm.path)
  }

  /** The assembly a library command is about (a file that can take a component), else why not. */
  private async libraryAssembly(ctx: CallContext): Promise<Doc | CommandResult> {
    const asm = await this.resolveDoc(ctx)
    if (!asm || !isAssembly(asm.path)) return fail(ta("先打开一个装配", "Open an assembly first"))
    if (this.isPreviewPath(asm.path)) return fail(PREVIEW_READ_ONLY())
    await this.fileChanged(asm)
    if (asm.newer) return fail(asm.newer)
    await this.libraryProject(asm)
    return asm
  }

  /**
   * Without a project open (a call from the command line), the assembly's own project is found the way
   * open_part finds it, so a copy goes to the same `lib/` the window will look in, and the history is there.
   */
  private async libraryProject(asm: Doc) {
    if (!this.project) await this.joinProject(asm.path)
  }

  /** The component `id` with all it needs, null when the library has none, else why it can't be used. */
  private async libraryItem(port: LibraryPort, id: string): Promise<LibraryItem | null | CommandResult> {
    const item = await port.read(id)
    if (!item) return null
    const title = item.entry.title
    if (item.truncated) return fail(ta(`元件「${title}」的文件太多或文件夹太深，没有放进来。`, `The component “${title}” has too many files or folders nested too deep, so it was not put in.`))
    const missing = missingFiles(item.entry.main, item.files)
    if (!missing.length) return item
    const shared = missing.some((m) => m.endsWith(PARAMS_EXT))
    return fail(
      ta(
        `元件「${title}」缺少 ${listed(missing.slice(0, 6))}，没有放进来。${shared ? "它用了共享参数文件：用「存到元件库…」重新存一次，共享参数会写进文件里。" : ""}`,
        `The component “${title}” is missing ${listed(missing.slice(0, 6))}, so it was not put in.${shared ? " It uses a shared parameter file: save it to the library again with “Save to library…”, which writes the shared parameters into the files." : ""}`,
      ),
    )
  }

  /** Why `paths` can't be written under `dest` (a name that leaves the folder, or a folder that really lies outside the project), else null. */
  private writeBlocked(root: string, dest: string, paths: string[]): string | null {
    const realRoot = this.realDir(root)
    const bad = paths.filter((p) => {
      const to = normalizePath(`${dest}/${p}`)
      return !inside(dest, to) || !inside(realRoot, this.realDir(dirName(to)))
    })
    if (!bad.length) return null
    return ta(
      `这些文件的位置实际在项目外面（文件夹是指向别处的链接），没有写入任何文件：${listed(bad.slice(0, 6))}`,
      `These files would really land outside the project (a folder is a link to somewhere else), so nothing was written: ${listed(bad.slice(0, 6))}`,
    )
  }

  /** What `dir`'s files are worth now, against the copy's own record of them (only the files it was copied with). */
  private async copyState(dir: string, origin: LibraryOrigin) {
    const all = await readFolder(this.opts.files, dir)
    const mine = origin.files ? all.filter((f) => origin.files!.includes(f.path)) : all
    return { all, mine, modified: (await contentHash(mine)) !== origin.hash }
  }

  private async libraryInsert(port: LibraryPort, input: { id: string; name?: string; standard?: unknown; at?: unknown[] }, ctx: CallContext): Promise<CommandResult> {
    const asm = await this.libraryAssembly(ctx)
    if (!("tree" in asm)) return asm
    const ownCtx = { ...ctx, part: asm.path }
    const at = input.at ? { at: input.at } : {}
    const type = standardTypeOf(input.id)
    if (type) {
      const choice = input.standard === undefined ? undefined : StandardChoice.safeParse(input.standard)
      if (choice && !choice.success) return fail(ta(`standard 不对：${issuesText(choice.error.issues)}`, `Invalid standard: ${issuesText(choice.error.issues)}`))
      let made: ReturnType<typeof standardSpec>
      try {
        made = standardSpec(type, choice?.data)
      } catch (e) {
        return fail((e as Error).message)
      }
      const { spec } = made
      const standard = { type: spec.type, size: spec.size, ...(spec.head ? { head: spec.head } : {}), ...(spec.length !== undefined ? { length: spec.length } : {}) }
      const slot = this.freeSlot(asm.tree, input.name?.trim() || componentName({ standard }))
      const res = await this.addComponent(asm, { id: slot.id, name: slot.name, standard, ...at }, ownCtx)
      return res.ok ? { ...res, text: `${ta(`已放进装配：${made.name}。`, `Added to the assembly: ${made.name}.`)}\n${res.text}` } : res
    }
    const got = await this.libraryItem(port, input.id)
    if (!got) return fail(ta(`元件库里没有 ${input.id}。用 library_search 看有哪些。`, `The library has no ${input.id}. library_search lists what there is.`))
    if (!("entry" in got)) return got
    const item = got
    const root = this.libraryRoot(asm)
    const libDir = `${root}/lib`
    const have = (await this.opts.files.list?.(libDir)) ?? []
    // The same component (same version) already in lib/ is used as it is, not copied again: when it is all
    // still there, as it was copied (a file renamed or changed in the project is another thing).
    let folder: string | null = null
    for (const e of have) {
      if (!e.dir) continue
      const o = (await readOrigin(this.opts.files, `${libDir}/${e.name}`))?.library
      if (o?.id !== item.entry.id || o.hash !== item.entry.hash) continue
      const state = await this.copyState(`${libDir}/${e.name}`, o).catch(() => null)
      if (!state || state.modified) continue
      folder = e.name
      break
    }
    const reused = folder !== null
    if (folder === null) {
      folder = freeName(copyName(item.entry.name), have.map((e) => e.name))
      const blocked = this.writeBlocked(root, `${libDir}/${folder}`, [...item.files.map((f) => f.path), ORIGIN])
      if (blocked) return fail(blocked)
      for (const f of item.files) await this.opts.files.write(`${libDir}/${folder}/${f.path}`, f.data)
      await this.opts.files.write(
        `${libDir}/${folder}/${ORIGIN}`,
        originText({ title: item.entry.title.slice(0, 120), library: { id: item.entry.id, hash: item.entry.hash, files: item.files.map((f) => f.path) } }),
      )
    }
    const file = relativePath(dirName(asm.path), `${libDir}/${folder}/${item.entry.main}`)
    const slot = this.freeSlot(asm.tree, input.name?.trim() || item.entry.title)
    const res = await this.addComponent(asm, { id: slot.id, name: slot.name, file, ...at }, ownCtx)
    await this.rescan()
    if (!res.ok) return res
    const where = `lib/${folder}`
    return {
      ...res,
      text: `${reused ? ta(`已放进装配：「${slot.name}」（用项目里已有的 ${where}）。`, `Added to the assembly: “${slot.name}” (using ${where}, already in the project).`) : ta(`已放进装配：「${slot.name}」，文件拷到了 ${where}。`, `Added to the assembly: “${slot.name}”; its files were copied to ${where}.`)}\n${res.text}`,
    }
  }

  /** A picture of the file's model for the library: from the open part, else the file opened for a moment (the window is left as it was). */
  private async pictureOf(abs: string): Promise<Uint8Array | null> {
    if (!this.opts.screen?.()) return null
    const open = this.docs.get(abs)
    if (open) return this.picture(open)
    const recent = this.recent
    let doc: Doc
    try {
      doc = await this.load(abs, {})
    } catch {
      return null
    }
    try {
      return await this.picture(doc)
    } finally {
      this.closePart(abs, false)
      this.recent = recent
      this.opts.onRecent?.(recent)
      this.emitSnapshot()
    }
  }

  /** `category` and `tags`: left out, the file's own stay in the copy; null clears them there (the file in the project is not touched). */
  private async librarySave(port: LibraryPort, input: { path: string; title?: string; category?: string | null; tags?: string[] | null }, ctx: CallContext, place?: string): Promise<CommandResult> {
    const abs = this.partKey(input.path, ctx.cwd)
    if (!isPartFile(abs) && !isAssemblyFile(abs)) return fail(ta("只能把零件或装配存进元件库。", "Only a part or an assembly can be saved to the library."))
    const text = await this.opts.files.read(abs)
    if (text === null) return fail(ta(`读不到 ${abs}`, `Can’t read ${abs}`))
    const title = input.title?.trim() || infoOfText(text)?.title?.trim() || stripEnding(baseName(abs))
    let made: Awaited<ReturnType<typeof gatherComponent>>
    try {
      made = await gatherComponent(this.opts.files, abs, copyName(title), { title: input.title, category: input.category, tags: input.tags })
    } catch (e) {
      return fail((e as Error).message)
    }
    const preview = await this.pictureOf(abs)
    let entry: Awaited<ReturnType<LibraryPort["save"]>>
    try {
      entry = await port.save({ name: title, main: made.main, files: made.files, preview, place })
    } catch (e) {
      if ((e as Error).message === "read-only") return fail(ta("这个共享空间你只能读：元件可以取用，存不进去。", "You can only read this shared space: its components can be used, none saved."))
      throw e
    }
    const p = entry.pushed
    const why = p?.why ? (SYNC_WHY[p.why]?.() ?? p.why) : ""
    const shared = !p ? "" : p.ok ? ta(`已推送到空间「${p.space}」。`, `Pushed to the space “${p.space}”.`) : ta(`存好了，但还没推到空间「${p.space}」（${why}）：下次存元件时一起推。`, `Saved, but not pushed to the space “${p.space}” yet (${why}): it goes with the next component saved there.`)
    return {
      ok: true,
      text: ta(`已存进元件库：「${entry.title}」（id ${entry.id}，${made.files.length} 个文件${preview ? "，带预览图" : "，没有预览图"}）。`, `Saved to the library: “${entry.title}” (id ${entry.id}, ${plural(made.files.length, "file")}${preview ? ", with a preview picture" : ", no preview picture"}).`) + (shared ? ` ${shared}` : ""),
    }
  }

  /** The copy in lib/ a component file belongs to, with where it came from; null when it isn't from the library. */
  private async copyOf(asm: Doc, file: string): Promise<{ dir: string; origin: LibraryOrigin } | null> {
    const dir = libFolderOf(this.libraryRoot(asm), besides(asm.path, file))
    const origin = dir ? (await readOrigin(this.opts.files, dir))?.library : undefined
    return dir && origin ? { dir, origin } : null
  }

  /** The assembly's components that were copied from the library, and whether the library has a newer version of each. */
  private async libraryStatus(port: LibraryPort, ctx: CallContext): Promise<LibraryStatus> {
    const asm = await this.resolveDoc(ctx)
    if (!asm || !isAssembly(asm.path)) return { items: [] }
    await this.libraryProject(asm)
    const latest = new Map<string, Awaited<ReturnType<LibraryPort["get"]>>>()
    const items: LibraryStatus["items"] = []
    for (const f of asm.tree.features) {
      if (f.op !== "component" || !f.file) continue
      const copy = await this.copyOf(asm, f.file)
      if (!copy) continue
      if (!latest.has(copy.dir)) latest.set(copy.dir, await port.get(copy.origin.id))
      const now = latest.get(copy.dir)
      items.push({ name: componentName(f), file: f.file, id: copy.origin.id, dir: relativePath(this.libraryRoot(asm), copy.dir), outdated: Boolean(now && now.hash !== copy.origin.hash), missing: !now })
    }
    return { items }
  }

  /**
   * What updating a copy from the library changes. With `apply` (and the `token` the look gave), the copy is
   * overwritten and its record moves to the new version: only when what was looked at is still what is there,
   * and when everything it would overwrite is in the history.
   */
  private async libraryUpdate(port: LibraryPort, input: { file: string; apply?: boolean; token?: string }, ctx: CallContext): Promise<CommandResult> {
    const asm = await this.libraryAssembly(ctx)
    if (!("tree" in asm)) return asm
    const copy = await this.copyOf(asm, input.file)
    if (!copy) return fail(ta("这个零件不是从元件库拷来的。", "This part was not copied from the library."))
    const got = await this.libraryItem(port, copy.origin.id)
    if (!got) return fail(ta(`元件库里已经没有 ${copy.origin.id}。`, `The library no longer has ${copy.origin.id}.`))
    if (!("entry" in got)) return got
    const item = got
    const dir = relativePath(this.libraryRoot(asm), copy.dir)
    const { all, mine, modified } = await this.copyState(copy.dir, copy.origin)
    const lines = componentDiff(mine, item.files)
    // A file of the person's own, not from the library, where the library now has one of the same name.
    const local = new Map((copy.origin.files ? all.filter((f) => !copy.origin.files!.includes(f.path) && f.path !== PREVIEW_FILE && f.path !== ORIGIN) : []).map((f) => [f.path, f.data]))
    const overwritten = item.files.filter((f) => local.has(f.path) && !sameBytes(local.get(f.path)!, f.data)).map((f) => f.path)
    if (overwritten.length) lines.unshift(ta(`会覆盖项目里的 ${overwritten.join("、")}（不是库里拷来的）`, `Overwrites ${overwritten.join(", ")} in the project (not copied from the library)`))
    // The components of this assembly that use the copy must still find their files in it.
    const used = asm.tree.features.flatMap((f) => (f.op === "component" && f.file && inside(copy.dir, besides(asm.path, f.file)) ? [relativePath(copy.dir, besides(asm.path, f.file))] : []))
    const fromLibrary = (rel: string) => !copy.origin.files || copy.origin.files.includes(rel)
    const orphan = used.find((rel) => fromLibrary(rel) && !item.files.some((f) => f.path === rel))
    const blocked =
      orphan !== undefined
        ? ta(
            `库里的入口文件改了名（${orphan} → ${item.entry.main}）：先从装配里删掉它，再从元件库重新放进来。`,
            `The entry file in the library was renamed (${orphan} → ${item.entry.main}): remove it from the assembly first, then put it in again from the library.`,
          )
        : this.writeBlocked(this.libraryRoot(asm), copy.dir, [...item.files.map((f) => f.path), ORIGIN])
    const changes: LibraryChanges = { dir, title: item.entry.title, lines, modified, same: item.entry.hash === copy.origin.hash, token: `${item.entry.hash}:${await contentHash(all)}`, ...(blocked ? { blocked } : {}) }
    if (!input.apply) return { ok: true, text: JSON.stringify(changes) }
    if (!input.token) return fail(ta("先不带 apply 看一遍差异，再把返回的 token 带上去应用。", "Look at the differences first (without apply), then apply with the token it returned."))
    if (input.token !== changes.token) return { ok: false, text: JSON.stringify({ ...changes, stale: STALE_UPDATE() }) }
    if (blocked) return fail(blocked)
    // The copy may hold the person's own edits that no version has yet: kept in the history before they are overwritten.
    try {
      await this.saveVersion({ message: ta(`更新 ${dir} 前`, `Before updating ${dir}`), fallbackActor: ctx.actor })
    } catch (e) {
      const why = e instanceof HistoryBusy ? ta("另一个进程正在存这个项目的历史", "another process is saving this project’s history") : (e as Error).message
      return fail(ta(`更新前存不了当前的版本，没有动任何文件：${why}`, `Couldn’t save the current state first, so nothing was touched: ${why}`))
    }
    // Saving takes a while; a copy changed in it (an editor saving) is looked at again, never overwritten unseen.
    const after = await this.copyState(copy.dir, copy.origin)
    if (`${item.entry.hash}:${await contentHash(after.all)}` !== changes.token) {
      const again = await this.libraryUpdate(port, { file: input.file }, ctx)
      return again.ok ? { ok: false, text: JSON.stringify({ ...(JSON.parse(again.text) as LibraryChanges), stale: STALE_UPDATE() }) } : again
    }
    // Only what may be the person's own is guarded: an untouched copy holds nothing but the library's old version,
    // which the update replaces on purpose (a STEP over the history's size limit would otherwise block it for good).
    const lost = await this.unsavedBeforeUpdate(copy.dir, after.all, item, (p) => after.modified || !copy.origin.files?.includes(p))
    if (lost.length) {
      return fail(
        ta(
          `这些文件里可能有你的改动，但现在的内容不在版本历史里（超过 ${HISTORY_MAX_BYTES / 1024 / 1024} MB、不是历史保存的类型，或者历史没存下来），覆盖了就找不回来，没有更新任何文件：${listed(lost.slice(0, 8))}。不要这些改动的话，从装配里删掉这个元件，再从元件库重新放进来。`,
          `These files may hold your changes, but what they hold now isn’t in the version history (over ${HISTORY_MAX_BYTES / 1024 / 1024} MB, a type the history doesn’t keep, or the history couldn’t take it), so overwriting would lose it for good; nothing was updated: ${listed(lost.slice(0, 8))}. To drop those changes, remove the component from the assembly and put it in again from the library.`,
        ),
      )
    }
    for (const f of item.files) await this.opts.files.write(`${copy.dir}/${f.path}`, f.data)
    await this.opts.files.write(`${copy.dir}/${ORIGIN}`, originText({ title: item.entry.title.slice(0, 120), library: { id: item.entry.id, hash: item.entry.hash, files: item.files.map((f) => f.path) } }))
    await this.rescan()
    return { ok: true, text: ta(`已用库里的版本更新 ${dir}。`, `Updated ${dir} from the library.`) }
  }

  /**
   * The files an update of the copy would overwrite with something different, that the version history doesn't
   * hold (none without a history). `guarded`: which paths in the copy may hold something of the person's own.
   */
  private async unsavedBeforeUpdate(dir: string, now: { path: string; data: Uint8Array }[], item: LibraryItem, guarded: (path: string) => boolean): Promise<string[]> {
    const port = this.opts.history
    const root = this.rootKey()
    if (!port || !root || !inside(root, dir)) return []
    const current = new Map(now.map((f) => [f.path, f.data]))
    const changing = item.files.filter((f) => guarded(f.path) && current.has(f.path) && !sameBytes(current.get(f.path)!, f.data)).map((f) => relativePath(root, `${dir}/${f.path}`))
    return this.lostIfOverwritten(port, root, changing)
  }

  /** What a read-only preview refuses besides the commands on its files: ones that would write elsewhere on its behalf. */
  private previewBlocks(name: string, input: Record<string, unknown>): string | null {
    const inVersions = (p: unknown) => typeof p === "string" && this.isPreviewPath(p.replace(/\\/g, "/"))
    if (name === "add_part" && this.active && this.isPreviewPath(this.active)) return PREVIEW_READ_ONLY()
    if (name === "rename_file" && inVersions(input.path)) return PREVIEW_READ_ONLY()
    if (name === "make_folder" && inVersions(input.path)) return PREVIEW_READ_ONLY()
    if (name === "move_file" && (Array.isArray(input.paths) ? input.paths : []).some(inVersions)) return PREVIEW_READ_ONLY()
    return null
  }

  // ----------------------------------------------------------- shared spaces

  /** The open project's place in a shared space, as last looked at (null: it isn't in one). */
  private spaceView: SpaceView | null = null
  /** The project `spaceView` is about. */
  private spaceRoot: string | null = null
  private syncing = false
  /** A look at the status that started before a newer one is dropped. */
  private spaceSeq = 0
  private spaceTimer: unknown = null
  /** Files that merged by what they hold but didn't hold up when rebuilt (#176): conflicts until the person chooses. */
  private heldMerges: { root: string; conflicts: SyncConflict[] } | null = null
  /** An agent synced and asked for this machine's changes to go out: waits for the person (#177). */
  private pushAsk: { root: string; files: string[]; at: number } | null = null

  /** The project changed (opened, switched, closed): where the new one stands in its space. */
  private async followSpace() {
    const root = this.rootKey()
    if (!this.opts.spaces || root === this.spaceRoot) return
    this.spaceRoot = root
    this.spaceView = null
    this.spaceSeq++
    if (root) await this.refreshSpace()
  }

  /** Something was written to the project: look again at what changed here once the writing settles. */
  private spaceSoon() {
    if (!this.spaceView || this.disposed) return
    // Real timers even in the tests: this only freshens what the window shows, nothing waits on it.
    if (this.spaceTimer !== null) realTimers.clear(this.spaceTimer)
    this.spaceTimer = realTimers.set(() => {
      this.spaceTimer = null
      if (!this.disposed && !this.syncing) void this.refreshSpace()
    }, SPACE_SETTLE_MS)
  }

  /** Where the project stands, from what was last fetched; the window hears of it. */
  private async refreshSpace(): Promise<ProjectSync | null> {
    const port = this.opts.spaces
    const root = this.spaceRoot
    if (!port || !root) return null
    const seq = ++this.spaceSeq
    const s = await port.status(root).catch(() => null)
    if (seq !== this.spaceSeq || root !== this.spaceRoot || this.disposed) return s
    const held = this.heldMerges?.root === root ? this.heldMerges.conflicts : []
    const ask = this.pushAsk?.root === root && s && s.local.length ? this.pushAsk : null
    if (!ask) this.pushAsk = null
    this.spaceView = s ? spaceViewOf(s, Boolean(port.identity()), held, ask) : null
    this.emitSnapshot()
    return s
  }

  private async spaceCommand(name: string, input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    const port = this.opts.spaces
    if (!port) return this.noHistory()
    await this.followSpace()
    const root = this.spaceRoot
    const at = root ? await port.spaceOf(root) : null
    if (!root || !at) return fail(ta("这个项目不在共享空间里。", "This project isn’t in a shared space."))
    if (name === "space_sides") return this.spaceSides(root, String(input.path))
    // An agent brings the space's changes in; what goes out waits for the person in the window (#177 D1).
    if (name === "space_sync" && ctx.actor !== "user") return this.agentSync(root, at.space, ctx)
    if (name === "space_sync" || name === "space_resolve") return this.spaceSync(root, at.space, input as { resolve?: Record<string, Resolution>; reupload?: boolean }, ctx)
    const { fetch, auto, dismiss } = input as { fetch?: boolean; auto?: boolean; dismiss?: boolean }
    if (dismiss) this.pushAsk = null
    if (fetch && !this.syncing) {
      await port.fetch(at.space).catch((e) => {
        if (!(e instanceof SpaceOffline)) throw e
      })
    }
    const s = await this.refreshSpace()
    // Nothing changed here and nobody is at work on it: the space's changes come in by themselves. Never pushed without the person.
    if (auto && s && this.quietForSpace(s)) await this.spaceSync(root, at.space, {}, ctx, { pullOnly: true })
    return { ok: true, text: JSON.stringify({ space: this.snapshot().space ?? null }) }
  }

  /**
   * A file both sides changed, laid out for an agent to merge by hand (#176): the base and the space's version
   * beside each other under .turnery/merge/ (hidden, so never synced or kept as a version); the file itself is this machine's.
   */
  private async spaceSides(root: string, rel: string): Promise<CommandResult> {
    const clean = rel.replace(/\\/g, "/")
    if (!clean || clean.startsWith("/") || clean.split("/").some((s) => s === ".." || s === "" || s.startsWith("."))) return fail(ta("不是项目里的文件。", "Not a file of the project."))
    const { base, theirs } = await this.opts.spaces!.sides(root, clean)
    const dir = `${root.replace(/[\\/]+$/, "")}/.turnery/merge/${clean.replace(/\//g, "__")}`
    const name = baseName(clean)
    const out: Record<string, string | null> = { file: `${root.replace(/[\\/]+$/, "")}/${clean}`, base: null, theirs: null }
    if (base) await this.opts.files.write((out.base = `${dir}/base-${name}`), base)
    if (theirs) await this.opts.files.write((out.theirs = `${dir}/theirs-${name}`), theirs)
    return { ok: true, text: JSON.stringify(out) }
  }

  /** What an agent asks about the spaces: which there are, a space's projects, opening one (#177). */
  private async spaceAgent(name: string, input: Record<string, unknown>, ctx: CallContext): Promise<CommandResult> {
    const port = this.opts.spaces
    if (!port) return fail(ta("只有 Turnery 桌面版有共享空间。", "Only the Turnery desktop app has shared spaces."))
    const all = await port.list()
    if (name === "space_list") {
      if (!all.length) return { ok: true, text: ta("这台机器上还没有共享空间：用户在 Turnery 窗口的「共享空间」里添加。", "There are no shared spaces on this machine yet: the user adds them in the Turnery window’s Shared spaces.") }
      await this.followSpace()
      const here = this.spaceView
      const lines = all.map(({ space, projects }) =>
        ta(`- ${space.name}（${space.id}${space.readOnly ? "，只读" : ""}）：${projects.length} 个项目`, `- ${space.name} (${space.id}${space.readOnly ? ", read-only" : ""}): ${plural(projects.length, "project")}`),
      )
      if (!port.identity()) lines.push(ta("没有登录 GitHub：同步不了，请用户在窗口里登录。", "Not signed in to GitHub: nothing syncs until the user signs in in the window."))
      if (here)
        lines.push(
          ta(
            `当前项目 ${here.project} 在 ${here.name} 里：本机改了 ${here.local} 个文件，空间有 ${here.remote} 个新改动${here.conflicts.length ? `，${here.conflicts.length} 个冲突` : ""}。`,
            `The current project ${here.project} is in ${here.name}: ${plural(here.local, "file")} changed here, ${here.remote} new in the space${here.conflicts.length ? `, ${plural(here.conflicts.length, "conflict")}` : ""}.`,
          ),
        )
      return { ok: true, text: lines.join("\n") }
    }
    const wanted = typeof input.space === "string" ? input.space.trim() : ""
    const hit = wanted ? all.find(({ space }) => space.id === wanted || space.name === wanted) : all.length === 1 ? all[0] : undefined
    if (!hit) return fail(wanted ? ta(`没有空间「${wanted}」：用 space_list 看有哪些。`, `No space “${wanted}”: see space_list.`) : ta("有几个空间：写上 space。", "There are several spaces: name one in space."))
    const dir = hit.space.dir.replace(/[\\/]+$/, "")
    if (name === "space_projects") {
      if (!hit.projects.length) return { ok: true, text: ta(`${hit.space.name} 里还没有项目。`, `${hit.space.name} has no projects yet.`) }
      return { ok: true, text: [ta(`${hit.space.name} 的项目：`, `The projects of ${hit.space.name}:`), ...hit.projects.map((p) => `- ${p}: ${dir}/${p}`)].join("\n") }
    }
    const project = String(input.project ?? "")
    if (!hit.projects.includes(project)) return fail(ta(`${hit.space.name} 里没有项目「${project}」：用 space_projects 看有哪些。`, `${hit.space.name} has no project “${project}”: see space_projects.`))
    return this.run("open_project", { path: `${dir}/${project}` }, ctx)
  }

  /**
   * An agent's sync: fetch and bring the space's changes in, never push. When this machine has changes to
   * push, the window asks the person (they push with 同步, or dismiss it); the agent is told so.
   */
  private async agentSync(root: string, space: SpaceRef, ctx: CallContext): Promise<CommandResult> {
    const pulled = await this.spaceSync(root, space, {}, ctx, { pullOnly: true })
    const s = await this.refreshSpace()
    if (!s) return pulled
    const conflicts = this.spaceView?.conflicts.length ?? 0
    if (!pulled.ok && conflicts) {
      return fail(
        ta(
          `有 ${conflicts} 个文件两边都改了，要用户在 Turnery 窗口里选用哪边，选完才同步得了：告诉用户，不用再调用。`,
          `${plural(conflicts, "file")} changed on both sides: the user chooses in the Turnery window before anything syncs. Tell the user; no need to call again.`,
        ),
      )
    }
    if (!pulled.ok) return pulled
    const lines = [pulled.text]
    if (s.local.length && !space.readOnly && !s.newer) {
      this.pushAsk = { root, files: s.local.slice(0, 50), at: Date.now() }
      await this.refreshSpace()
      lines.push(
        ta(
          `本机有 ${s.local.length} 个文件的改动还没推送：已在 Turnery 窗口里请用户确认，用户点「同步」才会推送，你不用再调用。`,
          `${plural(s.local.length, "file")} changed here and not pushed: the Turnery window asks the user to confirm, and they go out only when the user clicks Sync. No need to call again.`,
        ),
      )
    }
    return { ok: true, text: lines.join("\n") }
  }

  /** The space has changes, this project has none of its own and nobody is changing it: safe to bring them in unasked. */
  private quietForSpace(s: ProjectSync) {
    const a = this.agent
    const agentQuiet = !a.busy && (a.at === null || Date.now() - a.at > SPACE_AGENT_QUIET_MS)
    return s.remote.length > 0 && !s.local.length && !s.conflicts.length && !s.problems.length && !s.gone && !s.fresh && !s.offline && agentQuiet && !this.syncing && !this.preview && !this.keeper?.dirty
  }

  /**
   * Sync the project with its space: fetch, merge the space's changes into the project, push one commit of
   * the project on top of the space's newest. A push the space refused (someone pushed first) goes round
   * again. `pullOnly`: bring the space's changes in, push nothing.
   */
  private async spaceSync(root: string, space: SpaceRef, input: { resolve?: Record<string, Resolution>; reupload?: boolean }, ctx: CallContext, opts: { pullOnly?: boolean } = {}): Promise<CommandResult> {
    const port = this.opts.spaces!
    if (this.syncing) return fail(ta("正在同步，等这次完成。", "A sync is already running: wait for it to finish."))
    this.syncing = true
    // A merge held back last time is worked out again (with what the person chose, if they did).
    if (this.heldMerges?.root === root) this.heldMerges = null
    if (!opts.pullOnly) this.pushAsk = null
    this.emitSnapshot()
    const got = { wrote: new Set<string>(), authors: new Set<string>(), copies: {} as Record<string, string> }
    let since: number | null | undefined
    try {
      if (input.reupload) await port.forget(root)
      for (let round = 0; round < SYNC_ROUNDS; round++) {
        await port.fetch(space)
        const step = await this.exclusive(() => this.spaceMerge(root, input.resolve ?? {}, ctx))
        if ("stop" in step) return step.stop
        for (const w of step.wrote) got.wrote.add(w)
        for (const a of step.authors) got.authors.add(a)
        Object.assign(got.copies, step.copies)
        if (since === undefined) since = step.syncedAt
        if (step.newer) return syncedText(got, false, false, step.newer)
        if (opts.pullOnly || space.readOnly) return syncedText(got, false, space.readOnly)
        // Edits not yet saved as a version (the keeper waits for a quiet spell) are what this commit sends: saved now, the message can say what they were.
        if (this.keeper?.dirty) await this.exclusive(() => this.saveQuietly())
        const message = await this.syncMessage(root, since)
        const commit = await this.exclusive(() => port.commit(root, step.tip, message))
        if (!commit) return syncedText(got, false, false)
        const pushed = await port.push(root, commit)
        if (pushed.rejected) continue
        await port.merged(root, commit)
        return syncedText(got, true, false)
      }
      return fail(
        ta(
          `空间里一直有人在推送，试了 ${SYNC_ROUNDS} 次没推上去。空间的改动已经合进来了，本机的改动还在，稍后再同步。`,
          `Others kept pushing to the space: ${SYNC_ROUNDS} tries didn’t get through. The space’s changes are in; the changes here are kept, sync again in a moment.`,
        ),
      )
    } catch (e) {
      if (e instanceof SpaceBusy) return fail(busyText(e.pid))
      if (e instanceof SpaceOffline) return fail(ta(`连不上空间（${e.message}）。本机的改动还在，联网后再同步。`, `Couldn’t reach the space (${e.message}). The changes here are kept: sync again once online.`))
      throw e
    } finally {
      this.syncing = false
      await this.refreshSpace()
    }
  }

  /**
   * One round of a sync, in the queue with the commands: work out the merge against what was fetched and
   * write it into the project. Nothing is written while the space's files fail the checks, while a file
   * waits for the person to choose, or when the space removed the project.
   */
  private async spaceMerge(
    root: string,
    resolve: Record<string, Resolution>,
    ctx: CallContext,
  ): Promise<{ stop: CommandResult } | { tip: string | null; wrote: string[]; authors: string[]; copies: Record<string, string>; syncedAt: number | null; newer: { format: number; app?: string } | null }> {
    const port = this.opts.spaces!
    if (this.preview) await this.leavePreview()
    // What an editor saved a moment ago and the watcher hasn't brought in yet is part of "here".
    for (const d of [...this.docs.values()]) if (inside(root, d.path)) await this.fileChanged(d).catch(() => {})
    const plan = await port.plan(root, resolve)
    if (plan.gone) {
      return { stop: fail(ta("空间里已经没有这个项目了（有人删了它），本机的文件没有动。要放回空间就重新上传。", "The space no longer has this project (someone removed it); nothing here was touched. Upload it again to put it back.")) }
    }
    if (plan.problems.length) {
      return { stop: fail(ta(`空间里这个项目的文件有问题，一个文件都没有写：${listed(plan.problems.slice(0, 8))}`, `The space’s files for this project fail the checks, so nothing was written: ${listed(plan.problems.slice(0, 8))}`)) }
    }
    if (plan.conflicts.length) {
      return { stop: fail(ta(`有 ${plan.conflicts.length} 个文件两边都改了，选好每个用哪边再同步。`, `${plural(plan.conflicts.length, "file")} changed on both sides: choose which to keep for each, then sync again.`)) }
    }
    // What merged by what it holds is rebuilt first: a merge that breaks a step or a requirement goes to the person (#176 D2).
    const held = await this.mergesHoldUp(root, plan.merged, new Map(plan.writes.map((w) => [w.path, w.bytes])))
    if (held.length) {
      this.heldMerges = { root, conflicts: held }
      return {
        stop: fail(
          ta(
            `两边的改动合在一起以后不成立，一个文件都没有写：${listed(held.map((c) => `${c.path}（${c.reason}）`))}。在窗口里选好用哪边再同步。`,
            `The two sides’ changes don’t hold up together, so nothing was written: ${listed(held.map((c) => `${c.path} (${c.reason})`))}. Choose in the window, then sync again.`,
          ),
        ),
      }
    }
    let wrote: string[] = []
    if (plan.writes.length) {
      // The project as it is now becomes a version first: whatever the space's files replace can be had back.
      if (this.opts.history) {
        try {
          await this.saveVersion({ fallbackActor: ctx.actor })
        } catch (e) {
          const why = e instanceof HistoryBusy ? ta("另一个进程正在存这个项目的历史", "another process is saving this project’s history") : (e as Error).message
          return { stop: fail(ta(`同步前存不了当前的版本，没有合入任何文件：${why}`, `Couldn’t save the current state first, so nothing came in: ${why}`)) }
        }
      }
      const expect = new Map(plan.writes.map((w) => [w.path, w.expect]))
      const who = plan.authors.join(", ")
      const summary = who ? ta(`同步：合入了 ${who} 的改动`, `Sync: brought in ${who}’s changes`) : ta("同步：合入了空间的改动", "Sync: brought in the space’s changes")
      this.curActor = null
      const { done, failed } = await this.writeBack(
        root,
        plan.writes.map((w) => ({ rel: w.path, bytes: w.bytes, exists: w.expect !== null })),
        summary,
        ctx,
        // Changed since the plan looked (another program wrote it): not overwritten, the next sync sees it.
        async (rel) => ((await port.current(root, rel)) === expect.get(rel) ? null : ta("同步时刚被改过", "changed while syncing")),
      )
      wrote = done
      try {
        await this.saveVersion({ message: summary, actor: plan.authors.join(",") || "file" })
      } catch {
        /* merged all the same; the next quiet spell saves it */
      }
      // Not all of it is in: the project isn't at the space's newest, so it isn't marked so (what is in stays, and the next sync takes it as the same on both sides).
      if (failed.length) return { stop: fail(ta(`有些文件没能合入：${failed.join("；")}。其余的已经合入，再同步一次。`, `Some files didn’t come in: ${failed.join("; ")}. The rest did; sync again.`)) }
    }
    if (plan.tip) await port.merged(root, plan.tip)
    return { tip: plan.tip, wrote, authors: plan.authors, copies: plan.copies, syncedAt: plan.syncedAt, newer: plan.newer }
  }

  /**
   * Rebuild the models that merged by what they hold (not those the person chose item by item), and this
   * machine's and the space's versions of each: the merge doesn't hold up when a step fails that built on
   * either side, or a requirement that passed on either side fails. Those come back as conflicts, with why.
   */
  private async mergesHoldUp(root: string, merges: AutoMerge[], texts: Map<string, Uint8Array | null>): Promise<SyncConflict[]> {
    const out: SyncConflict[] = []
    for (const m of merges) {
      const bytes = texts.get(m.path)
      if (m.picked || !bytes || !(partExtOf(m.path) || asmExtOf(m.path))) continue
      const abs = `${root.replace(/[\\/]+$/, "")}/${m.path}`
      const merged = await this.trialBuild(abs, new TextDecoder().decode(bytes))
      if (!merged.report) {
        out.push({ path: m.path, kind: "both", items: m.items, reason: merged.error ?? "" })
        continue
      }
      const sides = [await this.trialBuild(abs, m.mine), await this.trialBuild(abs, m.theirs)].map((x) => x.report).filter((r): r is BuildReport => Boolean(r))
      const why = brokenBy(merged.report, sides)
      if (why) out.push({ path: m.path, kind: "both", items: m.items, reason: why })
    }
    return out
  }

  /**
   * Build a version of a model that isn't the file on disk (a merge being tried), with what it reads around
   * it, in a kernel slot of its own: the part open in the window is built again when it is next shown.
   */
  private async trialBuild(path: string, text: string): Promise<{ report?: BuildReport; error?: string }> {
    const parsed = parseTree(text)
    if (!parsed.ok) return { error: parsed.error }
    const files = this.opts.files
    try {
      const shared = parsed.tree.uses ? await loadShared(files, path, parsed.tree.uses) : null
      const scan = new SourceScan()
      const g = await gather(files, path, parsed.tree, [], false, scan)
      await scan.hydrate()
      const slot = `${path}\0merge`
      if (this.opts.kernel.use) await this.opts.kernel.use(slot)
      else {
        this.built.clear()
        this.assetsKeys.clear()
      }
      this.slot = slot
      await this.opts.kernel.setAssets?.(g.assets)
      await this.opts.kernel.setComponents?.(g.components)
      await this.opts.kernel.setContext?.(null)
      return { report: await this.opts.kernel.rebuild(effectiveTree(parsed.tree, shared), { background: true }) }
    } catch (e) {
      return { error: (e as Error)?.message ?? String(e) }
    } finally {
      this.built.delete(`${path}\0merge`)
    }
  }

  /** What the commit says: the project, and the versions saved here since the last sync, each with who made it. */
  private async syncMessage(root: string, since: number | null): Promise<string> {
    const project = baseName(root)
    const list = this.opts.history ? await this.opts.history.list(root, { limit: 100 }).catch(() => []) : []
    // The versions a sync wrote are named after the space's people: theirs, not this machine's.
    // A version's time is whole seconds: one saved in the same second as the last sync counts as after it.
    const own = list.filter((v) => (since === null || Math.floor(v.at / 1000) >= Math.floor(since / 1000)) &&v.actor.split(",").every((a) => a in ACTOR_WORDS))
    const by = (actor: string) => actor.split(",").map((a) => ACTOR_WORDS[a]()).join(", ")
    const title = own.length ? `${project}: ${clip(own[0].message || ta("改动", "changes"), 60)}${own.length > 1 ? ta(` 等 ${own.length} 版`, ` (+${own.length - 1} more)`) : ""}` : `${project}: ${ta("更新", "update")}`
    const lines = own.slice(0, 30).map((v) => `- ${clip(v.message || ta("改动", "changes"), 120)} (${by(v.actor)})`)
    return [title, lines.join("\n")].filter(Boolean).join("\n\n")
  }

  dispose() {
    this.disposed = true
    this.keeper?.cancel()
    if (this.spaceTimer !== null) realTimers.clear(this.spaceTimer)
    for (const d of this.docs.values()) {
      d.unwatch()
      for (const stop of d.assetWatch.values()) stop()
    }
    this.settlePick(null)
  }
}

/** Why a sync of a project no window has open stopped (desktop/src/engine/space.ts syncProject), in words. */
export const SYNC_WHY: Record<string, () => string> = {
  conflicts: () => ta("空间里有人同时改了同一个文件", "someone changed the same file in the space meanwhile"),
  changed: () => ta("文件刚被改过", "a file changed meanwhile"),
  busy: () => ta("空间里一直有人在推送", "others kept pushing to the space"),
  gone: () => ta("空间里已经没有它了", "the space no longer has it"),
}

/** Writing settles this long before a look at what changed here (for the sync status). */
const SPACE_SETTLE_MS = 2_000
/** An agent that worked on the project this recently may be back: the space's changes wait for the person. */
const SPACE_AGENT_QUIET_MS = 2 * 60_000
/** A push the space refused because someone pushed first is tried again this many times in all. */
const SYNC_ROUNDS = 4
/** Who made a version, as a commit message says it. */
const ACTOR_WORDS: Record<string, () => string> = {
  user: () => ta("人", "person"),
  agent: () => "agent",
  assistant: () => ta("内置助手", "assistant"),
  file: () => ta("其他程序", "another program"),
}

/**
 * Why a merged model doesn't hold up against what each side had (null: it does): a parameter that no
 * longer works out, a step that built on a side and fails now, a requirement that passed on a side and fails now.
 */
function brokenBy(merged: BuildReport, sides: BuildReport[]): string | null {
  if (merged.paramError && sides.every((r) => !r.paramError)) return ta(`参数算不出来：${merged.paramError}`, `The parameters don’t work out: ${merged.paramError}`)
  for (const f of merged.features) {
    if (f.state !== "error") continue
    if (sides.some((r) => r.features.some((x) => x.id === f.id && x.state === "ok")) || sides.every((r) => !r.features.some((x) => x.id === f.id && x.state === "error"))) {
      return ta(`步骤「${f.name}」出错：${f.message ?? ""}`, `the step “${f.name}” fails: ${f.message ?? ""}`)
    }
  }
  for (const c of merged.checks ?? []) {
    if (c.pass || c.invalid) continue
    if (sides.some((r) => r.checks?.some((x) => x.id === c.id && x.pass))) return ta(`要求「${c.said}」不再通过（${c.actual}，要 ${c.expected}）`, `the requirement “${c.said}” no longer passes (${c.actual}, wanted ${c.expected})`)
  }
  return null
}

function spaceViewOf(s: ProjectSync, signedIn: boolean, held: SyncConflict[] = [], ask: { files: string[]; at: number } | null = null): SpaceView {
  return {
    id: s.space.id,
    name: s.space.name,
    project: s.project,
    readOnly: s.space.readOnly,
    signedIn,
    local: s.local.length,
    remote: s.remote.length,
    conflicts: [...s.conflicts, ...held.filter((h) => !s.conflicts.some((c) => c.path === h.path))].slice(0, 200),
    tooBig: s.tooBig.slice(0, 50),
    problems: s.problems.slice(0, 20),
    authors: s.authors.slice(0, 10),
    gone: s.gone,
    fresh: s.fresh,
    fetchedAt: s.fetchedAt,
    syncedAt: s.syncedAt,
    offline: s.offline,
    busy: s.busy,
    newer: s.newer,
    pushAsk: ask && { files: ask.files, at: ask.at },
    syncing: false,
  }
}

/** The space's files need a newer Turnery: nothing is pushed until this one is updated. */
function newerText(n: { format: number; app?: string }) {
  const app = n.app ?? ta("更新的版本", "a newer version")
  return ta(`空间里有文件要 Turnery ${app} 才能读，本机的改动没有推送：更新 Turnery 后再同步。`, `Files in the space need Turnery ${app}: the changes here weren’t pushed. Update Turnery, then sync again.`)
}

/** Another Turnery has the space's copy: who, and what to do about it. */
function busyText(pid: number): string {
  const who = pid ? ta(`（进程 ${pid}）`, ` (process ${pid})`) : ""
  return ta(`另一个 Turnery${who}正在用这个空间的副本，这次没有同步。先关掉那个 Turnery 再同步。`, `Another Turnery${who} is using this copy of the space, so nothing synced. Quit that one, then sync again.`)
}

/** A sync went through: what came in, from whom, and whether this machine's changes went out. */
function syncedText(got: { wrote: Set<string>; authors: Set<string>; copies: Record<string, string> }, pushed: boolean, readOnly: boolean, newer?: { format: number; app?: string }): CommandResult {
  const who = listed([...got.authors])
  // A kept-both copy is this machine's own file under a new name: not one that came in.
  const mine = new Set(Object.values(got.copies))
  const n = [...got.wrote].filter((p) => !mine.has(p)).length
  const lines = [
    n ? ta(`合入了${who ? ` ${who} 的` : ""} ${n} 个文件。`, `Brought in ${plural(n, "file")}${who ? ` from ${who}` : ""}.`) : "",
    pushed ? ta("本机的改动已推送到空间。", "The changes here are pushed to the space.") : "",
    readOnly ? ta("这个空间你只能读，本机的改动没有推送。", "You can only read this space: the changes here weren’t pushed.") : "",
    newer ? newerText(newer) : "",
    ...Object.entries(got.copies).map(([p, c]) => ta(`${p} 两份都留了：你的那份是 ${c}。`, `${p} is kept both ways: yours is ${c}.`)),
  ].filter(Boolean)
  return { ok: true, text: lines.length ? ta(`已同步。${lines.join("")}`, `Synced. ${lines.join(" ")}`) : ta("已同步，两边一样。", "Synced: both sides are the same.") }
}

/** A file to put into the project: its bytes (null: remove it), and whether it is there now. */
type WriteBack = { rel: string; bytes: Uint8Array | null; exists: boolean }
/** A saved version being looked at: which, and where to go back to; `diff` lists how it differs from now. */
type Preview = { version: Version; entry: string; back: string | null; diff: string[] }
const MAX_DIFF_LINES = 40
/** In a session's folder of preview copies: when it last unpacked a version. */
const ALIVE = ".alive"
const STALE_PREVIEW_MS = 24 * 60 * 60 * 1000
const STALE_UPDATE = () => ta("库或副本在你确认前又变了，请看新的差异再确认。", "The library or the copy changed before you confirmed: look at the new differences and confirm again.")
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.byteLength === b.byteLength && a.every((x, i) => x === b[i])
/** The parameters a shared parameter file's text holds (null: it isn't one). */
function sharedParamsOf(text: string) {
  try {
    const parsed = SharedFile.safeParse(withoutHeader(JSON.parse(text)))
    return parsed.success ? parsed.data.params : null
  } catch {
    return null
  }
}
/** The commands that work on a project's history: without a project open (a call from the command line, no window) they find it from the part or the folder they come from. */
const HISTORY_COMMANDS = new Set(["history", "restore_version", "versions", "save_version"])
const PREVIEW_READ_ONLY = () => ta("这是旧版本的预览，只读。先点「回到现在」，或者「恢复这一版」。", "This is a preview of an old version and is read-only. Go back to the present first, or restore this version.")
const ACTOR_WORD = (a: string) => (({ user: ta("用户", "the user"), agent: ta("agent", "agent"), assistant: ta("内置助手", "the built-in assistant"), file: ta("直接改的文件", "a file edited directly") }) as Record<string, string>)[a] ?? a
/** 「abc1234  2026-12-13 23:11  agent  说明 ★」: one version on a line. */
function versionLine(v: Version) {
  const d = new Date(v.at)
  const two = (n: number) => String(n).padStart(2, "0")
  const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
  return `${v.id}  ${when}  ${v.actor.split(",").map(ACTOR_WORD).join(ta("、", ", "))}  ${v.message}${v.milestone ? ta("  ★里程碑", "  ★ milestone") : ""}`
}

function pickResult(answer: PickAnswer): CommandResult {
  const lines = [ta("用户在窗口里点了：", "The user picked in the window:"), ...pickLines({ ...answer.info, point: answer.info.point as V3 })]
  if (answer.text?.trim()) lines.push(ta(`- 用户补充：${answer.text.trim()}`, `- The user added: ${answer.text.trim()}`))
  return { ok: true, text: lines.join("\n") }
}

/**
 * What the parts list is made of: the parts the build reported. A body that wasn't split is one part: the
 * file's own name, and for an assembly with a single component that component, by the name its look carries.
 */
function bomParts(doc: Doc, report: BuildReport, looks: Map<string, Look>) {
  if (report.parts) return report.parts
  if (!report.body) return []
  const name = isAssembly(doc.path) && looks.size === 1 ? [...looks.keys()][0] : doc.name
  return [{ name, volume: report.body.volume, size: report.body.size }]
}

/** The parts list: one row per part file (a component used twice counts 2), with volume and size. `infos`: each part's info by its name (Engine.partInfos). */
function bomText(doc: Doc, report: BuildReport, looks: Map<string, Look> = new Map(), infos: Map<string, PartInfo> = new Map()) {
  const asm = isAssembly(doc.path)
  // What each component (by the name its parts carry) is: a file, or a standard part by its designation.
  const what = new Map<string, { file: string; std?: string }>()
  for (const f of doc.tree.features) {
    if (f.op !== "component") continue
    let std: string | undefined
    if (f.standard) {
      try {
        const len = f.standard.length
        std = designation({ ...f.standard, length: len === undefined ? undefined : evalNum(len, report.params) }).name
      } catch {
        std = undefined
      }
    }
    what.set(componentName(f), { file: f.file ?? ta("标准件", "standard part"), std })
  }
  const parts = bomParts(doc, report, looks)
  // An unsplit body is listed under the file's name: its one look is the only entry.
  const lookOf = (name: string) => looks.get(name) ?? (looks.size === 1 ? [...looks.values()][0] : undefined)
  const colour = (l: Look | undefined) => (l && isSet(l) ? lookText(l) : l?.fileColor ? ta(`${colorName(l.fileColor)}（STEP 自带）`, `${colorName(l.fileColor)} (from the STEP file)`) : "—")
  const rows = new Map<string, { name: string; file: string; count: number; volume: number; size: number[]; look: string; info: PartInfo | undefined }>()
  for (const p of parts) {
    // 「螺钉#3/垫圈」: component 螺钉, its third copy, the part 垫圈 of it.
    const comp = p.name.split("/")[0]
    const base = comp.replace(/#\d+$/, "")
    const sub = p.name.slice(comp.length)
    const w = asm ? what.get(base) : undefined
    const file = asm ? (w?.file ?? "") : doc.path.split(/[\\/]/).pop()!
    const look = colour(lookOf(p.name))
    const info = asm ? infos.get(p.name) : doc.tree.info
    // The same part in two colours, or with two part numbers, is two rows: they are bought or printed apart.
    // Part numbers and the like may hold any character, so the key is a list, not a joined string.
    const key = JSON.stringify([!asm ? p.name : w?.std ? ["std", w.std] : [file, sub], look, info?.partNumber ?? "", info?.material ?? "", info?.supplier ?? ""])
    const name = w?.std ?? (asm ? `${base}${sub}` : p.name)
    const row = rows.get(key)
    if (row) row.count += 1
    else rows.set(key, { name, file, count: 1, volume: p.volume, size: p.size, look, info })
  }
  const r1 = (x: number) => Math.round(x * 10) / 10
  const total = [...rows.values()].reduce((n, r) => n + r.count, 0)
  // Part number, material and supplier come after the file, only when some row has one: a project without
  // them lists what it always did.
  const labelled = [...rows.values()].some((r) => r.info?.partNumber || r.info?.material || r.info?.supplier)
  const cell = (v: string | undefined) => (v ? v.replace(/\|/g, "/") : "—")
  const lines = [
    ta(`# 零件清单：${doc.name}`, `# Parts list: ${doc.name}`),
    "",
    ta(`| 序号 | 名称 | 文件 |${labelled ? " 料号 | 材料 | 供应商 |" : ""} 数量 | 颜色 | 单件体积 (cm³) | 外形 (mm) |`, `| No. | Name | File |${labelled ? " Part no. | Material | Supplier |" : ""} Qty | Color | Volume each (cm³) | Size (mm) |`),
    `| --- | --- | --- |${labelled ? " --- | --- | --- |" : ""} --- | --- | --- | --- |`,
    ...[...rows.values()].map(
      (r, i) =>
        `| ${i + 1} | ${r.name} | ${r.file} |${labelled ? ` ${cell(r.info?.partNumber)} | ${cell(r.info?.material)} | ${cell(r.info?.supplier)} |` : ""} ${r.count} | ${r.look} | ${Math.round(r.volume / 10) / 100} | ${r.size.map(r1).join(" × ")} |`,
    ),
    "",
    ta(`共 ${total} 件。`, `${plural(total, "piece")} in all.`),
    "",
  ]
  return lines.join("\n")
}

/** 「橙：上盖；黑 · 金属：螺钉#1、螺钉#2」: which colour is which part in the pictures (empty: all plain). */
function lookLegend(d: DisplayData, hide: string[]) {
  const entries = d.parts ? d.parts.filter((p) => !p.hidden && !hide.includes(p.name)).map((p) => ({ name: p.name, look: p.look })) : [{ name: "", look: d.look }]
  if (entries.every((e) => !e.look || (!isSet(e.look) && e.look.source === "part" && !e.look.fileColor))) return ""
  const groups = new Map<string, string[]>()
  for (const e of entries) {
    const key =
      e.look && isSet(e.look)
        ? lookText(e.look)
        : e.look?.fileColor
          ? ta(`STEP 文件自带的颜色（主要是${colorWord(e.look.fileColor)}）`, `the STEP file’s own colors (mostly ${colorWord(e.look.fileColor).trim()})`)
          : e.look?.source === "standard"
            ? ta("金属灰（标准件，没设颜色）", "metal gray (standard part, no color set)")
            : e.look?.source === "step"
              ? ta("深灰（外购件，没设颜色）", "dark gray (bought-in part, no color set)")
              : ta("白模（没设颜色）", "clay (no color set)")
    groups.set(key, [...(groups.get(key) ?? []), e.name])
  }
  const names = (list: string[]) => (list.length > 4 ? ta(`${list.slice(0, 4).join("、")} 等 ${list.length} 个`, `${list.slice(0, 4).join(", ")} … (${list.length} in all)`) : listed(list))
  return [...groups].map(([k, list]) => (list.some(Boolean) ? `${k}${ta("：", ": ")}${names(list)}` : k)).join(ta("；", "; "))
}

export function measureText(res: MeasureResult) {
  const KIND = { face: ta("面", "face"), edge: ta("边", "edge"), point: ta("点", "point"), feature: ta("特征", "feature"), part: ta("零件", "part") } as const
  const items = res.items.map((i, k) => `${res.items.length > 1 ? (k ? "B" : "A") + ta("：", ": ") : ""}${KIND[i.kind]} · ${i.what} · ${i.facts.join(ta("，", ", "))}`)
  const between = res.between.map((b) => `${b.name}${ta("：", ": ")}${b.value}`)
  return [...items, ...between].join("\n")
}

const round2 = (x: number) => Math.round(x * 100) / 100

/**
 * Where a component added to an assembly goes, as the x of its origin (it moves along +X only, so it keeps
 * the height and depth its own file gives it): its box starts past the +X side of `box` (the parts already
 * there), a gap apart, so it overlaps none of them and reads as just put down, not yet fitted. The gap is a
 * tenth of the assembly's longest side, at least 5 mm, so it looks the same at any scale; whole millimetres,
 * rounded up, keep the file's numbers tidy and the gap never smaller.
 * - `from(minX)`: for a part whose own box starts at x = minX.
 * - `x`: the same for one drawn from its origin toward +X (minX = 0), the guess before it is built.
 * - `empty`: for a new part with no shape yet, a second gap further on, so one drawn round its origin
 *   (up to a gap each way) clears too.
 */
function besideBox(box: [V3, V3]) {
  const gap = Math.max(5, Math.ceil(Math.max(...[0, 1, 2].map((a) => box[1][a] - box[0][a])) / 10))
  const edge = box[1][0] + gap
  // To 0.01 mm first: a box a hair past a whole number (the kernel's tolerance) doesn't round up a whole millimetre.
  const from = (minX: number) => Math.ceil(Math.round((edge - minX) * 100) / 100)
  return { from, x: from(0), empty: from(-gap) }
}

/** Bounding box of a flat vertex array. */
function meshBox(v: Float32Array): Box {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity]
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < v.length; i += 3)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], v[i + a])
      hi[a] = Math.max(hi[a], v[i + a])
    }
  return [lo, hi]
}

/** All reference bodies together (when there is no solid yet). */
function refsBox(d: DisplayData): Box | null {
  if (!d.refs?.length) return null
  const boxes = d.refs.map((r) => meshBox(r.mesh.vertices))
  return [[0, 1, 2].map((a) => Math.min(...boxes.map((b) => b[0][a]))), [0, 1, 2].map((a) => Math.max(...boxes.map((b) => b[1][a])))] as Box
}

/** A file an `import` names, relative to the part's folder (or absolute). */
export function assetPath(dir: string, file: string) {
  const f = file.trim().replace(/\\/g, "/")
  return /^([A-Za-z]:)?\//.test(f) ? f : `${dir.replace(/[\\/]+$/, "")}/${f.replace(/^\.\//, "")}`
}

/** The page and views a window's drawing call asks for, as they came over IPC: only well-formed ones go on. */
function drawingRequest({ page, views }: DrawingRequest): DrawingRequest {
  const known = Array.isArray(views) ? VIEW_NAMES.filter((v) => views.includes(v)) : null
  return { ...(typeof page === "string" ? { page } : {}), ...(known ? { views: known } : {}) }
}
/** The views a drawing has (kernel/drawing.ts `VIEWS`, which brings the CAD kernel with it). */
const VIEW_NAMES: readonly ViewName[] = ["front", "top", "left", "iso"]
