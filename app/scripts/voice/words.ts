/**
 * The words each played lesson and teardown says, as the page shows them, for scripts/voice/build.py:
 *
 *   node scripts/voice/words-cli.mjs en      (or zh)
 *
 * prints { "lesson/<id>": [step's say…], "teardown/<id>": [feature's why… | part's note…] } in that
 * language (words-cli.mjs loads this module through Vite, which the lessons' imports need). It reads the
 * same modules the pages do, so a clip's text matches the page's word for word: lessons through their
 * t("…", "…") pairs, teardowns through the baked manifest with the English overlay laid over it
 * (localizeManifest), assemblies in assembly order. src/tests/unit/voice.test.ts checks the clips with it.
 */
import fs from "node:fs"
import path from "node:path"
import { LESSONS } from "@/content/lessons"
import { localizeManifest } from "@/content/en/teardown-text"
import { isEn } from "@/lib/i18n"
import type { Manifest } from "@/three/baked"

export async function voiceWords(pub: string): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {}
  for (const l of LESSONS) {
    const def = (await l.load()).default
    out[`lesson/${def.id}`] = def.steps.map((s) => s.say)
  }
  const index = JSON.parse(fs.readFileSync(path.join(pub, "models", "index.json"), "utf8")) as Record<string, { kind: string }>
  for (const [id, entry] of Object.entries(index)) {
    if (entry.kind !== "part" && entry.kind !== "assembly") continue
    const baked = JSON.parse(fs.readFileSync(path.join(pub, "models", id, "manifest.json"), "utf8")) as Manifest
    const m = isEn ? localizeManifest(baked) : baked
    out[`teardown/${id}`] = m.kind === "assembly" ? [...m.parts].sort((a, b) => a.order - b.order).map((p) => p.note) : m.features.map((f) => f.why)
  }
  return out
}
