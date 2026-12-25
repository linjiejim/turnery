// `window.turnery`, set up by the Electron preload script. The website's workbench installs its own
// (the engine running in the page, studio/web-host). Anywhere else every call fails and the page says
// where to open it.
import type { TurneryBridge } from "./core/protocol"
import { t } from "@/lib/i18n"

declare global {
  interface Window {
    turnery?: TurneryBridge
  }
}

export const inApp = typeof window !== "undefined" && Boolean(window.turnery)

const missing = () => Promise.reject(new Error(t("只能在 Turnery App 里使用", "Only works in the Turnery app")))

const unavailable: TurneryBridge = {
  state: missing,
  subscribe: () => () => {},
  call: missing,
  kernel: missing,
  cancelLoad: missing,
  onLook: () => () => {},
  saveFigure: missing,
  answerPick: missing,
  openPart: missing,
  newPart: missing,
  newProject: missing,
  openProject: missing,
  openProjectAt: missing,
  projects: () => Promise.resolve([]),
  hideProject: missing,
  openExample: missing,
  templates: () => Promise.resolve([]),
  openTemplate: missing,
  models: () => Promise.resolve({ current: null, presets: [], keysEncrypted: false }),
  saveModel: missing,
  assistantSend: missing,
  assistantStop: () => Promise.resolve(),
  assistantSteer: () => Promise.resolve(false),
  agents: () => Promise.resolve({ use: "builtin", agents: [] }),
  saveAgents: missing,
  agentOptions: () => Promise.resolve([]),
  setAgentOption: () => Promise.resolve([]),
  answerPermission: () => Promise.resolve(false),
  onAgentsChanged: () => () => {},
  setLanguage: () => Promise.resolve(),
  onAssistant: () => () => {},
  chats: () => Promise.resolve([]),
  chatRead: () => Promise.resolve(null),
  chatSave: missing,
  chatRename: missing,
  chatDelete: missing,
  pickFile: missing,
  pickFolder: missing,
  reveal: missing,
  exportPart: missing,
  openInSlicer: missing,
  agentSetup: missing,
  copy: missing,
  onMenu: () => () => {},
  update: () => Promise.resolve({ phase: "idle" }),
  onUpdate: () => () => {},
  onNotice: () => () => {},
  restartToUpdate: missing,
  platform: "web",
} satisfies TurneryBridge

let installed: TurneryBridge | null = null

/** The website's workbench: its engine answers in place of the app's. `null` takes it away again. */
export function installBridge(bridge: TurneryBridge | null) {
  installed = bridge
}

type CallWatcher = (command: string, input: Record<string, unknown>) => ((ok: boolean, result?: { moves?: { from: string; to: string }[] }) => void) | void
const watchers = new Set<CallWatcher>()

/**
 * Be told of every command the window sends, before it goes; what the watcher returns is called with whether
 * it worked, when it has. For what has to be ready before the engine answers (a moved file reopens at its new
 * place before the call returns). Returns the way to stop.
 */
export function watchCalls(watcher: CallWatcher): () => void {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}

/** The app's bridge, else the one the page installed, else one that says where to open this. */
export const turnery: TurneryBridge = new Proxy(unavailable, {
  get: (_, key) => {
    const bridge = window.turnery ?? installed ?? unavailable
    if (key !== "call" || !watchers.size) return Reflect.get(bridge, key)
    return async (command: string, input: Record<string, unknown>, ...rest: unknown[]) => {
      const done = [...watchers].map((w) => w(command, input))
      let ok = false
      let answer: { moves?: { from: string; to: string }[] } | undefined
      try {
        const result = await (bridge.call as (...a: unknown[]) => Promise<{ ok?: boolean; moves?: { from: string; to: string }[] }>)(command, input, ...rest)
        ok = result?.ok !== false
        answer = result
        return result
      } finally {
        done.forEach((f) => f?.(ok, answer))
      }
    }
  },
})
