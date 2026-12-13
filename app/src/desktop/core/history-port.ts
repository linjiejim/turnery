// Version history of a project: what the engine needs from whatever keeps it (the desktop app keeps
// it in a git folder of its own, desktop/src/engine/history.ts). The website's workbench has none.

/**
 * One saved version. `id`: the short object id, for showing and typing; `oid`: the whole one, which is what
 * every later call about the version uses (a short id can fit two versions). `files`: what it changed, relative to the project root.
 */
export type Version = {
  id: string
  oid: string
  /** Milliseconds since the epoch. */
  at: number
  /** Who changed the model in it: "user", "agent", "assistant" or "file", several joined by a comma. */
  actor: string
  message: string
  milestone: boolean
  files: string[]
}

export type CheckpointInput = { message: string; actor: string; milestone?: boolean }

/** Another process is saving this project's history right now: nothing was saved, and that says nothing about what changed. */
export class HistoryBusy extends Error {
  constructor() {
    super("The history is being saved by another process")
    this.name = "HistoryBusy"
  }
}

/** A version asked for by its id: found, or the short id fits several (their ids), or none. */
export type VersionLookup = { version: Version } | { ambiguous: string[] } | null

export interface HistoryPort {
  /**
   * Save the project as it is, as a new version; null when nothing changed. Throws HistoryBusy when another
   * process holds the history's lock (a caller that must know the state is saved can't take that for "nothing changed").
   */
  checkpoint(root: string, input: CheckpointInput): Promise<Version | null>
  /** One version by its id: the whole id matches exactly, a short one only when it fits a single version. */
  version(root: string, id: string): Promise<VersionLookup>
  /** Newest first. `path`: only the versions that changed this file (relative to the root). */
  list(root: string, opts?: { path?: string; limit?: number }): Promise<Version[]>
  /** A file as one version held it (null: no such version, or the file wasn't in it). */
  read(root: string, id: string, path: string): Promise<Uint8Array | null>
  /** Every file of a version (null: no such version). */
  files(root: string, id: string): Promise<string[] | null>
}

/** A saved file is at most this big (imported models can be large). */
export const HISTORY_MAX_BYTES = 50 * 1024 * 1024

/** Imported material kept with the models. */
const ASSET_EXT = /\.(step|stp|stl|obj|svg|dxf|png|jpe?g)$/i
const MODEL_FILE = /\.((turnery|arbor)(-asm)?|params|notes)\.json$/i
const MODEL_NAMES = new Set(["turnery-project.json", ".turnery-origin.json"])

/** Whether a file (by its name) goes into the history. */
export const isHistoryFile = (name: string) => MODEL_NAMES.has(name) || MODEL_FILE.test(name) || ASSET_EXT.test(name)

/** Folders the history never looks into: its own, exports, other tools' (and any folder starting with a dot). */
export const isHistoryFolder = (name: string) => !(name.startsWith(".") || name === "node_modules" || name === "exports")

/** Where a version's files are unpacked to be looked at (inside the history's own folder, so the project's scans skip it). */
export const VERSIONS_DIR = ".turnery/versions"

/** A file of a version being looked at: unpacked under the history's own folder, read-only. */
export const isVersionPath = (path: string) => path.replace(/\\/g, "/").includes(`/${VERSIONS_DIR}/`)

/** Model text a version holds, as the engine reads trees from it. */
export const decodeText = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
