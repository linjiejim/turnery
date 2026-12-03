// The command line's pure parts: reading its options and a command's parameters, and writing the
// pictures a command returns. No app/ imports here, so `node --test` can load it (args.test.ts); messages come in
// through `say` (the agent's language, lib/agent-lang.ts).
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

export type Say = (zh: string, en: string) => string

type Sources = { stdin: () => string; file: (p: string) => string }
const fromDisk: Sources = { stdin: () => readFileSync(0, "utf8"), file: (p) => readFileSync(p, "utf8") }

export type Flags = { part?: string; headless: boolean; noApp: boolean; json: boolean; out?: string; format?: string; open: boolean; app?: string; baseUrl?: string; vision?: boolean; maxSteps?: number; link: boolean }

const VALUE_FLAGS = new Set(["--part", "-o", "--out", "-f", "--format", "--app", "--slicer", "--base-url", "--max-steps"])
const PASSED_ON = new Set(["-h", "--help", "--version"])

/**
 * The options (`--part box` or `--part=box`) and the rest, in order. The environment is the same
 * as turnery mcp's: TURNERY_HEADLESS / TURNERY_NO_APP. An option it doesn't know is an error, so a
 * typo never turns into a parameter.
 */
export function parseArgs(argv: string[], say: Say, env: Record<string, string | undefined> = process.env) {
  const flags: Flags = { headless: env.TURNERY_HEADLESS === "1", noApp: env.TURNERY_NO_APP === "1", json: false, open: false, link: false }
  const rest: string[] = []
  const args = argv.flatMap((a) => {
    const eq = a.indexOf("=")
    return a.startsWith("--") && eq > 2 && VALUE_FLAGS.has(a.slice(0, eq)) ? [a.slice(0, eq), a.slice(eq + 1)] : [a]
  })
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    const value = () => {
      if (i + 1 >= args.length) throw new Error(say(`${a} 后面要写值`, `${a} needs a value`))
      return args[++i]
    }
    if (a === "--part") flags.part = value()
    else if (a === "--headless") flags.headless = true
    else if (a === "--no-app") flags.noApp = true
    else if (a === "--json") flags.json = true
    else if (a === "-o" || a === "--out") flags.out = value()
    else if (a === "-f" || a === "--format") flags.format = value()
    else if (a === "--open") flags.open = true
    else if (a === "--app" || a === "--slicer") flags.app = value()
    else if (a === "--base-url") flags.baseUrl = value()
    else if (a === "--vision") flags.vision = true
    else if (a === "--no-vision") flags.vision = false
    else if (a === "--max-steps") flags.maxSteps = Number(value())
    else if (a === "--link") flags.link = true
    else if (a.length > 1 && a.startsWith("-") && !/^-\d/.test(a) && !PASSED_ON.has(a)) throw new Error(say(`不认识的选项：${a}（turnery help 看用法）`, `Unknown option: ${a} (turnery help shows the usage)`))
    else rest.push(a)
  }
  return { flags, rest }
}

/**
 * The session the command line's runs share, so they act like one MCP connection: the app sends
 * them to the same window and remembers the part they opened last. One per folder, or
 * TURNERY_SESSION (two agents in one folder, each with its own).
 */
export function cliSession(cwd: string, env: Record<string, string | undefined> = process.env) {
  const named = env.TURNERY_SESSION?.trim()
  return named ? `cli-${named}` : `cli-${createHash("sha1").update(path.resolve(cwd)).digest("hex").slice(0, 12)}`
}

const KEY = "[\\p{L}\\p{N}_$][\\p{L}\\p{N}_$-]*"
const KEY_VALUE = new RegExp(`^${KEY}(\\.${KEY})*=`, "u")
const isKeyValue = (a: string) => KEY_VALUE.test(a)
/** Keys that would reach Object.prototype instead of the parameters. */
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"])
/** An argument that holds a whole JSON object: inline `{…}`, `-` (stdin) or `@file`. */
const isWhole = (a: string) => a === "-" || a.startsWith("@") || a.trimStart().startsWith("{")
/** Whether an argument is a parameter (rather than, say, an output file). */
export const isParamArg = (a: string | undefined) => a !== undefined && (isWhole(a) || isKeyValue(a))

/**
 * A command's parameters, the same for every subcommand: `{"a":1}`, `-` (JSON on stdin) or `@file`
 * (JSON in a file), optionally followed by `key=value` pairs that set or override single values
 * (values parsed as JSON, else kept as text; `a.b=1` sets a nested value). Or just `key=value` pairs.
 */
export function parseInput(args: string[], say: Say, sources: Sources = fromDisk): Record<string, unknown> {
  let out: Record<string, unknown> = {}
  let rest = args
  if (args.length && isWhole(args[0])) {
    const a = args[0]
    const from = a === "-" ? say("标准输入", "standard input") : a.startsWith("@") ? a.slice(1) : null
    let text: string
    try {
      text = a === "-" ? sources.stdin() : a.startsWith("@") ? sources.file(a.slice(1)) : a
    } catch (e) {
      throw new Error(say(`读不了参数（${from}）：${(e as Error).message}`, `Can't read the parameters (${from}): ${(e as Error).message}`))
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch (e) {
      const where = from ? say(`（${from}）`, ` (${from})`) : ""
      throw new Error(say(`参数不是合法的 JSON${where}：${(e as Error).message}`, `The parameters aren't valid JSON${where}: ${(e as Error).message}`))
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(say("参数要是一个 JSON 对象：{…}", "The parameters must be a JSON object: {…}"))
    out = parsed as Record<string, unknown>
    rest = args.slice(1)
  }
  for (const a of rest) {
    if (!isKeyValue(a)) throw new Error(say(`参数要写成 key=value：${a}`, `Parameters must be written as key=value: ${a}`))
    const eq = a.indexOf("=")
    const keys = a.slice(0, eq).split(".")
    const unsafe = keys.find((k) => UNSAFE_KEYS.has(k))
    if (unsafe) throw new Error(say(`参数名不能是 ${unsafe}：${a}`, `A parameter can't be named ${unsafe}: ${a}`))
    const raw = a.slice(eq + 1)
    let value: unknown
    try {
      value = JSON.parse(raw)
    } catch {
      value = raw
    }
    let o = out
    for (const k of keys.slice(0, -1)) {
      if (!o[k] || typeof o[k] !== "object" || Array.isArray(o[k])) o[k] = {}
      o = o[k] as Record<string, unknown>
    }
    o[keys[keys.length - 1]] = value
  }
  return out
}

/**
 * Writes a result's pictures as PNG files in `dir`: `<stem>-<name>.png`, with the names the command
 * gave them (look: iso, front, facing, closeup…), else numbered. Returns the paths.
 */
export function saveImages(images: string[], opts: { dir: string; stem: string; names?: string[] }): string[] {
  mkdirSync(opts.dir, { recursive: true })
  const used = new Set<string>()
  return images.map((img, i) => {
    const base = `${opts.stem}-${opts.names?.[i] || i + 1}`
    let name = base
    for (let k = 2; used.has(name); k++) name = `${base}-${k}`
    used.add(name)
    const file = path.join(opts.dir, `${name}.png`)
    writeFileSync(file, Buffer.from(img.replace(/^data:image\/png;base64,/, ""), "base64"))
    return file
  })
}
