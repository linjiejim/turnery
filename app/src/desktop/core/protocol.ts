// Turnery: the desktop workbench. Types shared by the engine (Electron main
// process, or in-process in the CLI), the preload bridge, the renderer and the
// MCP / CLI front ends. No runtime code beyond constants.
import type { ChatRecord, ChatSummary } from "./chats"
import type { TemplateEntry } from "./templates"
import type { PickInfo } from "../../studio/annotations"
import type { AddProgress, SyncConflict } from "./space"
import type { Tree } from "../../studio/dsl"
import type { PartInfo } from "../../studio/info"
import type { BuildReport, BuildProgress, DisplayData } from "../../studio/kernel/build"
import type { DrawingRequest } from "../../studio/kernel/drawing"
import type { MeasureTarget } from "../../studio/kernel/measure"
import type { LookSection, LookShot } from "../../studio/look-plan"

export type V3 = [number, number, number]

/** Who changed the model: the coding agent (MCP / CLI), the person in the window, or someone editing the file. */
/** `agent` is an outside agent over MCP or the CLI; `assistant` is the one built into the window. */
export type Actor = "agent" | "assistant" | "user" | "file"

/** One line of the activity list. `note`: about a note, not the tree (no new version). */
/** `group`: made by one form in the window (its edits are one line, see engine `adopt`). */
export type Change = { rev: number; actor: Actor; at: number; summary: string; note?: "added" | "changed"; seq?: number; group?: string }

/** A note the person pinned on a face or edge, for the agent to pick up. */
export type PartNote = {
  /** The part the pin sits on (it moves with it when the parts are pulled apart). */
  part?: string
  /** Stable id the agent uses: "n3" (written before #176), "n3-k2x9" (with a part no other machine picks). */
  id: string
  /** The number on the pin: 3. Never reused within a part (a merge renumbers one two machines both gave out). */
  n: number
  /** Who wrote it: their GitHub name, when signed in to shared spaces (#176). */
  author?: string
  /** When its text was last edited. */
  editedAt?: number
  /** When it was last marked handled or opened again, and by whom (a GitHub name, else "agent" / "assistant"). */
  statusAt?: number
  statusBy?: string
  /**
   * face / edge: a clicked spot. part: the whole file (no pin). parts: parts selected as a whole.
   * feature: one step (from its panel). region: an area framed (R) or drawn on (P).
   */
  kind: "face" | "edge" | "part" | "parts" | "feature" | "region"
  text: string
  what: string
  where: string
  facts: string
  /** Feature ids: what the clicked face or edge came from, or what shows in the region. */
  origins: string[]
  point: V3
  /** Verified to pick exactly that face / edge when the note was written. */
  selector: Record<string, unknown> | null
  sketch: PickInfo["sketch"]
  smooth?: boolean
  /** parts: the parts it is about. region: the parts in it. */
  parts?: string[]
  /** feature: the step's id (`what` is its name then). */
  feature?: string
  region?: NoteRegion
  /** No place on the model to pin it (a step without faces). */
  pin?: false
  status: "open" | "resolved"
  /** What the agent said when it handled the note. */
  reply?: string
  createdAt: number
  resolvedAt?: number
}

/** An area framed or drawn on, as kept with its note (see studio/region.ts for what the view gathers). */
export type NoteRegion = {
  shape: "box" | "pen"
  camera: { position: V3; target: V3; up: V3 }
  rect?: [number, number, number, number]
  strokes?: V3[][]
  faces: number
  bbox: [V3, V3] | null
  /** The view with the marks on it: a PNG beside the notes, relative to the part's folder. */
  image?: string
}

/** What a note is about besides a clicked spot (add_note): parts, a step, or an area. */
export type NoteAbout = {
  parts?: string[]
  feature?: string
  /** The step's name, for the agent and the list. */
  name?: string
  point?: V3
  part?: string
  region?: Omit<NoteRegion, "image"> & { origins: string[]; parts: string[]; image?: string }
}

export type KernelPhase = { phase: "loading" } | { phase: "ready" } | { phase: "error"; message: string }

export type PartSummary = { path: string; name: string; features: number; openNotes: number; error?: string; kind?: "part" | "assembly" }

/** One open part as the window sees it. */
export type DocState = {
  path: string
  name: string
  /** With the shared parameters merged in (their notes say so). */
  tree: Tree
  kind: "part" | "assembly"
  /** The shared parameter file the part uses: its name and the parameters it holds. */
  shared?: { file: string; names: string[]; error?: string }
  /** Editing inside an assembly: the assembly file and its name. */
  context?: { assembly: string; name: string }
  rev: number
  report: BuildReport | null
  /** Geometry is ready to orbit while the worker finishes exact checks. */
  preview?: DisplayData
  canUndo: boolean
  canRedo: boolean
  /** Latest first. */
  changes: Change[]
  notes: PartNote[]
  /** Number the next note's pin will get. */
  nextNote: number
  /** The file on disk no longer parses; the last good tree stays. */
  error?: string
}

export type AgentActivity = { busy: boolean; tool: string | null; at: number | null; who?: "agent" | "assistant" }

/** A file of the project folder, for the sidebar: open ones carry their notes. */
export type ProjectFile = {
  path: string
  name: string
  /** Folder relative to the project ("" at the top). */
  folder: string
  kind: "part" | "assembly"
  features: number | null
  /** The file's own part info, when it has some. */
  info?: PartInfo
  open: boolean
  openNotes: number
}

/** The folder the open files belong to (see core/project.ts). */
export type ProjectSummary = { root: string; name: string; files: ProjectFile[]; /** Relative paths of model folders and newly created destinations, including their ancestors. */ folders: string[]; truncated: boolean }

/** `cancellable`: opening a part (not applying an edit), on a host that can stop it: the window offers to cancel. */
/** `rebuild`: an edit being built into a part that is already shown, not the part being opened. */
export type LoadState = { path: string; name: string; startedAt: number; progress?: BuildProgress | null; cancellable?: boolean; switchable?: boolean; rebuild?: boolean }
/** A saved version being looked at (read-only): which, and how it differs from the model now. */
export type VersionPreview = { id: string; at: number; message: string; actor: string; milestone: boolean; /** The file shown first (absolute, inside `.turnery/versions`). */ entry: string; diff: string[] }
/** The project's version history, desktop only: when the newest version was saved, whether something was written since, the version on show. */
export type HistoryState = { saved: number | null; unsaved: boolean; preview: VersionPreview | null }
/**
 * The open project's place in a shared space (#175), as last looked at. `local` / `remote`: how many files
 * changed here and in the space since the last sync (`remote` as of the last fetch).
 */
export type SpaceView = {
  /** owner/repo. */
  id: string
  name: string
  project: string
  readOnly: boolean
  /** Somebody is signed in: without it nothing is fetched or pushed. */
  signedIn: boolean
  local: number
  remote: number
  conflicts: SyncConflict[]
  /** Files here over the size limit: never synced. */
  tooBig: string[]
  /** Why the space's files can't come in (nothing is written while there is one). */
  problems: string[]
  /** GitHub names of who changed what the space has new. */
  authors: string[]
  /** The space no longer has the project. */
  gone: boolean
  /** Not synced yet. */
  fresh: boolean
  fetchedAt: number | null
  syncedAt: number | null
  /** The last fetch failed: why. */
  offline: string | null
  /** Another Turnery has the space's copy: its process id (0: unknown). */
  busy: number | null
  /** The space holds files of a newer format than this Turnery reads: changes come in, none go out until it is updated. */
  newer: { format: number; app?: string } | null
  /** An agent synced and wants this machine's changes pushed: shown for the person to confirm (#177). */
  pushAsk: { files: string[]; at: number } | null
  syncing: boolean
}
export type Snapshot = {
  parts: PartSummary[]
  active: string | null
  kernel: KernelPhase
  agent: AgentActivity
  project: ProjectSummary | null
  loading?: LoadState | null
  history?: HistoryState
  /** The component library is here (the desktop app). */
  library?: boolean
  /** Shared spaces are here (the desktop app); null: the project isn't in one. */
  space?: SpaceView | null
}

/** The agent asks the person to click a face or an edge. */
export type PickRequest = { id: string; path: string; prompt: string; kind: "face" | "edge" | "any" }

/** The agent asks the window to point something out. */
export type ShowRequest = { path: string; feature?: string; kind?: "face" | "edge"; hashes?: number[]; label?: string; clear?: boolean }

export type Pin = { n: number; point: V3 }

/** `shots` (planned by the engine, look-plan.ts) replace `views` when present. */
export type LookRequest = {
  display: DisplayData
  views: string[]
  highlight?: string
  pins: Pin[]
  shots?: LookShot[]
  section?: LookSection
  /** Parts and reference bodies (by name) left out of the pictures. */
  hide?: string[]
  size?: "normal" | "large"
  /** Without the parts' colours and finishes (a white model). */
  plain?: boolean
  /** 0–1 of each part's explode distance, as the window's explode and `export`. */
  explode?: number
  /** Not views to look at: one picture to keep (`export` to .png), drawn as asked. */
  figure?: FigureRequest
}

/** A picture of the model to keep (export to .png): from `dir`, in a style, parts pulled apart or left out. */
export type FigureRequest = {
  dir: V3
  projection: "perspective" | "orthographic"
  style: "shaded" | "lines" | "xray"
  /** 0–1 of each part's explode distance. */
  explode: number
  /** Parts (by name) left out. */
  hide: string[]
  background: "white" | "transparent"
  /** The parts' own colours. */
  looks: boolean
}

export type EngineEvent =
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "doc"; doc: DocState }
  | { type: "pick"; request: PickRequest | null }
  | { type: "show"; request: ShowRequest }

/** `cancelled`: the person stopped it (cancelled loading the part, or opened another): nothing to report. `path`: actual file written by `export`. `opened`: the file `open_part` opened, in full. `moves`: what `move_file` moved, each from and to as absolute paths (a folder moved with files in it is one). */
/** imageNames: one short name per image (look: "iso", "front", "facing", "dir", "closeup"…), for file names. */
export type CommandResult = { ok: boolean; text: string; images?: string[]; imageNames?: string[]; cancelled?: boolean; path?: string; opened?: string; moves?: { from: string; to: string }[] }

/** Context of a command: who runs it and on which part. */
export type CallContext = { actor: Actor; part?: string; session?: string; cwd?: string; currentOnly?: boolean }

/** Direct kernel calls the window makes to draw, pick and measure. */
export type KernelCall =
  | { op: "display"; index?: number }
  | { op: "pick"; kind: "face" | "edge"; hash: number; point: V3 }
  | { op: "locate"; kind: "face" | "edge"; selector: unknown; before?: number }
  | { op: "selectorFor"; kind: "face" | "edge"; hashes: number[]; before: number }
  | { op: "faceEdges"; hash: number; before: number }
  | { op: "measure"; targets: MeasureTarget[] }
  /** `parts`: the parts to size (none: the whole model). */
  | { op: "sizes"; parts: string[] }
  | { op: "dims" }
  /** `page`, `views`: one of an assembly's later pages, only some views (kernel/drawing.ts). */
  | ({ op: "drawing"; iso: boolean } & DrawingRequest)
  | { op: "export"; format: "step" | "stl" | "3mf"; index?: number }

export type AgentSetup = {
  /** The `turnery` command on this machine. */
  bin: string
  claude: string
  codex: string
  /** For agents configured with a JSON file (Cursor, Claude Desktop, …). */
  json: string
  /** Puts `turnery` on PATH, for agents that use the command line (skills) instead of MCP. */
  cli: string
}

/** What the preload script exposes to the window as `window.turnery`. */
/**
 * A project folder as the start page shows it. `name`: the folder's; `title`, `description` and `cover` (an
 * address the window can load) come from its turnery-project.json. `openedAt`: opened lately, and when (null:
 * before Turnery kept the time).
 */
export type ProjectHere = { root: string; name: string; title?: string; description?: string; cover?: string; openedAt?: number | null; temporary?: true }
/** Where a project made from the start page's conversation goes. `temporary`: nobody said (among this computer's, marked). `folder`: inside `dir`. */
export type NewProjectPlace = { kind: "temporary" } | { kind: "local" } | { kind: "space"; id: string } | { kind: "folder"; dir: string }
/** A template as the window lists it: `image` is its preview (a URL the page can load). */
export type TemplateCard = TemplateEntry & { image: string }

/** A GitHub sign-in waiting for its code to be entered in the browser. */
/** A sign-in waiting for the code to be entered on GitHub. `offline`: GitHub couldn't be reached just now (it keeps trying). */
export type DeviceCode = { code: string; url: string; expiresAt: number; offline?: boolean }
/** The shared spaces on this machine and the GitHub account they go through (#175, desktop only). */
export type SpacesState = {
  account: { login: string; name: string } | null
  /** The sign-in is kept (encrypted) across restarts; else it lasts until Turnery quits. */
  remembered: boolean
  pending: DeviceCode | null
  /** Why the last sign-in failed, or why the account was signed out. */
  error: string | null
  spaces: SpaceHere[]
  /** The repositories being added, and those whose add stopped with something to say. */
  adds: SpaceAdd[]
}
/**
 * A space on this machine. `dir`: where its copy is; `missing`: that folder is gone (moved or deleted);
 * `own`: the copy is in Turnery's own folder (removing it trashes the copy; elsewhere the folder is left as
 * it is). `checkedAt`: when GitHub was last asked for its news; `offline`: the last time it couldn't be.
 * `include`: what it carries besides Turnery's files (turnery-space.json's patterns).
 */
export type SpaceHere = { id: string; name: string; readOnly: boolean; dir: string; missing: boolean; own: boolean; include: string[]; projects: ProjectHere[]; checkedAt: number | null; offline: boolean }
/**
 * Adding a repository as a space, as its row says it: `connect` (asking GitHub), then AddProgress. `about`: roughly
 * how many bytes there are to download, as GitHub sizes the repository. `ask`: it isn't
 * laid out as a space; `folders` would each become a project, and `left` (its own models, at the top) stays behind.
 * `failed`: why, in words, with what someone looking into it needs in `detail`.
 */
export type SpaceAdd = { id: string; about?: number } & ({ phase: "connect" } | AddProgress | { phase: "ask"; folders: string[]; left: boolean } | { phase: "failed"; text: string; detail?: string })
/** A repository the account can reach that Turnery Spaces is installed on. `readOnly`: the account can't push to it. `bytes`: about how much there is to download. */
export type SpaceRepo = { id: string; private: boolean; readOnly: boolean; added: boolean; bytes: number }
/**
 * A folder found when uploading several projects (#184): its name, where it is, how many models it holds, and
 * why it can't go (null: it can). `outside`: models reading files outside it (named, "part → file").
 */
export type UploadCandidate = { name: string; dir: string; models: number; problem: "name" | "in-space" | "open" | "outside" | null; outside?: string[] }
export type SpacesBridge = {
  state(): Promise<SpacesState>
  /** Start a device-code sign-in: the code to enter on GitHub. The outcome arrives through onChanged. */
  signIn(): Promise<DeviceCode>
  signOut(): Promise<SpacesState>
  repos(): Promise<SpaceRepo[]>
  /**
   * Copy a repository here as a space. `pick`: ask where (a folder that holds its copy already is taken as it
   * is). How it goes is in `adds`; ok with no text: nothing to announce (a cancelled pick, a question waiting on
   * the row). `anyway`: the person saw that it isn't laid out as a space.
   */
  add(id: string, opts?: { pick?: boolean; anyway?: boolean }): Promise<{ ok: boolean; text: string }>
  /** Stop adding a repository and clear away what had come, or drop the question or the failure on its row. */
  cancelAdd(id: string): Promise<void>
  /**
   * Take a space off this machine: a copy in Turnery's own folder goes to the Trash, one elsewhere stays where
   * it is. Before trashing, projects with changes not synced yet are named and nothing happens, unless `force`.
   */
  remove(id: string, force?: boolean): Promise<{ ok: boolean; text: string; unsynced?: string[] }>
  /** Set what the space carries besides Turnery's files (file name patterns), for everyone in it. */
  setInclude(id: string, include: string[]): Promise<{ ok: boolean; text: string }>
  /** Move the window's project into a space and sync it. */
  upload(id: string): Promise<{ ok: boolean; text: string; root?: string }>
  /** Ask for a folder and list the projects in it (or it, when it is one) that could go into a space. Null: the pick was cancelled. */
  scan(): Promise<{ folder: string; items: UploadCandidate[] } | null>
  /** Move these project folders into a space, one push each. */
  uploadMany(id: string, dirs: string[]): Promise<{ ok: boolean; text: string }>
  /** Take a project out of a space: the space drops it, the folder here goes to the Trash. */
  removeProject(id: string, project: string): Promise<{ ok: boolean; text: string }>
  /** Rename a project of a space, here and in the space. */
  renameProject(id: string, project: string, to: string): Promise<{ ok: boolean; text: string }>
  /** Open a GitHub page: install the app on more repositories, make a new repository, or the app's authorization. */
  github(page: "install" | "new" | "authorizations"): Promise<void>
  onChanged(cb: (s: SpacesState) => void): () => void
}

export interface TurneryBridge {
  /** Shared spaces: only in the desktop app. */
  spaces?: SpacesBridge
  state(): Promise<{ snapshot: Snapshot; doc: DocState | null; pick: PickRequest | null }>
  subscribe(cb: (e: EngineEvent) => void): () => void
  call(command: string, input: Record<string, unknown>, part?: string): Promise<CommandResult>
  kernel(path: string, call: KernelCall): Promise<unknown>
  /** Stop opening the part that is loading (true: there was one to stop). */
  cancelLoad(): Promise<boolean>
  /** The engine asks the window to render views for `look`. */
  onLook(render: (req: LookRequest) => Promise<string[]>): () => void
  /** Keep a picture or line drawing of the view: asks where (next to the open file), shows it in Finder. The path, or null when cancelled. */
  saveFigure(figure: { format: "png" | "svg"; data: string }): Promise<string | null>
  answerPick(id: string, answer: { info: PickInfo; text?: string } | null): Promise<void>
  openPart(): Promise<string | null>
  newPart(): Promise<string | null>
  /** Save-style dialog for a new project folder, then open_project create. */
  newProject(): Promise<string | null>
  /** Folder dialog, then open_project. */
  openProject(): Promise<string | null>
  /** A project folder from the start page's list (in this window, or the one that has it open). */
  openProjectAt(root: string): Promise<boolean>
  /** The projects of this computer: opened lately first (a space's too), newest first, then the others in Turnery's own folder. */
  projects(): Promise<ProjectHere[]>
  /**
   * Temporary projects, made from the start page's conversation without saying where (the desktop app). `is`:
   * this one is. `keep` takes the mark off. `move` asks for a folder first (null: none was picked). What moved
   * or went to the Trash is closed first when this window has it open; `root` is where it is now.
   */
  temporary?: {
    is(root: string): Promise<boolean>
    keep(root: string): Promise<void>
    move(root: string): Promise<{ ok: boolean; text: string; root?: string } | null>
    trash(root: string): Promise<{ ok: boolean; text: string }>
  }
  /** Take a project off that list, or put it back (`hidden` false). Its folder isn't touched. */
  hideProject(root: string, hidden: boolean): Promise<void>
  /** Open the example that ships with the app (a copy under ~/.turnery/projects). */
  openExample(): Promise<boolean>
  /** The template library, with a picture of each (desktop/core/templates.ts). */
  templates(): Promise<TemplateCard[]>
  /** A template as a new project (under ~/.turnery/projects in the app), opened. */
  openTemplate(id: string): Promise<boolean>
  /** The built-in assistant's model settings (never the keys themselves). */
  models(): Promise<ModelSettings>
  /** Choose a preset and what to use from it. `key`: left out = keep the stored one; a string replaces it ("" forgets it). */
  saveModel(input: { preset: string; model?: string; baseURL?: string; vision?: boolean | null; key?: string }): Promise<ModelSettings>
  /** Sign in with a provider that offers it (ModelPreset.signIn) instead of pasting a key: the page goes there and comes back. */
  signIn?(preset: string): Promise<void>
  /** The model settings changed some other way than saveModel here (a sign-in came back). */
  onModelsChanged?(cb: () => void): () => void
  /**
   * Start a turn of the chat window (the built-in assistant, or the outside agent chosen in
   * `agents`); its stream arrives through onAssistant under the same id. `chat`: the conversation's id.
   * `place`: said on the start page, where a project the agent makes goes.
   */
  assistantSend(id: string, messages: unknown[], lang?: "zh" | "en", chat?: string, place?: NewProjectPlace): Promise<void>
  assistantStop(id: string): Promise<void>
  /**
   * More from the person while the conversation's turn runs (`images`: data URLs). True: the outside
   * agent took it into the running turn; false: send it as the next message when the turn ends.
   */
  assistantSteer?(chat: string, text: string, images: string[], lang?: "zh" | "en"): Promise<boolean>
  /**
   * Who answers in the chat window, and the outside agents found on this computer. Only the agent
   * in use is started to ask who is signed in; `status`: every agent; `recheck`: find them again.
   */
  agents(check?: "status" | "recheck"): Promise<AgentsState>
  /** `use`: who answers, "builtin" or an agent id. `agent` + `path`: where that agent's program is ("" or null: find it). */
  saveAgents(input: { use?: string; agent?: string; path?: string | null }): Promise<AgentsState>
  /** Who answers in the chat window ("builtin" or an agent's id), read from the settings without checking the agent. */
  agentUse?(): Promise<string>
  /** The chosen agent's options for this conversation (model, reasoning, permissions). */
  agentOptions(chat: string): Promise<AgentOption[]>
  onAgentOptionsChanged?(cb: () => void): () => void
  setAgentOption(chat: string, option: string, value: string): Promise<AgentOption[]>
  /** Who answers changed (in this window or another): every chat window shows the same. */
  onAgentsChanged(cb: (state: AgentsState) => void): () => void
  /** Answer an agent's permission card (`null`: cancel). */
  answerPermission(id: string, optionId: string | null): Promise<boolean>
  /** The window's language, so the app's menus and dialogs speak it too. */
  setLanguage(lang: "zh" | "en"): Promise<void>
  /** Chunks of a turn's UI message stream; `null` ends it. */
  onAssistant(listener: (id: string, chunk: unknown | null) => void): () => void
  /** Saved conversations, newest first: `here` = held in this window's project (or among loose parts). */
  chats(scope: "here" | "all"): Promise<ChatSummary[]>
  chatRead(id: string): Promise<ChatRecord | null>
  /** `base`: messages the window started from; when the saved one has more (another window went on), it is kept and this becomes a copy. Resolves to the id saved under. */
  chatSave(record: ChatRecord, base: number): Promise<string | null>
  chatRename(id: string, title: string): Promise<void>
  chatDelete(id: string): Promise<void>
  /** File dialog for something to put in an assembly: a part or assembly file, or a STEP. */
  pickFile(kind: "part" | "step"): Promise<string | null>
  /** File dialog for a folder (a component library to add). */
  pickFolder(what?: "library" | "projects"): Promise<string | null>
  reveal(path: string): Promise<void>
  /** Save dialog (defaulting to exports/), then export the current part. */
  exportPart(format: ExportFormat): Promise<void>
  /** Export the current part as 3MF into exports/ and open it in the local slicer. */
  openInSlicer(): Promise<void>
  agentSetup(): Promise<AgentSetup>
  copy(text: string): Promise<void>
  /** A menu item or the dock asked for something. */
  onMenu(cb: (action: MenuAction) => void): () => void
  /** The self-update: where it is now, and every change after. */
  update(): Promise<UpdateStatus>
  onUpdate(cb: (status: UpdateStatus) => void): () => void
  /** A message for the person (the result of 检查更新…). */
  onNotice(cb: (notice: Notice) => void): () => void
  /** Quit, put the downloaded version in place, start again. */
  restartToUpdate(): Promise<void>
  /**
   * The window in and out of full screen (the traffic lights go away there, so the top row stops making
   * room for them): told at once, then on every change. The website's workbench never is.
   */
  onFullScreen?(cb: (on: boolean) => void): () => void
  /** The page's zoom (⌘+ / ⌘−) as a factor: the traffic lights don't scale with it, so the row beside them works out its padding. */
  zoomFactor?(): number
  platform: string
  /** The app's version (desktop/package.json). Only the desktop app has one: the website's workbench leaves it out. */
  version?: string
}

/**
 * The self-update. `downloading` is shown only when the person asked (检查更新…);
 * a background download stays quiet until it is `ready`. `installing`: 重启以更新 was clicked, and
 * the window says what happens next in the moment before it closes.
 *
 * `required`: the latest release requires this copy to update (it is below the release's signed minimum,
 * desktop/README.md "Forced updates"). The window covers everything until Turnery restarts on the new
 * version, the agents' tools stop, and a download that fails is `failed` (only then): restartToUpdate()
 * with nothing downloaded tries again.
 */
export type UpdateStatus = (
  | { phase: "idle" }
  | { phase: "downloading"; version: string; percent: number | null; asked: boolean }
  | { phase: "ready"; version: string }
  | { phase: "installing"; version: string }
  | { phase: "failed"; version: string; error: string }
) & { required?: RequiredUpdate }

/** Update to `minimum` or later before using Turnery again, for `why` (both languages: the window picks its own). */
export type RequiredUpdate = { minimum: string; why?: { zh: string; en: string } }

export type Notice = { tone: "info" | "success" | "error"; text: string }

export type MenuAction = "undo" | "redo" | "agent-setup" | "whats-new" | "focus" | "toggle-left" | "toggle-right" | "back" | "forward" | "spaces" | "upload-space"

export type ExportFormat = "step" | "stl" | "3mf" | "py" | "json" | "turnery"
/** Pictures `export` makes as well: the model as seen, or a line drawing. */
export type FigureFormat = "png" | "svg"

export type { BuildReport, DisplayData, PickInfo, Tree }

/** What the model settings dialog shows for one provider preset. */
export type ModelPreset = { id: string; name: string; defaultModel: string; defaultBaseURL: string; defaultVision: boolean; keyless: boolean; model: string; baseURL: string; vision: boolean | null; hasKey: boolean; keyNote: string; signIn?: boolean }
/** `kept` (the website): keys stay in this browser, encrypted, or only as long as the page. Left out: on this computer (the app). */
export type ModelSettings = { current: string | null; presets: ModelPreset[]; keysEncrypted: boolean; kept?: "browser" | "page" }

/**
 * Whether the built-in assistant's model gets pictures: as set, else the preset's own model can and
 * any other model name can't (the rule `languageModel` in core/providers.ts goes by).
 */
export const presetSees = (p: Pick<ModelPreset, "vision" | "model" | "defaultModel" | "defaultVision">) => p.vision ?? (!p.model || p.model === p.defaultModel ? p.defaultVision : false)

/** An outside coding agent the chat window can use. */
export type AgentInfo = {
  id: string
  name: string
  /** Its program, as found (null: not installed, or not on the PATH). */
  path: string | null
  version: string | null
  minVersion: string
  /** The commands to install it and to sign in to it, for the person to run in a terminal. */
  install: string
  login: string
  /** It can't answer before the person signs in (Codex); without it, signing in only adds choices (OpenCode). */
  needsLogin: boolean
  problem: null | "missing" | "old" | "signed-out" | "failed"
  /** The account's label as the agent reports it (a plan name, never an email). */
  account: string | null
  /** Signed in, as the agent says; null: it couldn't tell (or wasn't asked: `checked` false). */
  signedIn: boolean | null
  detail: string | null
  /** Started and asked who is signed in (otherwise only found). */
  checked: boolean
}
export type AgentsState = { use: string; agents: AgentInfo[] }

/** One of an agent's options in the chat window, with its value for this conversation. */
export type AgentOption = { id: string; name: string; value: string; choices: { value: string; name: string; description?: string }[] }

export const PRODUCT = "Turnery"
/** File name endings Turnery owns. */
export const PART_EXT = ".turnery.json"
/** Parts written before the rename from Arbor: still opened, listed and saved under their old name. */
export const LEGACY_PART_EXT = ".arbor.json"
/** The part ending a path carries, new or old (null: neither). */
export const partExtOf = (path: string) => [PART_EXT, LEGACY_PART_EXT].find((e) => path.endsWith(e)) ?? null
export const NOTES_EXT = ".notes.json"
