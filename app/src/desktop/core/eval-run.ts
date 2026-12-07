// One evaluation case (studio/evals.ts) run the way a person runs Turnery's built-in assistant: the
// engine's own commands, their descriptions and the agent guide (catalog.ts), an in-memory project,
// the kernel in this thread. Outside agents get the same tools and guide over MCP, so a change to a
// tool's description or to the guide shows here before it ships. Notes the case starts with go in
// through the window's own command (add_note), and the assistant hears about them the way it would.
//
// No window here: `look` renders nothing, so the model is told it can't see pictures.
import type { LanguageModel, ProviderMetadata } from "ai"
import { EMPTY_TREE, type Tree } from "../../studio/dsl"
import { checkCase, type EvalCase, type EvalCheck, type EvalNote } from "../../studio/evals"
import { Kernel, type DisplayData } from "../../studio/kernel/build"
import type { PickInfo } from "../../studio/annotations"
import { runAssistant } from "./assistant"
import { DirectKernel } from "./direct-kernel"
import { Engine } from "./engine"
import { memFiles } from "./mem-files"
import type { CallContext } from "./protocol"

const DIR = "/eval"
const PART = `${DIR}/part.turnery.json`

/** What one model step used, for the caller to price. */
export type EvalStep = { inputTokens?: number; cacheReadTokens?: number; outputTokens?: number; providerMetadata?: ProviderMetadata }

export type EvalCall = { name: string; input: unknown; ok: boolean; text: string }

export type EvalResult = {
  id: string
  pass: boolean
  checks: EvalCheck[]
  calls: number
  failedCalls: number
  sec: number
  steps: EvalStep[]
  /** The assistant's closing words. */
  text: string
  error?: string
  /** The part as the assistant left it. */
  tree: Tree
  log: EvalCall[]
  /** The requirement checks the assistant stored in the part, and whether they held at the end. */
  own: { pass: number; total: number }
}

export type EvalRunOptions = {
  model: LanguageModel
  providerOptions?: Parameters<typeof runAssistant>[0]["providerOptions"]
  maxSteps?: number
}

export async function runEvalCase(c: EvalCase, opts: EvalRunOptions): Promise<EvalResult> {
  const { files } = memFiles()
  const engine = new Engine({ kernel: new DirectKernel(), files, home: "/nowhere" })
  const user: CallContext = { actor: "user", part: PART }
  const ctx: CallContext = { actor: "assistant", session: `eval-${c.id}`, cwd: DIR, part: PART }
  const log: EvalCall[] = []
  const steps: EvalStep[] = []
  let text = ""
  let error: string | undefined
  const t0 = performance.now()
  try {
    await files.write(PART, JSON.stringify(c.start ?? EMPTY_TREE, null, 2))
    const opened = await engine.run("open_part", { path: PART }, user)
    if (!opened.ok) throw new Error(opened.text)
    for (const note of await notesOf(engine, c.notes ?? [])) {
      const added = await engine.run("add_note", { pick: note.pick, text: note.text }, user)
      if (!added.ok) throw new Error(added.text)
    }
    const res = await runAssistant({
      engine,
      model: opts.model,
      messages: [{ role: "user", content: c.prompt }],
      ctx,
      vision: false,
      maxSteps: opts.maxSteps,
      providerOptions: opts.providerOptions,
      onCall: ({ name, input, result }) => log.push({ name, input, ok: result.ok, text: result.text }),
    })
    for (const st of await res.steps)
      steps.push({ inputTokens: st.usage.inputTokens, cacheReadTokens: st.usage.inputTokenDetails?.cacheReadTokens, outputTokens: st.usage.outputTokens, providerMetadata: st.providerMetadata })
    text = await res.text
  } catch (e) {
    error = (e as Error).message
  }
  const tree = engine.docState()?.tree ?? c.start ?? EMPTY_TREE
  engine.dispose()

  // Measured on a kernel of its own, as the cases were written against.
  const kernel = new Kernel()
  try {
    const report = kernel.rebuild(tree)
    const checks = checkCase(c, tree, report, { inspect: (what, sel) => kernel.inspect(what, undefined, sel) })
    const own = report.checks ?? []
    return {
      id: c.id,
      pass: !error && checks.every((x) => x.pass),
      checks,
      calls: log.length,
      failedCalls: log.filter((l) => !l.ok).length,
      sec: (performance.now() - t0) / 1000,
      steps,
      text,
      error,
      tree,
      log,
      own: { pass: own.filter((x) => x.pass).length, total: own.length },
    }
  } finally {
    kernel.dispose()
  }
}

/** Click like the person would: find the face or edge each note means, and pick it where they'd click. */
async function notesOf(engine: Engine, specs: EvalNote[]): Promise<{ pick: PickInfo; text: string }[]> {
  if (!specs.length) return []
  const d = (await engine.kernelCall(PART, { op: "display" })) as DisplayData
  const v = d.mesh!.vertices
  const t = d.mesh!.triangles
  const e = d.edges ?? new Float32Array()
  const out: { pick: PickInfo; text: string }[] = []
  for (const [i, spec] of specs.entries()) {
    const targets =
      spec.kind === "face"
        ? d.groups.map((g) => ({ hash: g.hash, point: [0, 1, 2].map((k) => (v[t[g.start] * 3 + k] + v[t[g.start + 1] * 3 + k] + v[t[g.start + 2] * 3 + k]) / 3) }))
        : d.edgeGroups.map((g) => ({ hash: g.hash, point: [0, 1, 2].map((k) => (e[g.start * 3 + k] + e[(g.start + 1) * 3 + k]) / 2) }))
    const pick = async (hash: number, point: number[]) => (await engine.kernelCall(PART, { op: "pick", kind: spec.kind, hash, point: point as [number, number, number] })) as PickInfo | null
    let found: PickInfo | null = null
    for (const target of targets) {
      const info = await pick(target.hash, target.point)
      if (!info || !spec.match(info)) continue
      found = spec.point ? await pick(target.hash, spec.point) : info
      break
    }
    if (!found) throw new Error(`no ${spec.kind} matches note ${i + 1}: ${spec.note}`)
    out.push({ pick: found, text: spec.note })
  }
  return out
}
