// `turnery mcp`: the MCP server a coding agent starts over stdio. It lists the
// engine's agent commands as tools and forwards every call to the running
// Turnery app (starting it if needed), so the person watches each step. The tool
// list and the calls go through engine/agent-call.ts, as the CLI's do.
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { AGENT_GUIDE } from "../../../app/src/desktop/core/catalog"
import { agentLink, agentTools, callAgentTool, pngBase64 } from "../engine/agent-call"

declare const __TURNERY_VERSION__: string

export async function runMcp(distDir: URL) {
  // TURNERY_HEADLESS: start the app without windows; TURNERY_NO_APP: an engine in this process only (look drawn by a headless browser, no picks).
  const noApp = process.env.TURNERY_NO_APP === "1"
  const hidden = process.env.TURNERY_HEADLESS === "1"
  const link = agentLink({ noApp, hidden, distDir, log: (m) => process.stderr.write(`[turnery] ${m}\n`) })
  const tools = agentTools().map((t) => ({ ...t, inputSchema: t.inputSchema as { type: "object" } }))

  const server = new Server({ name: "turnery", title: "Turnery", version: __TURNERY_VERSION__ }, { capabilities: { tools: {} }, instructions: AGENT_GUIDE })
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }))
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const { name, arguments: args } = req.params
    try {
      const res = await callAgentTool(link, name, args ?? {}, { cwd: process.cwd() })
      const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [{ type: "text", text: res.text }]
      for (const img of res.images ?? []) content.push({ type: "image", data: pngBase64(img), mimeType: "image/png" })
      return { content, isError: !res.ok }
    } catch (e) {
      return { content: [{ type: "text", text: `✗ ${(e as Error).message}` }], isError: true }
    }
  })

  const transport = new StdioServerTransport()
  const quit = async () => {
    await link.close().catch(() => {})
    process.exit(0)
  }
  transport.onclose = () => void quit()
  process.stdin.on("end", () => void quit())
  await server.connect(transport)
}
