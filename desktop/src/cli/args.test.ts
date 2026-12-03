// node --test src/cli/   (Node 22.18+ runs the TypeScript directly)
import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { cliSession, isParamArg, parseArgs, parseInput, saveImages } from "./args.ts"

const say = (_zh: string, en: string) => en
const sources = (files: Record<string, string> = {}, stdin = "") => ({
  stdin: () => stdin,
  file: (p: string) => {
    if (!(p in files)) throw new Error(`ENOENT: ${p}`)
    return files[p]
  },
})

describe("parseArgs", () => {
  it("takes options before, between and after the rest, as --name value or --name=value", () => {
    const { flags, rest } = parseArgs(["call", "--part=box", "look", "-o", "shots", "size=large", "--json"], say, {})
    assert.deepEqual(rest, ["call", "look", "size=large"])
    assert.equal(flags.part, "box")
    assert.equal(flags.out, "shots")
    assert.equal(flags.json, true)
  })

  it("starts from turnery mcp's environment", () => {
    const { flags } = parseArgs([], say, { TURNERY_NO_APP: "1", TURNERY_HEADLESS: "1" })
    assert.equal(flags.noApp, true)
    assert.equal(flags.headless, true)
  })

  it("passes on -, negative numbers and --help; refuses an option it doesn't know", () => {
    assert.deepEqual(parseArgs(["call", "sketch", "-", "x=-5", "-3", "--help"], say, {}).rest, ["call", "sketch", "-", "x=-5", "-3", "--help"])
    assert.throws(() => parseArgs(["call", "get_state", "--prat=box"], say, {}), /Unknown option: --prat=box/)
    assert.throws(() => parseArgs(["look", "box", "-x"], say, {}), /Unknown option: -x/)
    assert.throws(() => parseArgs(["look", "box", "-o"], say, {}), /-o needs a value/)
  })
})

describe("cliSession", () => {
  it("is one session per folder, unless TURNERY_SESSION names one", () => {
    assert.equal(cliSession("/w/box", {}), cliSession("/w/box/", {}))
    assert.notEqual(cliSession("/w/box", {}), cliSession("/w/lamp", {}))
    assert.equal(cliSession("/w/box", { TURNERY_SESSION: "agent-2" }), "cli-agent-2")
  })
})

describe("parseInput", () => {
  it("reads nothing as no parameters", () => {
    assert.deepEqual(parseInput([], say), {})
  })

  it("reads inline JSON", () => {
    assert.deepEqual(parseInput(['{"set":{"L":80}}'], say), { set: { L: 80 } })
  })

  it("reads key=value pairs as JSON values, else text, with dotted keys nested", () => {
    assert.deepEqual(parseInput(["path=box", "create=true", "at=[1,2]", "section.plane=XZ", "section.offset=5", "set.壁厚=2"], say), {
      path: "box",
      create: true,
      at: [1, 2],
      section: { plane: "XZ", offset: 5 },
      set: { 壁厚: 2 },
    })
  })

  it("reads @file and - (stdin)", () => {
    const src = sources({ "view.json": '{"views":["front"],"size":"large"}' }, '{"focus":"f1"}')
    assert.deepEqual(parseInput(["@view.json"], say, src), { views: ["front"], size: "large" })
    assert.deepEqual(parseInput(["-"], say, src), { focus: "f1" })
  })

  it("lets key=value after a whole object set or override single values", () => {
    const src = sources({ "view.json": '{"views":["front"],"section":{"plane":"XY"}}' })
    assert.deepEqual(parseInput(["@view.json", "size=large", "section.offset=3", "views=[\"top\"]"], say, src), {
      views: ["top"],
      section: { plane: "XY", offset: 3 },
      size: "large",
    })
  })

  it("says what is wrong", () => {
    assert.throws(() => parseInput(["@missing.json"], say, sources()), /Can't read the parameters \(missing\.json\)/)
    const noStdin = { stdin: () => { throw new Error("EAGAIN") }, file: () => "" }
    assert.throws(() => parseInput(["-"], say, noStdin), /Can't read the parameters \(standard input\): EAGAIN/)
    assert.throws(() => parseInput(["__proto__.polluted=1"], say), /can't be named __proto__/)
    assert.throws(() => parseInput(["set.constructor=1"], say), /can't be named constructor/)
    assert.equal(({} as Record<string, unknown>).polluted, undefined)
    assert.throws(() => parseInput(["@bad.json"], say, sources({ "bad.json": "{nope" })), /aren't valid JSON \(bad\.json\)/)
    assert.throws(() => parseInput(["[1,2]"], say), /key=value/)
    assert.throws(() => parseInput(["-"], say, sources({}, "[1]")), /must be a JSON object/)
    assert.throws(() => parseInput(["L", "80"], say), /key=value: L/)
  })
})

describe("isParamArg", () => {
  it("tells parameters from an output file", () => {
    for (const a of ['{"a":1}', "-", "@p.json", "format=3mf", "a.b=1", "set.壁厚=2"]) assert.ok(isParamArg(a), a)
    for (const a of ["out.step", "exports/box.3mf", "/tmp/a=b.stl", "--part=box", "-x=1", undefined]) assert.ok(!isParamArg(a), String(a))
  })
})

describe("saveImages", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "turnery-args-"))
  after(() => rmSync(dir, { recursive: true, force: true }))
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64")

  it("names the files after the views, numbers the rest, never writes over its own", () => {
    const files = saveImages([`data:image/png;base64,${png}`, png, png, png], { dir: path.join(dir, "shots"), stem: "box", names: ["iso", "front", "front"] })
    assert.deepEqual(
      files.map((f) => path.basename(f)),
      ["box-iso.png", "box-front.png", "box-front-2.png", "box-4.png"],
    )
    assert.ok(files.every((f) => existsSync(f)))
    assert.deepEqual([...readFileSync(files[0])], [0x89, 0x50, 0x4e, 0x47])
  })
})
