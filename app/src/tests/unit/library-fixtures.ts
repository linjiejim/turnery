// A component library kept in memory, for the engine tests (the real one is desktop/src/engine/library.ts).
import { describe as describeEntry, matches, PREVIEW_FILE, type LibraryFile, type LibraryPort } from "@/desktop/core/library"

/** A library in memory: components by folder name. */
export function fakeLibrary() {
  const parts = new Map<string, { main: string; files: LibraryFile[]; preview: Uint8Array | null }>()
  const entryOf = (name: string) => {
    const c = parts.get(name)!
    return describeEntry(name, c.main, c.preview ? [...c.files, { path: PREVIEW_FILE, data: c.preview }] : c.files, { id: `local:${name}`, library: "/lib" })
  }
  const port: LibraryPort = {
    async search({ query, category }) {
      const all = await Promise.all([...parts.keys()].map(entryOf))
      return all.filter((e) => matches(e, query) && (!category || e.category === category))
    },
    async get(id) {
      const name = id.replace(/^local:/, "")
      return parts.has(name) ? entryOf(name) : null
    },
    async read(id) {
      const name = id.replace(/^local:/, "")
      const c = parts.get(name)
      return c ? { entry: await entryOf(name), files: c.files } : null
    },
    async preview(id) {
      return parts.get(id.replace(/^local:/, ""))?.preview ?? null
    },
    async save(input) {
      let name = input.name
      for (let n = 2; parts.has(name); n++) name = `${input.name}-${n}`
      parts.set(name, { main: input.main, files: input.files, preview: input.preview ?? null })
      return entryOf(name)
    },
    async places() {
      return [{ path: "/lib", label: "lib", local: true }]
    },
    async addFolder() {
      return true
    },
  }
  return { port, parts }
}
