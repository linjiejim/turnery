// The window's only door to the engine: a small typed API on `window.turnery`.
import { contextBridge, ipcRenderer, webFrame, type IpcRendererEvent } from "electron"
import type { TurneryBridge, EngineEvent, LookRequest, MenuAction, Notice, SpacesState, UpdateStatus } from "../../../app/src/desktop/core/protocol"

declare const __TURNERY_VERSION__: string

function listen<T extends unknown[]>(channel: string, cb: (...args: T) => void) {
  const fn = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as T))
  ipcRenderer.on(channel, fn)
  return () => void ipcRenderer.removeListener(channel, fn)
}

const bridge: TurneryBridge = {
  state: () => ipcRenderer.invoke("turnery:state"),
  subscribe: (cb) => listen<[EngineEvent]>("turnery:event", cb),
  call: (command, input, part) => ipcRenderer.invoke("turnery:call", command, input, part),
  kernel: (path, call) => ipcRenderer.invoke("turnery:kernel", path, call),
  cancelLoad: () => ipcRenderer.invoke("turnery:cancel-load"),
  onLook: (render) => {
    const off = listen<[number, LookRequest]>("turnery:look", async (id, req) => {
      try {
        ipcRenderer.send("turnery:look-done", id, { images: await render(req) })
      } catch (e) {
        ipcRenderer.send("turnery:look-done", id, { error: String((e as Error)?.message ?? e) })
      }
    })
    ipcRenderer.send("turnery:renderer-ready")
    return off
  },
  saveFigure: (figure) => ipcRenderer.invoke("turnery:save-figure", figure),
  answerPick: (id, answer) => ipcRenderer.invoke("turnery:answer-pick", id, answer),
  openPart: () => ipcRenderer.invoke("turnery:open-part"),
  newPart: () => ipcRenderer.invoke("turnery:new-part"),
  newProject: () => ipcRenderer.invoke("turnery:new-project"),
  openProject: () => ipcRenderer.invoke("turnery:open-project"),
  openProjectAt: (root) => ipcRenderer.invoke("turnery:open-project-at", root),
  projects: () => ipcRenderer.invoke("turnery:projects"),
  hideProject: (root, hidden) => ipcRenderer.invoke("turnery:hide-project", root, hidden),
  openExample: () => ipcRenderer.invoke("turnery:open-example"),
  templates: () => ipcRenderer.invoke("turnery:templates"),
  openTemplate: (id) => ipcRenderer.invoke("turnery:open-template", id),
  models: () => ipcRenderer.invoke("turnery:models"),
  saveModel: (input) => ipcRenderer.invoke("turnery:models-save", input),
  assistantSend: (id, messages, lang, chat, place) => ipcRenderer.invoke("turnery:assistant-send", id, messages, lang, chat, place),
  agents: (check) => ipcRenderer.invoke("turnery:agents", check),
  saveAgents: (input) => ipcRenderer.invoke("turnery:agents-save", input),
  agentUse: () => ipcRenderer.invoke("turnery:agent-use"),
  agentOptions: (chat) => ipcRenderer.invoke("turnery:agent-options", chat),
  onAgentOptionsChanged: (cb) => listen("turnery:agent-options-changed", cb),
  setAgentOption: (chat, option, value) => ipcRenderer.invoke("turnery:agent-option", chat, option, value),
  answerPermission: (id, optionId) => ipcRenderer.invoke("turnery:agent-permission", id, optionId),
  onAgentsChanged: (cb) => {
    const handle = (_e: IpcRendererEvent, state: Parameters<typeof cb>[0]) => cb(state)
    ipcRenderer.on("turnery:agents-changed", handle)
    return () => ipcRenderer.removeListener("turnery:agents-changed", handle)
  },
  assistantStop: (id) => ipcRenderer.invoke("turnery:assistant-stop", id),
  assistantSteer: (chat, text, images, lang) => ipcRenderer.invoke("turnery:assistant-steer", chat, text, images, lang),
  setLanguage: (lang) => ipcRenderer.invoke("turnery:set-language", lang),
  onAssistant: (listener) => {
    const handle = (_e: unknown, id: string, chunk: unknown) => listener(id, chunk)
    ipcRenderer.on("turnery:assistant", handle)
    return () => ipcRenderer.removeListener("turnery:assistant", handle)
  },
  chats: (scope) => ipcRenderer.invoke("turnery:chats", scope),
  chatRead: (id) => ipcRenderer.invoke("turnery:chat-read", id),
  chatSave: (record, base) => ipcRenderer.invoke("turnery:chat-save", record, base),
  chatRename: (id, title) => ipcRenderer.invoke("turnery:chat-rename", id, title),
  chatDelete: (id) => ipcRenderer.invoke("turnery:chat-delete", id),
  pickFile: (kind) => ipcRenderer.invoke("turnery:pick-file", kind),
  pickFolder: (what) => ipcRenderer.invoke("turnery:pick-folder", what),
  reveal: (path) => ipcRenderer.invoke("turnery:reveal", path),
  exportPart: (format) => ipcRenderer.invoke("turnery:export", format),
  openInSlicer: () => ipcRenderer.invoke("turnery:open-in-slicer"),
  agentSetup: () => ipcRenderer.invoke("turnery:agent-setup"),
  copy: (text) => ipcRenderer.invoke("turnery:copy", text),
  onMenu: (cb) => listen<[MenuAction]>("turnery:menu", cb),
  update: () => ipcRenderer.invoke("turnery:update"),
  onUpdate: (cb) => listen<[UpdateStatus]>("turnery:update", cb),
  onNotice: (cb) => listen<[Notice]>("turnery:notice", cb),
  restartToUpdate: () => ipcRenderer.invoke("turnery:restart-to-update"),
  onFullScreen: (cb) => {
    const off = listen<[boolean]>("turnery:fullscreen", cb)
    void ipcRenderer.invoke("turnery:fullscreen").then((on: boolean) => cb(on))
    return off
  },
  temporary: {
    is: (root) => ipcRenderer.invoke("turnery:temporary", root),
    keep: (root) => ipcRenderer.invoke("turnery:temporary-keep", root),
    move: (root) => ipcRenderer.invoke("turnery:temporary-move", root),
    trash: (root) => ipcRenderer.invoke("turnery:temporary-trash", root),
  },
  spaces: {
    state: () => ipcRenderer.invoke("turnery:spaces"),
    signIn: () => ipcRenderer.invoke("turnery:spaces-sign-in"),
    signOut: () => ipcRenderer.invoke("turnery:spaces-sign-out"),
    repos: () => ipcRenderer.invoke("turnery:spaces-repos"),
    add: (id, opts) => ipcRenderer.invoke("turnery:spaces-add", id, opts),
    cancelAdd: (id) => ipcRenderer.invoke("turnery:spaces-cancel-add", id),
    remove: (id, force) => ipcRenderer.invoke("turnery:spaces-remove", id, force),
    setInclude: (id, include) => ipcRenderer.invoke("turnery:spaces-include", id, include),
    upload: (id) => ipcRenderer.invoke("turnery:spaces-upload", id),
    scan: () => ipcRenderer.invoke("turnery:spaces-scan"),
    uploadMany: (id, dirs) => ipcRenderer.invoke("turnery:spaces-upload-many", id, dirs),
    removeProject: (id, project) => ipcRenderer.invoke("turnery:spaces-remove-project", id, project),
    renameProject: (id, project, to) => ipcRenderer.invoke("turnery:spaces-rename-project", id, project, to),
    github: (page) => ipcRenderer.invoke("turnery:spaces-github", page),
    onChanged: (cb) => listen<[SpacesState]>("turnery:spaces-changed", cb),
  },
  zoomFactor: () => webFrame.getZoomFactor(),
  platform: process.platform,
  // package.json's, built in (scripts/build.mjs): the same as app.getVersion(), which the preload can't call.
  version: __TURNERY_VERSION__,
}

contextBridge.exposeInMainWorld("turnery", bridge)
