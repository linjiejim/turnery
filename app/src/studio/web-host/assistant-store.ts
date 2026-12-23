// What the website's assistant keeps in this browser: the model keys (encrypted), which model the
// person chose, and the conversations. Its own IndexedDB database, never in a project: an exported
// or shared project carries none of it.
//
// Keys are encrypted with AES-GCM by a key the browser made and won't hand out (`extractable: false`),
// so what lies on the disk, in a backup or in a copied profile's database dump is not the key itself.
// It is not a safe against the page: a script running on this site could ask for the same decryption.
// Hence the advice where a key is typed or a sign-in is made: a key with a spending limit.
//
// Without IndexedDB (a private window) or without crypto.subtle (a page over plain http), nothing is
// written: keys and conversations last as long as the page.
import type { ModelConfig } from "@/desktop/core/providers"
import { CHAT_ID, MAX_CHATS, newChatId, summaryOf, type ChatRecord, type ChatSummary } from "@/desktop/core/chats"
import { t } from "@/lib/i18n"

/** A database's tables as plain key → value, so tests (and a page that can't keep anything) use a Map. */
export interface Shelf {
  get(table: Table, key: string): Promise<unknown>
  all(table: Table): Promise<unknown[]>
  put(table: Table, key: string, value: unknown): Promise<void>
  remove(table: Table, key: string): Promise<void>
}
type Table = "settings" | "chats"

export function memoryShelf(): Shelf {
  const tables = { settings: new Map<string, unknown>(), chats: new Map<string, unknown>() }
  return {
    get: async (table, key) => tables[table].get(key),
    all: async (table) => [...tables[table].values()],
    put: async (table, key, value) => void tables[table].set(key, value),
    remove: async (table, key) => void tables[table].delete(key),
  }
}

const DB = "turnery-assistant"

const asked = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

async function indexedDbShelf(): Promise<Shelf> {
  const open = indexedDB.open(DB, 1)
  open.onupgradeneeded = () => {
    open.result.createObjectStore("settings")
    open.result.createObjectStore("chats")
  }
  const db = await asked(open)
  const write = (table: Table, act: (s: IDBObjectStore) => void) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(table, "readwrite")
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error ?? new Error("aborted"))
      act(tx.objectStore(table))
    })
  return {
    get: (table, key) => asked(db.transaction(table, "readonly").objectStore(table).get(key)),
    all: (table) => asked(db.transaction(table, "readonly").objectStore(table).getAll()),
    put: (table, key, value) => write(table, (s) => s.put(value, key)),
    remove: (table, key) => write(table, (s) => s.delete(key)),
  }
}

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
type Entry = Omit<ModelConfig, "preset"> & { sealed?: Sealed }
type Models = { current: string | null; models: Record<string, Entry> }

const MODELS = "models"
const WRAP = "wrap"

export class AssistantStore {
  /** Keys are kept (encrypted) between visits; false: they last as long as the page. */
  readonly keeps: boolean
  private readonly shelf: Shelf
  private readonly wrap: CryptoKey | null
  /** Keys typed where nothing can be kept. */
  private readonly held = new Map<string, string>()

  private constructor(shelf: Shelf, wrap: CryptoKey | null) {
    this.shelf = shelf
    this.wrap = wrap
    this.keeps = wrap !== null
  }

  static async open(shelf?: Shelf): Promise<AssistantStore> {
    try {
      const s = shelf ?? (await indexedDbShelf())
      if (!globalThis.crypto?.subtle) return new AssistantStore(memoryShelf(), null)
      return new AssistantStore(s, await wrapKey(s))
    } catch {
      return new AssistantStore(memoryShelf(), null)
    }
  }

  // ------------------------------------------------------------------ models

  private async read(): Promise<Models> {
    const m = (await this.shelf.get("settings", MODELS)) as Partial<Models> | undefined
    return { current: typeof m?.current === "string" ? m.current : null, models: m?.models && typeof m.models === "object" ? m.models : {} }
  }

  /** What is set up, without the keys. */
  async models(): Promise<{ current: string | null; models: Record<string, Omit<ModelConfig, "preset"> & { hasKey: boolean }> }> {
    const { current, models } = await this.read()
    const out: Record<string, Omit<ModelConfig, "preset"> & { hasKey: boolean }> = {}
    for (const id of new Set([...Object.keys(models), ...this.held.keys()])) {
      const { sealed, ...rest } = models[id] ?? {}
      out[id] = { ...rest, hasKey: Boolean(sealed) || this.held.has(id) }
    }
    return { current, models: out }
  }

  /** Choose a model. `key`: left out, the kept one stays; empty, it is forgotten. */
  async choose(config: ModelConfig, key?: string) {
    const s = await this.read()
    const { preset, ...rest } = config
    const entry: Entry = { ...rest, sealed: s.models[preset]?.sealed }
    if (key !== undefined) {
      const k = key.trim()
      delete entry.sealed
      this.held.delete(preset)
      if (k && this.wrap) entry.sealed = await seal(this.wrap, preset, k)
      else if (k) this.held.set(preset, k)
    }
    await this.shelf.put("settings", MODELS, { current: preset, models: { ...s.models, [preset]: entry } } satisfies Models)
  }

  /** The chosen model and its key, for the request about to be made. */
  async current(): Promise<{ config: ModelConfig; key: string | null } | null> {
    const { current, models } = await this.read()
    if (!current) return null
    const { sealed, ...rest } = models[current] ?? {}
    let key = this.held.get(current) ?? null
    // Sealed under another key (the browser dropped part of its storage): as if there were none.
    if (!key && sealed && this.wrap) key = await unseal(this.wrap, current, sealed).catch(() => null)
    return { config: { preset: current, ...rest }, key }
  }

  // ------------------------------------------------------------------- chats

  /** Newest first. `project`: only the ones held in that project; left out: all. */
  async chats(project?: string | null): Promise<ChatSummary[]> {
    const all = ((await this.shelf.all("chats")) as ChatRecord[]).map(summaryOf).sort((a, b) => b.updatedAt - a.updatedAt)
    return project === undefined ? all : all.filter((c) => (c.project ?? null) === project)
  }

  async chat(id: string): Promise<ChatRecord | null> {
    return ((await this.shelf.get("chats", id)) as ChatRecord | undefined) ?? null
  }

  /**
   * Save one conversation; past MAX_CHATS the oldest go. `base`: how many messages the saver started
   * from. When the kept one has more, another tab carried it on, and this becomes a copy (as in the
   * desktop app, desktop/src/engine/chats.ts). Resolves to the id it was saved under.
   */
  async saveChat(record: ChatRecord, base?: number): Promise<string> {
    if (!CHAT_ID.test(record.id)) throw new Error(t("对话的编号不对", "The chat’s id is invalid"))
    const kept = base === undefined ? null : await this.chat(record.id)
    if (kept && kept.messages.length > base!) record = { ...record, id: newChatId(), title: t(`${record.title}（副本）`, `${record.title} (copy)`), createdAt: Date.now() }
    await this.shelf.put("chats", record.id, record)
    for (const old of (await this.chats()).slice(MAX_CHATS)) await this.shelf.remove("chats", old.id)
    return record.id
  }

  async renameChat(id: string, title: string) {
    const record = await this.chat(id)
    const name = title.replace(/\s+/g, " ").trim().slice(0, 80)
    if (record && name) await this.shelf.put("chats", id, { ...record, title: name })
  }

  async deleteChat(id: string) {
    await this.shelf.remove("chats", id)
  }
}

/** The browser's own key for this site, made on the first visit. Kept as an object: its bytes can't be read. */
async function wrapKey(shelf: Shelf): Promise<CryptoKey> {
  const kept = await shelf.get("settings", WRAP)
  if (kept instanceof CryptoKey) return kept
  const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  await shelf.put("settings", WRAP, made)
  return made
}

/** Bound to its provider: a sealed key moved under another one's name doesn't open. */
const boundTo = (preset: string) => new TextEncoder().encode(`turnery-key:${preset}`)

async function seal(wrap: CryptoKey, preset: string, text: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: boundTo(preset) }, wrap, new TextEncoder().encode(text)) }
}

async function unseal(wrap: CryptoKey, preset: string, s: Sealed): Promise<string> {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: s.iv, additionalData: boundTo(preset) }, wrap, s.data))
}
