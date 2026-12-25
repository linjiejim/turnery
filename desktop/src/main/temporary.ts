// Temporary projects (#219): made from the start page's conversation when nobody said where they go. They
// are where this computer's other projects are, only marked; here they are kept, moved somewhere else, or
// put in the Trash. Into a shared space they go the way any project does (spaces.ts `upload`, `uploadMany`).
import { dialog, shell, type BrowserWindow, type IpcMain, type IpcMainInvokeEvent } from "electron"
import { existsSync } from "node:fs"
import path from "node:path"
import type { Engine } from "../../../app/src/desktop/core/engine"
import { inside } from "../../../app/src/desktop/core/project"
import { moveChats } from "../engine/chats"
import { followMovedProject, forgetProject, markTemporary, PROJECTS_DIR, projectNotes } from "../engine/home"
import { outsideOf } from "../engine/space"
import { tm } from "./lang"
import { letGo, moveFolder, realRoot } from "./spaces"
import { freeDir } from "./start-chat"

type Said = { ok: boolean; text: string; root?: string }

async function moveTo(engine: Engine, root: string, into: string, openRoots: string[]): Promise<Said> {
  const parent = realRoot(into)
  if (inside(root, parent)) return { ok: false, text: tm("不能移到它自己里面。", "It can’t go inside itself.") }
  if (parent === path.dirname(root)) {
    markTemporary(root, false)
    return { ok: true, root, text: tm("它本来就在那里，已经保留。", "It is there already; kept.") }
  }
  const outside = await outsideOf(root).catch(() => [])
  if (outside.length) return { ok: false, text: tm(`这些模型用到了项目外的文件，移走以后就找不到了。先把文件放进项目：\n${outside.slice(0, 10).join("\n")}`, `These models use files outside the project, which they wouldn’t find after the move. Move the files into the project first:\n${outside.slice(0, 10).join("\n")}`) }
  const free = await letGo(engine, root, openRoots)
  if (!free.ok) return free
  const dest = freeDir(parent, path.basename(root))
  try {
    await moveFolder(root, dest)
  } catch (e) {
    if (free.wasOpen) await engine.run("open_project", { path: root }, { actor: "user" })
    return { ok: false, text: tm(`没能移过去：${(e as Error).message}`, `Couldn’t move it: ${(e as Error).message}`) }
  }
  followMovedProject(root, dest)
  moveChats(root, dest)
  if (free.wasOpen) await engine.run("open_project", { path: dest }, { actor: "user" })
  return { ok: true, root: dest, text: tm(`已移到 ${dest}`, `Moved to ${dest}`) }
}

async function trash(engine: Engine, root: string, openRoots: string[]): Promise<Said> {
  const free = await letGo(engine, root, openRoots)
  if (!free.ok) return free
  try {
    // Into the Trash, not gone. Its conversations stay in the list of all of them.
    await shell.trashItem(root)
  } catch (e) {
    if (free.wasOpen) await engine.run("open_project", { path: root }, { actor: "user" })
    return { ok: false, text: tm(`没能放进废纸篓：${(e as Error).message}`, `Couldn’t put it in the Trash: ${(e as Error).message}`) }
  }
  forgetProject(root)
  return { ok: true, text: tm(`「${path.basename(root)}」已放进废纸篓`, `“${path.basename(root)}” is in the Trash`) }
}

export function wireTemporary(ipcMain: IpcMain, engineOf: (e: IpcMainInvokeEvent) => Engine, winOf: (e: IpcMainInvokeEvent) => BrowserWindow | null, openRoots: () => string[]) {
  /** Only a project marked temporary, in Turnery's own folder, is moved or thrown away from here. */
  const temporary = (root: unknown) => (typeof root === "string" && projectNotes()[root]?.temporary && inside(realRoot(PROJECTS_DIR), root) && existsSync(root) ? root : null)
  const gone = (): Said => ({ ok: false, text: tm("这个项目不是临时的，或者已经不在了。", "This project isn’t temporary, or it is gone.") })
  ipcMain.handle("turnery:temporary", (_e, root: unknown) => temporary(root) !== null)
  ipcMain.handle("turnery:temporary-keep", (_e, root: unknown) => {
    const r = temporary(root)
    if (r) markTemporary(r, false)
  })
  ipcMain.handle("turnery:temporary-move", async (e, root: unknown) => {
    const r = temporary(root)
    if (!r) return gone()
    const win = winOf(e)
    const options = { title: tm("把项目移到哪个文件夹里", "Pick the folder the project goes into"), buttonLabel: tm("移到这里", "Move here"), properties: ["openDirectory", "createDirectory"] as ("openDirectory" | "createDirectory")[] }
    const picked = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return picked.canceled || !picked.filePaths[0] ? null : moveTo(engineOf(e), r, picked.filePaths[0], openRoots())
  })
  ipcMain.handle("turnery:temporary-trash", (e, root: unknown) => {
    const r = temporary(root)
    return r ? trash(engineOf(e), r, openRoots()) : gone()
  })
}
