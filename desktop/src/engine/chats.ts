// ~/.turnery/chats: the built-in assistant's conversations, one file each, plus an index so the list
// opens without reading every conversation. Never in a project folder (it would go into git).
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { CHAT_ID, MAX_CHATS, newChatId, summaryOf, type ChatRecord, type ChatSummary } from "../../../app/src/desktop/core/chats"
import { HOME } from "./home"
import { ta } from "../../../app/src/lib/agent-lang"

const DIR = () => path.join(HOME, "chats")
const fileOf = (id: string) => path.join(DIR(), `${id}.json`)
const INDEX = () => path.join(DIR(), "index.json")

function writeAtomic(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text, { mode: 0o600 })
  renameSync(tmp, file)
}

function readIndex(): ChatSummary[] {
  try {
    const list = JSON.parse(readFileSync(INDEX(), "utf8")) as unknown
    return Array.isArray(list) ? (list as ChatSummary[]).filter((c) => c && typeof c.id === "string" && CHAT_ID.test(c.id)) : []
  } catch {
    return []
  }
}

/** Newest first. `project`: only the ones held in that folder (null: loose parts); omitted: all. */
export function listChats(project?: string | null): ChatSummary[] {
  const all = readIndex().sort((a, b) => b.updatedAt - a.updatedAt)
  return project === undefined ? all : all.filter((c) => (c.project ?? null) === project)
}

export function readChat(id: string): ChatRecord | null {
  if (!CHAT_ID.test(id)) return null
  try {
    return JSON.parse(readFileSync(fileOf(id), "utf8")) as ChatRecord
  } catch {
    return null
  }
}

/**
 * Save one conversation; past MAX_CHATS the oldest go. `base` is how many messages the saver started
 * from (opened with, or last saved): when the file already holds more, another window carried the
 * conversation on meanwhile, and this one is saved as a copy instead of replacing those turns.
 * Returns the id it was saved under.
 */
export function saveChat(record: ChatRecord, base?: number): string {
  if (!CHAT_ID.test(record.id)) throw new Error(ta("对话的编号不对", "The chat’s id is invalid"))
  const existing = base === undefined ? null : readChat(record.id)
  if (existing && existing.messages.length > base!) {
    record = { ...record, id: newChatId(), title: ta(`${record.title}（副本）`, `${record.title} (copy)`), createdAt: Date.now() }
  }
  writeAtomic(fileOf(record.id), JSON.stringify(record))
  const index = [summaryOf(record), ...readIndex().filter((c) => c.id !== record.id)].sort((a, b) => b.updatedAt - a.updatedAt)
  for (const old of index.splice(MAX_CHATS)) rmSync(fileOf(old.id), { force: true })
  writeAtomic(INDEX(), JSON.stringify(index))
  return record.id
}

export function renameChat(id: string, title: string) {
  const record = readChat(id)
  const t = title.replace(/\s+/g, " ").trim().slice(0, 80)
  if (!record || !t) return
  saveChat({ ...record, title: t })
}

export function deleteChat(id: string) {
  if (!CHAT_ID.test(id)) return
  rmSync(fileOf(id), { force: true })
  writeAtomic(INDEX(), JSON.stringify(readIndex().filter((c) => c.id !== id)))
}

/** A project's folder went to another place: its conversations are listed there from now on. */
export function moveChats(from: string, to: string) {
  const at = (p: string | null) => (p === from ? to : p?.startsWith(`${from}${path.sep}`) ? `${to}${p.slice(from.length)}` : p)
  const index = readIndex()
  const moved = index.filter((c) => at(c.project) !== c.project || at(c.part) !== c.part)
  if (!moved.length) return
  for (const c of moved) {
    const record = readChat(c.id)
    if (record) writeAtomic(fileOf(c.id), JSON.stringify({ ...record, project: at(record.project), part: at(record.part) }))
  }
  writeAtomic(INDEX(), JSON.stringify(index.map((c) => ({ ...c, project: at(c.project), part: at(c.part) }))))
}
