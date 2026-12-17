import { spawn } from "node:child_process"
import { createInterface } from "node:readline"

type Model = { id: string; displayName: string; description?: string; isDefault?: boolean }

// Match codex-acp's labels so starting the first conversation doesn't rename the choices.
function label(name: string) {
  if (!/^gpt-/i.test(name)) return name
  return name.slice(4).split(/[-/]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(" ")
}

/** Only a complete catalog can replace the cached one. Ignore notifications between responses. */
export async function readModelList(lines: AsyncIterable<string>, send: (method: string, params: object, id?: number) => void, version: string) {
  const models: Model[] = []
  let id = 1
  send("initialize", { clientInfo: { name: "turnery", version } }, id)
  for await (const line of lines) {
    const msg = JSON.parse(line)
    if (msg.id !== id || msg.method) continue
    if (msg.error || !msg.result) break
    if (id === 1) {
      send("initialized", {})
    } else {
      const page: Model[] = msg.result.data
      if (!Array.isArray(page) || !page.every((m) => typeof m.id === "string" && m.id && typeof m.displayName === "string" && m.displayName)) break
      models.push(...page)
      if (!msg.result.nextCursor) {
        return models.map((m) => ({ value: m.id, name: label(m.displayName), description: m.description, isDefault: m.isDefault }))
      }
    }
    send("model/list", { cursor: msg.result.nextCursor ?? null, limit: null }, ++id)
  }
  throw new Error("Codex did not return a complete model list")
}

/**
 * ACP supplies options only with a session. Ask the same local app-server for its visible
 * models without creating a thread, loading a project or sending a prompt. `env`: PATH and proxy,
 * as the agent itself gets them.
 */
export async function codexModels(bin: string, env: Record<string, string>, version: string) {
  const child = spawn(bin, ["app-server"], { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "ignore"] })
  const lines = createInterface({ input: child.stdout })
  child.once("error", () => lines.close())
  child.stdin.on("error", () => lines.close())
  const timer = setTimeout(() => lines.close(), 10_000)
  const send = (method: string, params: object, id?: number) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n")
  try {
    return await readModelList(lines, send, version)
  } finally {
    clearTimeout(timer)
    lines.close()
    child.stdin.end()
    // Normally app-server exits on EOF. Bound the lifetime of an unresponsive CLI too.
    const kill = setTimeout(() => child.kill(), 1000).unref()
    child.once("close", () => clearTimeout(kill))
  }
}
