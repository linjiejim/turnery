// What an agent gets from Turnery, the same over MCP (`turnery mcp`) and the command line
// (`turnery tools`, `turnery call`): the tool list, how calls reach the engine, and each call's
// result. Both go through here so the two can't drift apart; scripts/parity.mjs checks it
// (CONTRIBUTING.md, "MCP and the command line").
import { agentCommands, inputJsonSchema } from "../../../app/src/desktop/core/catalog"
import type { CommandResult } from "../../../app/src/desktop/core/protocol"
import { ta } from "../../../app/src/lib/agent-lang"
import { type Ctx, Link } from "./backend"

export type AgentTool = { name: string; description: string; inputSchema: Record<string, unknown> }

/** The agent's tools: MCP tools/list and `turnery tools --json`. */
export const agentTools = (): AgentTool[] => agentCommands().map((c) => ({ name: c.name, description: c.description, inputSchema: inputJsonSchema(c) }))

/**
 * Calls that want the Turnery window (export only for png, named or from the path; svg is drawn without it).
 * Without one, look and png are drawn by a headless browser (offscreen.ts); request_pick needs the person.
 */
export function needsWindow(name: string, input: unknown) {
  if (name === "look" || name === "request_pick") return true
  if (name !== "export") return false
  const { format, path } = (input ?? {}) as { format?: unknown; path?: unknown }
  return (format ?? (typeof path === "string" ? path.trim().split(".").pop()?.toLowerCase() : undefined)) === "png"
}

/**
 * The connection an agent's calls go through: the running app, so the person watches each step;
 * else the app, started for it (without a window when hidden); else an engine in this process.
 * noApp: only that engine. TURNERY_NO_LAUNCH=1: never start the app. launch: false for the
 * command line's shortcuts that work without the window (check, export). session: who the app
 * takes the calls to be (its window, the part it opened last); an MCP connection is one session
 * by itself, the command line's runs share one (args.ts, cliSession).
 */
export function agentLink(opts: { noApp: boolean; hidden: boolean; launch?: boolean; session?: string; distDir: URL; log: (message: string) => void }) {
  const launch = !opts.noApp && process.env.TURNERY_NO_LAUNCH !== "1" && (opts.launch ?? true)
  return new Link({ noApp: opts.noApp, hidden: opts.hidden, launch, fallback: true, session: opts.session, distDir: opts.distDir, log: opts.log })
}

/** One agent command through the link, with a note when it needs the window, there is none, and it failed. */
export async function callAgentTool(link: Link, name: string, input: unknown, ctx: Omit<Ctx, "session">): Promise<CommandResult> {
  const res = await link.call(name, input, ctx)
  if (!res.ok && needsWindow(name, input) && (await link.kind) === "local") res.text += `\n${ta("（Turnery App 没有运行：现在是无窗口模式。）", "(The Turnery app isn't running: this is windowless mode.)")}`
  return res
}

/** An image's PNG data in base64 (results may carry a data: URL). */
export const pngBase64 = (img: string) => img.replace(/^data:image\/png;base64,/, "")
