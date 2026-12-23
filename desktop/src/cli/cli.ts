// `turnery`: the command line. `turnery mcp` is the MCP server; the rest call the
// same engine commands from a shell or a script. Talks to the running app
// when there is one (the person sees the change), otherwise runs in-process.
// An agent gets the same tools and results here as over MCP: both go through
// engine/agent-call.ts (CONTRIBUTING.md, "MCP and the command line"; scripts/parity.mjs).
import "../lang-boot"
import { spawn } from "node:child_process"
import { mkdtempSync, readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { runAssistant } from "../../../app/src/desktop/core/assistant"
import { keyEnvOf, languageModel, presetOf, PRESETS } from "../../../app/src/desktop/core/providers"
import { currentModel, listModels, setKey, useModel } from "../engine/models"
import { COMMANDS } from "../../../app/src/desktop/core/catalog"
import { byAgentLang, ta } from "../../../app/src/lib/agent-lang"
import { normalizePartPath, partName } from "../../../app/src/desktop/core/engine"
import type { CommandResult } from "../../../app/src/desktop/core/protocol"
import { agentLink, agentTools, callAgentTool, needsWindow } from "../engine/agent-call"
import { type Link, runningApp } from "../engine/backend"
import { readAppInfo } from "../engine/home"
import { agentSetup, linkOnPath, onPath } from "../main/setup"
import { runMcp } from "../mcp/server"
import { cliSession, type Flags, isParamArg, parseArgs, parseInput, saveImages } from "./args"

declare const __TURNERY_VERSION__: string

const distDir = new URL("./", import.meta.url)

const HELP_ZH = `turnery ${__TURNERY_VERSION__}：让 coding agent 在 Turnery 里建参数化零件

用法：
  turnery mcp                         MCP 服务（stdio），给 Claude Code、Codex 等 agent 用
  turnery setup                       打印接入各个 agent 的命令
  turnery setup --link [目录]         把 turnery 链接进 PATH（缺省 /usr/local/bin，写不了就 ~/.local/bin）
  turnery open [零件]                 打开 Turnery App（并打开这个零件）
  turnery status                      App 是否在运行、打开了哪些零件
  turnery tools [命令] [--json]       列出所有命令；写命令名看它的完整说明和参数
  turnery call <命令> [参数]          调一个命令，和 MCP 工具一样（App 没运行就启动它）。返回的图存成 PNG（-o 目录，缺省临时目录），路径在输出里
  turnery check <零件> [参数]         重建并核对需求（不需要窗口）；有 ✗ 时退出码为 1
  turnery export <零件> [输出文件] [参数]  导出 .step / .stl / .3mf / .glb / .py / .json / .turnery（缺省写到 exports/，可加 --open）
  turnery look <零件> [参数] [-o 目录]  渲染视图 PNG，参数同 look 命令（views、focus、section…）；缺省存到当前目录
  turnery ask "<一句话>"              让内置助手来做（用 turnery model 选好的模型）；核对有 ✗ 时退出码为 1
  turnery model                       现在用哪个模型、key 从哪来、有哪些预设
  turnery model use <预设> [模型名]   选模型（--base-url <地址>、--vision / --no-vision）
  turnery model key <预设>            从标准输入读 key 存起来（空行 = 删掉）；也可以设环境变量 TURNERY_API_KEY_<预设>

参数（call、check、export、look 都一样）：
  '{"a":1}'       JSON
  @文件           从文件读 JSON
  -               从标准输入读 JSON
  key=value       值按 JSON 解析，不是 JSON 就当文字；a.b=1 写嵌套。可以跟在上面三种后面，改其中的值

选项：
  --part <零件>   命令作用在哪个零件。缺省：在这个文件夹里上次 open_part 的零件（同一个文件夹里的 turnery 算一个会话，和一个 MCP 连接一样；TURNERY_SESSION=<名字> 分开两个 agent）；没有 App 时每次运行都是单独的，要加 --part
  -o <目录>       图片存到哪里
  --headless      App 没在运行时在后台启动它，不显示窗口（look 照常出图）；
                  turnery mcp --headless 让 agent 这样用
  --no-app        不连 App，在这个进程里起一个没有窗口的引擎（适合服务器和 CI）；
                  look 用本机的 Chrome / Chromium 在后台出图（TURNERY_CHROME 指定路径）
  --json          输出 JSON
  --max-steps <n> ask：最多调多少次命令（缺省 30）

例子：
  turnery call guide                  第一次用先读建模说明
  turnery call open_part path=box create=true
  turnery call set_params '{"set":{"L":80,"W":50}}'
  turnery call sketch @sketch.json --part box
  turnery check box '{"items":[{"id":"size","said":"80×50×30","kind":"size","expect":[80,50,30]}]}'
  turnery check box                   再量一遍零件里存着的核对项
  turnery look box section.plane=XZ size=large -o shots
`

const HELP_EN = `turnery ${__TURNERY_VERSION__}: let coding agents build parametric parts in Turnery

Usage:
  turnery mcp                         MCP server (stdio), for agents such as Claude Code and Codex
  turnery setup                       Print the commands that connect each agent
  turnery setup --link [dir]          Link turnery into PATH (default /usr/local/bin, else ~/.local/bin)
  turnery open [part]                 Open the Turnery app (and open this part)
  turnery status                      Whether the app is running, and which parts are open
  turnery tools [command] [--json]    List every command; name one for its full description and parameters
  turnery call <command> [params]     Call a command, the same as the MCP tool (starts the app when it isn't running). Images are saved as PNGs (-o dir, default a temporary folder); the paths are in the output
  turnery check <part> [params]       Rebuild and check the requirements (no window needed); exit code 1 when one has ✗
  turnery export <part> [output] [params]  Export .step / .stl / .3mf / .glb / .py / .json / .turnery (defaults to exports/; --open launches slicer)
  turnery look <part> [params] [-o dir]  Render view PNGs, with the look command's params (views, focus, section…); saved in the current folder by default
  turnery ask "<one sentence>"        Let the built-in assistant do it (with the model chosen with turnery model); exit code 1 when a check has ✗
  turnery model                       The model in use, where its key comes from, the presets
  turnery model use <preset> [model]  Choose a model (--base-url <url>, --vision / --no-vision)
  turnery model key <preset>          Read a key from standard input and store it (empty line = delete); or set the environment variable TURNERY_API_KEY_<preset>

Params (the same for call, check, export and look):
  '{"a":1}'       JSON
  @file           JSON read from a file
  -               JSON read from standard input
  key=value       Values parsed as JSON, else kept as text; a.b=1 sets a nested value. May follow any of the three above to change single values

Options:
  --part <part>   The part the command acts on. Default: the part last opened with open_part from this folder (runs from one folder are one session, like one MCP connection; TURNERY_SESSION=<name> keeps two agents apart); without the app, each run stands alone: pass --part
  -o <dir>        Where images are saved
  --headless      If the app isn't running, start it in the background without a window (look still renders);
                  turnery mcp --headless makes the agent use it this way
  --no-app        Don't connect to the app; start an engine without a window in this process (servers, CI);
                  look is drawn by this machine's Chrome / Chromium in the background (TURNERY_CHROME: its path)
  --json          Output JSON
  --max-steps <n> ask: the most commands to call (default 30)

Examples:
  turnery call guide                  Read the modeling guide the first time
  turnery call open_part path=box create=true
  turnery call set_params '{"set":{"L":80,"W":50}}'
  turnery call sketch @sketch.json --part box
  turnery check box '{"items":[{"id":"size","said":"80×50×30","kind":"size","expect":[80,50,30]}]}'
  turnery check box                   Measure the checks saved in the part again
  turnery look box section.plane=XZ size=large -o shots
`

const HELP = ta(HELP_ZH, HELP_EN)

/** A description's first sentence, for `turnery tools`. */
const firstSentence = (s: string) => byAgentLang(s.split("。")[0], s.split(/。|(?<!\b(?:e\.g|i\.e))\.(?=\s|$)/)[0])

const input = (args: string[]) => parseInput(args, ta)

/**
 * A result on stdout: its text (with --json, the whole result). Its images go to PNG files in
 * `-o dir` (else `dir`, else a new temporary folder), listed after the text (with --json, in `files`).
 */
function print(res: CommandResult & { files?: string[] }, flags: Flags, images: { stem: string; dir?: string } = { stem: "turnery" }) {
  if (res.images?.length) {
    const dir = path.resolve(flags.out ?? images.dir ?? mkdtempSync(path.join(os.tmpdir(), "turnery-")))
    const files = saveImages(res.images, { dir, stem: images.stem, names: res.imageNames })
    res.text += `\n${files.join("\n")}`
    if (flags.json) res.files = files
  }
  if (flags.json) process.stdout.write(`${JSON.stringify(res)}\n`)
  else process.stdout.write(`${res.text}\n`)
  if (!res.ok) process.exitCode = 1
}

const stemOf = (part: string) => partName(normalizePartPath(part, process.cwd()))

/** launch: start the app when it isn't running (as turnery mcp does); --headless always may. */
async function withLink<T>(flags: Flags, launch: boolean, fn: (link: Link) => Promise<T>) {
  const link = agentLink({ noApp: flags.noApp, hidden: flags.headless, launch: launch || flags.headless, session: cliSession(process.cwd()), distDir, log: (m) => process.stderr.write(`${m}\n`) })
  try {
    return await fn(link)
  } finally {
    await link.close()
  }
}

const ctxOf = (flags: Flags) => ({ cwd: process.cwd(), part: flags.part })

async function main() {
  const { flags, rest } = parseArgs(process.argv.slice(2), ta)
  const [cmd, ...args] = rest
  if (flags.headless) process.env.TURNERY_HEADLESS = "1"
  if (flags.noApp) process.env.TURNERY_NO_APP = "1"

  switch (cmd) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      process.stdout.write(HELP)
      return
    case "--version":
    case "version":
      process.stdout.write(`${__TURNERY_VERSION__}\n`)
      return
    case "mcp":
      return runMcp(distDir)
    case "setup": {
      const bin = process.env.TURNERY_BIN || process.argv[1]
      const pathEnv = process.env.PATH ?? ""
      if (flags.link) {
        if (!process.env.TURNERY_BIN) throw new Error(ta("要用 turnery 可执行文件来链接（Turnery.app/Contents/Resources/bin/turnery），不是 cli.mjs。", "Link with the turnery executable (Turnery.app/Contents/Resources/bin/turnery), not cli.mjs."))
        const res = linkOnPath(bin, { dir: args[0], home: os.homedir(), pathEnv })
        if (res.status === "loop") throw new Error(ta(`${res.link} 是一个指向自己的坏链接：先删掉它，再运行 turnery setup --link`, `${res.link} is a broken link to itself: remove it, then run turnery setup --link again`))
        if (res.status === "taken") throw new Error(ta(`${res.link} 已经有一个文件，不是链接：没有动它。换个目录：turnery setup --link <目录>`, `${res.link} is already a file, not a link: left it alone. Choose another folder: turnery setup --link <dir>`))
        process.stdout.write(
          res.status === "same"
            ? ta(`${res.link} 已经指向 ${res.target}。\n`, `${res.link} already points to ${res.target}.\n`)
            : ta(`已链接：${res.link} → ${res.target}${res.old ? `（原来指向 ${res.old}）` : ""}\n`, `Linked: ${res.link} → ${res.target}${res.old ? ` (it pointed to ${res.old})` : ""}\n`),
        )
        if (!res.onPath)
          process.stdout.write(
            ta(
              `${res.dir} 不在 PATH 里：把下面这行加进 ~/.zshrc（或你的 shell 配置），新开的终端就能直接用 turnery：\n  export PATH="${res.dir}:$PATH"\n`,
              `${res.dir} isn't on PATH: add this line to ~/.zshrc (or your shell's config) and new terminals can run turnery directly:\n  export PATH="${res.dir}:$PATH"\n`,
            ),
          )
        return
      }
      const s = agentSetup(bin)
      const linked = onPath(bin, pathEnv)
      const cli = linked
        ? ta(`命令行（用 skills + 命令行的 agent）：turnery 已经在 PATH 里（${linked}）。\n`, `Command line (for agents that use skills and a shell): turnery is on PATH (${linked}).\n`)
        : ta(`命令行（用 skills + 命令行的 agent）：把 turnery 放进 PATH：\n  ${s.cli}\n`, `Command line (for agents that use skills and a shell): put turnery on PATH:\n  ${s.cli}\n`)
      process.stdout.write(
        ta(
          `Claude Code：\n  ${s.claude}\n\nCodex：\n  ${s.codex}\n\n其他 agent（mcpServers JSON）：\n${s.json}\n\n${cli}`,
          `Claude Code:\n  ${s.claude}\n\nCodex:\n  ${s.codex}\n\nOther agents (mcpServers JSON):\n${s.json}\n\n${cli}`,
        ),
      )
      return
    }
    case "open": {
      const target = args[0] ? normalizePartPath(args[0], process.cwd()) : null
      const app = readAppInfo()
      if (!app) throw new Error(ta("还没有启动过 Turnery App：先手动打开一次，之后 turnery open 就能找到它。", "The Turnery app has never been started: open it by hand once, and after that turnery open can find it."))
      const env = { ...process.env }
      delete env.ELECTRON_RUN_AS_NODE
      // A second instance hands its arguments to the running one and quits.
      const child = spawn(app.exec, [...app.args, ...(target ? ["--open", target] : [])], { detached: true, stdio: "ignore", env })
      child.on("error", () => {})
      child.unref()
      process.stdout.write(target ? ta(`已在 Turnery 里打开 ${target}\n`, `Opened ${target} in Turnery\n`) : ta("已打开 Turnery\n", "Opened Turnery\n"))
      return
    }
    case "status": {
      const app = await runningApp()
      if (!app) {
        process.stdout.write(ta("Turnery App 没在运行。\n", "The Turnery app isn't running.\n"))
        return
      }
      process.stdout.write(ta(`Turnery App 正在运行（${app.version}，pid ${app.pid}）。\n`, `The Turnery app is running (${app.version}, pid ${app.pid}).\n`))
      await withLink(flags, false, async (link) => print(await link.call("list_parts", {}, ctxOf(flags)), flags))
      return
    }
    case "tools": {
      const list = agentTools()
      const [name] = args
      if (name) {
        const tool = list.find((t) => t.name === name)
        if (!tool) throw new Error(ta(`没有这个命令：${name}（turnery tools 看有哪些）`, `No such command: ${name} (turnery tools lists them)`))
        if (flags.json) process.stdout.write(`${JSON.stringify(tool, null, 2)}\n`)
        else process.stdout.write(`${tool.name}\n\n${tool.description}\n\n${ta("参数（JSON Schema）：", "Parameters (JSON Schema):")}\n${JSON.stringify(tool.inputSchema, null, 2)}\n`)
        return
      }
      if (flags.json) process.stdout.write(`${JSON.stringify(list, null, 2)}\n`)
      else {
        for (const c of list) process.stdout.write(`${c.name.padEnd(18)}${firstSentence(c.description)}\n`)
        process.stdout.write(ta("\nturnery tools <命令> 看完整说明和参数；第一次用先 turnery call guide。\n", "\nturnery tools <command> shows the full description and parameters; the first time, read turnery call guide.\n"))
      }
      return
    }
    case "call": {
      const [name, ...rest] = args
      if (!name) throw new Error(ta("要写命令名：turnery call <命令> [参数]（turnery tools 看有哪些）", "Name a command: turnery call <command> [params] (turnery tools lists them)"))
      if (!COMMANDS.some((c) => c.name === name)) throw new Error(ta(`没有这个命令：${name}（turnery tools 看有哪些）`, `No such command: ${name} (turnery tools lists them)`))
      const params = input(rest)
      const stem = flags.part ? stemOf(flags.part) : name
      // Like turnery mcp: uses the app, starting it when it isn't running.
      await withLink(flags, true, async (link) => print(await callAgentTool(link, name, params, ctxOf(flags)), flags, { stem }))
      return
    }
    case "check": {
      const [part, ...rest] = args
      if (!part) throw new Error(ta("要写零件：turnery check <零件> [参数]", "Name a part: turnery check <part> [params]"))
      const params = input(rest)
      await withLink(flags, false, async (link) => {
        const res = await callAgentTool(link, "check", params, { cwd: process.cwd(), part })
        print(res, flags)
        // For scripts and CI: a requirement not met fails the command (call check returns what MCP does).
        if (/^✗/m.test(res.text)) process.exitCode = 1
      })
      return
    }
    case "export": {
      const [part, ...more] = args
      const [out, rest] = isParamArg(more[0]) ? [undefined, more] : [more[0], more.slice(1)]
      const params = part ? input(rest) : {}
      if (out) params.path = out
      if (flags.format) params.format = flags.format
      if (flags.open) params.open = true
      if (flags.app) params.app = flags.app
      if (!part || (!params.path && !params.format && !params.open))
        throw new Error(ta("用法：turnery export <零件> <输出文件> [参数]（或加 --format <格式> / --open 存进 exports/）", "Usage: turnery export <part> <output file> [params] (or pass --format <fmt> / --open to write into exports/)"))
      await withLink(flags, needsWindow("export", params), async (link) => print(await callAgentTool(link, "export", params, { cwd: process.cwd(), part }), flags))
      return
    }
    case "look": {
      const [part, ...rest] = args
      if (!part) throw new Error(ta("用法：turnery look <零件> [参数] [-o 目录]", "Usage: turnery look <part> [params] [-o dir]"))
      const params = input(rest)
      await withLink(flags, true, async (link) => print(await callAgentTool(link, "look", params, { cwd: process.cwd(), part }), flags, { stem: stemOf(part), dir: "." }))
      return
    }
    case "model": {
      const [sub, preset, name] = args
      if (sub === "use") {
        if (!preset || !presetOf(preset))
          throw new Error(
            ta(
              `要写预设：turnery model use <预设> [模型名]。可选：${PRESETS.map((p) => p.id).join("、")}`,
              `Name a preset: turnery model use <preset> [model]. Choices: ${PRESETS.map((p) => p.id).join(", ")}`,
            ),
          )
        useModel({ preset, model: name, baseURL: flags.baseUrl, vision: flags.vision })
      } else if (sub === "key") {
        if (!preset || !presetOf(preset)) throw new Error(ta(`要写预设：turnery model key <预设>，key 从标准输入读`, `Name a preset: turnery model key <preset>; the key is read from standard input`))
        setKey(preset, readFileSync(0, "utf8").split("\n")[0] ?? "")
        process.stdout.write(ta(`已保存到 ~/.turnery/providers.json（明文，文件权限 600）。\n`, `Saved to ~/.turnery/providers.json (plain text, file mode 600).\n`))
        return
      } else if (sub) throw new Error(ta("用法：turnery model [use <预设> [模型名] | key <预设>]", "Usage: turnery model [use <preset> [model] | key <preset>]"))
      const { current, models } = listModels()
      const KEY: Record<string, string> = byAgentLang(
        { env: "环境变量", encrypted: "已加密保存", plain: "明文保存（权限 600）", none: "还没有 key", "not-needed": "不需要 key" },
        { env: "environment variable", encrypted: "stored encrypted", plain: "stored in plain text (mode 600)", none: "no key yet", "not-needed": "no key needed" },
      )
      const chosen = models.find((m) => m.current)
      if (chosen) {
        const p = presetOf(chosen.preset)!
        process.stdout.write(
          ta(
            `现在用：${p.name} · ${chosen.model || p.model || "（还没填模型名）"}${chosen.baseURL ? ` · ${chosen.baseURL}` : ""} · key：${KEY[chosen.key]}\n\n`,
            `In use: ${p.name} · ${chosen.model || p.model || "(no model name yet)"}${chosen.baseURL ? ` · ${chosen.baseURL}` : ""} · key: ${KEY[chosen.key]}\n\n`,
          ),
        )
      } else process.stdout.write(ta(`还没有选模型${current ? `（${current} 不在预设里）` : ""}。\n\n`, `No model chosen yet${current ? ` (${current} is not a preset)` : ""}.\n\n`))
      process.stdout.write(
        ta(
          `预设（turnery model use <预设> [模型名]）：\n${PRESETS.map((p) => `  ${p.id.padEnd(12)}${p.name}${p.model ? `，缺省 ${p.model}` : "，要自己填模型名"}${p.keyless ? "，不需要 key" : `，key：${keyEnvOf(p.id)}`}`).join("\n")}\n`,
          `Presets (turnery model use <preset> [model]):\n${PRESETS.map((p) => `  ${p.id.padEnd(12)}${p.name}${p.model ? `, default ${p.model}` : ", enter the model name yourself"}${p.keyless ? ", no key needed" : `, key: ${keyEnvOf(p.id)}`}`).join("\n")}\n`,
        ),
      )
      return
    }
    case "ask": {
      const text = args.join(" ").trim()
      if (!text) throw new Error(ta('要写想让它做什么：turnery ask "把壁厚改成 3，再核对一遍"', 'Say what it should do: turnery ask "change the wall thickness to 3, then check again"'))
      const chosen = currentModel()
      if (!chosen) throw new Error(ta("还没有选模型：turnery model use deepseek（或别的预设，turnery model 看有哪些）", "No model chosen yet: turnery model use deepseek (or another preset; turnery model lists them)"))
      if (chosen.source === "encrypted" && !chosen.key) {
        const p = chosen.config.preset
        throw new Error(
          ta(
            `这个 key 是 Turnery 窗口加密保存的，命令行读不到：设环境变量 ${keyEnvOf(p)}，或者用 turnery model key ${p} 改存成明文`,
            `This key was saved encrypted by the Turnery window, which the command line can’t read: set the environment variable ${keyEnvOf(p)}, or store it in plain text with turnery model key ${p}`,
          ),
        )
      }
      const resolved = languageModel(chosen.config, chosen.key)
      if ("error" in resolved) throw new Error(resolved.error)
      await withLink(flags, true, async (link) => {
        const cwd = process.cwd()
        const part = flags.part ? normalizePartPath(flags.part, cwd) : undefined
        const engine = { run: (name: string, input: unknown, ctx: { part?: string }) => link.call(name, input, { cwd, part: ctx.part, actor: "assistant" }) }
        let failing = false
        process.stderr.write(`${resolved.label}\n`)
        const res = await runAssistant({
          engine,
          model: resolved.model,
          messages: [{ role: "user", content: text }],
          ctx: { actor: "assistant", cwd, part },
          // Views come from the window: without the app there is nothing to show the model.
          vision: resolved.vision && (await link.kind) !== "local",
          maxSteps: flags.maxSteps,
          providerOptions: resolved.providerOptions,
          onCall: ({ name, result }) => {
            if (name === "check") failing = /^✗/m.test(result.text)
            process.stderr.write(`  ${result.ok ? "✓" : "✗"} ${name}  ${result.text.split("\n")[0].slice(0, 100)}\n`)
          },
        })
        for await (const delta of res.textStream) process.stdout.write(delta)
        process.stdout.write("\n")
        const usage = await res.totalUsage
        const cached = usage.inputTokenDetails?.cacheReadTokens ?? 0
        process.stderr.write(
          ta(
            `用量：输入 ${usage.inputTokens ?? "?"}（其中缓存 ${cached}），输出 ${usage.outputTokens ?? "?"} token\n`,
            `Token usage: input ${usage.inputTokens ?? "?"} (${cached} of them cached), output ${usage.outputTokens ?? "?"}\n`,
          ),
        )
        if (failing) process.exitCode = 1
      })
      return
    }
    default:
      throw new Error(ta(`没有这个子命令：${cmd}（turnery help 看用法）`, `No such subcommand: ${cmd} (turnery help shows the usage)`))
  }
}

// A reader that stops early (turnery tools | head) is not an error.
process.stdout.on("error", (e: NodeJS.ErrnoException) => {
  if (e.code !== "EPIPE") throw e
  process.exit(process.exitCode ?? 0)
})

main().catch((e) => {
  process.stderr.write(`turnery: ${(e as Error).message}\n`)
  process.exitCode = 1
})
