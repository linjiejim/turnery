// MCP and the command line give an agent the same Turnery (CONTRIBUTING.md, "MCP and the command
// line"): the same tools with the same descriptions and schemas, the same guide, the same results.
// Drives the built dist/cli.mjs both ways, without a window, in both agent languages, so CI runs it
// after the build:
//
//   node scripts/build.mjs && node scripts/parity.mjs
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const cli = path.join(root, "dist/cli.mjs")
const work = await mkdtemp(path.join(os.tmpdir(), "turnery-parity-"))

// Calls that don't need a part or the window: a result, an error, and look's note about the window.
const CALLS = [
  ["get_state", {}],
  ["open_part", { path: "parts/missing" }],
  ["look", {}],
]

const textOf = (res) => res.content.filter((c) => c.type === "text").map((c) => c.text).join("\n")
const tool = ({ name, description, inputSchema }) => ({ name, description, inputSchema })

try {
  for (const lang of ["zh", "en"]) {
    const env = { ...process.env, TURNERY_LANG: lang, TURNERY_NO_APP: "1", TURNERY_HOME: path.join(work, `.turnery-${lang}`) }
    delete env.TURNERY_HEADLESS
    const turnery = (...args) => {
      try {
        return { ok: true, out: execFileSync(process.execPath, [cli, ...args], { cwd: work, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }
      } catch (e) {
        if (e.status !== 1) throw e
        return { ok: false, out: e.stdout }
      }
    }
    const client = new Client({ name: "turnery-parity", version: "0.0.0" })
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "mcp"], cwd: work, env, stderr: "inherit" }))
    try {
      const { tools } = await client.listTools()
      const listed = JSON.parse(turnery("tools", "--json").out)
      assert.ok(tools.length >= 30, `${lang}: MCP lists every agent command (${tools.length})`)
      assert.deepEqual(listed.map(tool), tools.map(tool), `${lang}: turnery tools --json is MCP's tools/list`)
      for (const name of ["look", "check", "export"]) assert.deepEqual(JSON.parse(turnery("tools", name, "--json").out), tool(tools.find((t) => t.name === name)), `${lang}: turnery tools ${name}`)

      const guide = turnery("call", "guide")
      assert.ok(guide.ok)
      assert.equal(guide.out.trimEnd(), client.getInstructions(), `${lang}: turnery call guide is MCP's instructions`)
      assert.equal(guide.out.trimEnd(), textOf(await client.callTool({ name: "guide", arguments: {} })), `${lang}: turnery call guide is MCP's guide`)

      for (const [name, args] of CALLS) {
        const mcp = await client.callTool({ name, arguments: args })
        const viaCli = turnery("call", name, JSON.stringify(args))
        assert.equal(viaCli.out.trimEnd(), textOf(mcp), `${lang}: turnery call ${name} prints what MCP returns`)
        assert.equal(!viaCli.ok, !!mcp.isError, `${lang}: turnery call ${name} fails when MCP does`)
      }
      console.log(`${lang}: ${tools.length} tools, the guide and ${CALLS.length} calls are the same over MCP and the command line`)
    } finally {
      await client.close()
    }
  }
} finally {
  await rm(work, { recursive: true, force: true })
}
