// Release builds only. Read the exact packages that will ship, including their
// translated names. A changed parameter, asset or kernel selects a different key.
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseTree } from "../../app/src/desktop/core/engine"
import { memFiles } from "../../app/src/desktop/core/mem-files"
import { readPackage } from "../../app/src/desktop/core/package"
import { effectiveTree, gather, loadShared } from "../../app/src/desktop/core/sources"
import { Kernel } from "../../app/src/studio/kernel/build"
import { initNodeKernel } from "../../app/src/studio/kernel/node"
import { ComponentPool, kernelFingerprint } from "../src/engine/component-pool"
import { templateKey } from "../src/engine/assembly-cache"
import { encodePreview } from "../src/engine/project-preview"

const dist = path.resolve(process.argv[2])
const templates = path.join(dist, "templates")
const thread = pathToFileURL(path.join(dist, "kernel/kernel-thread.mjs"))
const build = await kernelFingerprint(thread)
// Compile in separate workers exactly like the desktop host. A compilation
// inside the drawing kernel would retain the original, finer triangulation.
const pool = new ComponentPool(thread, path.resolve(dist, "../../.tmp/bake-components"))
const ids = process.argv.slice(3)
const entries = JSON.parse(await readFile(path.join(templates, "index.json"), "utf8"))
await initNodeKernel()

async function bake(file: string) {
  const { files } = memFiles()
  const pkg = await readPackage(await readFile(path.join(templates, file)))
  for (const f of pkg.files) await files.write("/template/" + f.path, f.data)
  const entry = "/template/" + pkg.manifest.entry
  const parsed = parseTree((await files.read(entry))!)
  if (!parsed.ok) throw Error(parsed.error)
  const tree = effectiveTree(parsed.tree, parsed.tree.uses ? await loadShared(files, entry, parsed.tree.uses) : null)
  const { assets, components } = await gather(files, entry, tree)
  const key = templateKey([tree, assets, components, null])
  const kernel = new Kernel()
  try {
    kernel.setAssets(assets)
    kernel.setComponents(await pool.prepare(components, () => {}))
    const report = kernel.rebuild(tree, { deferChecks: true })
    const display = kernel.display()
    if (!display.mesh || report.paramError || report.features.some((f) => f.state === "error" || f.state === "skipped")) throw Error(file)
    const data = await encodePreview(key, build, display)
    await writeFile(path.join(templates, key + ".preview"), data)
    console.log("preview", file, data.length)
  } finally {
    kernel.dispose()
  }
}

try {
  for (const t of entries) {
    if (ids.length && !ids.includes(t.id)) continue
    for (const lang of ["zh", "en"]) {
      await bake(t.packages[lang])
      global.gc?.()
    }
  }
} finally {
  await pool.dispose()
}
