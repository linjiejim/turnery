// Builds Turnery into desktop/dist:
//   main.mjs, preload.cjs      Electron main process and the window's bridge
//   cli.mjs                    `turnery` (MCP server included)
//   kernel/kernel-thread.mjs   the OpenCascade worker thread
//   fonts/, vendor/opencascade/   what the kernel loads at runtime
//   templates/                 the template library (app/scripts/templates.ts)
//   renderer/                  the window (Vite, from app/desktop.html)
// The shared code lives in app/src; its packages resolve from app/node_modules.
//
//   node scripts/build.mjs          build once
//   node scripts/build.mjs --previews   include prebuilt template meshes for release
//   node scripts/build.mjs --dev    build, start Vite with hot reload, launch Electron
import { spawn } from "node:child_process"
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const appDir = path.resolve(root, "../app")
const dist = path.join(root, "dist")
const dev = process.argv.includes("--dev")
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"))

/** `@/x` in app/src → app/src/x, as in the web app's Vite config. */
const appAlias = {
  name: "app-alias",
  setup(b) {
    b.onResolve({ filter: /^@\// }, (args) => b.resolve(`./${args.path.slice(2)}`, { kind: args.kind, resolveDir: path.join(appDir, "src") }))
  },
}

const common = {
  bundle: true,
  platform: "node",
  target: "node22",
  sourcemap: true,
  logLevel: "warning",
  nodePaths: [path.join(appDir, "node_modules")],
  // Packages found through nodePaths would otherwise resolve to their CommonJS "main": a second copy next to the ESM one.
  mainFields: ["module", "main"],
  plugins: [appAlias],
  external: ["electron"],
  define: { __TURNERY_VERSION__: JSON.stringify(pkg.version) },
}

/**
 * The OpenCascade glue finds its .wasm next to itself, so it isn't bundled: the kernel
 * thread loads it from dist/vendor/opencascade/ (copied below), relative to kernel/.
 */
const vendorOpenCascade = {
  name: "vendor-opencascade",
  setup(b) {
    b.onResolve({ filter: /^replicad-opencascadejs$/ }, () => ({ path: "../vendor/opencascade/replicad_single.js", external: true }))
  },
}
const esm = { ...common, format: "esm", banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } }

await rm(dist, { recursive: true, force: true })
await Promise.all([
  build({ ...esm, entryPoints: [path.join(root, "src/main/main.ts")], outfile: path.join(dist, "main.mjs") }),
  build({ ...common, format: "cjs", entryPoints: [path.join(root, "src/main/preload.ts")], outfile: path.join(dist, "preload.cjs") }),
  build({ ...esm, entryPoints: [path.join(root, "src/cli/cli.ts")], outfile: path.join(dist, "cli.mjs") }),
  build({
    ...esm,
    plugins: [...common.plugins, vendorOpenCascade],
    entryPoints: [path.join(root, "src/engine/kernel-thread.ts")],
    outfile: path.join(dist, "kernel/kernel-thread.mjs"),
  }),
])

// kernel/fonts.ts loads `new URL("../fonts/…", import.meta.url)`: next to kernel/.
await mkdir(path.join(dist, "fonts"), { recursive: true })
for (const f of ["text-latin.ttf", "text-sc.ttf", "OFL.txt"]) await cp(path.join(appDir, "src/studio/fonts", f), path.join(dist, "fonts", f))
// OpenCascade (LGPL-2.1): its wasm stays a separate, replaceable file, as on the site.
const oc = path.join(appDir, "node_modules/replicad-opencascadejs")
const ocOut = path.join(dist, "vendor/opencascade")
await mkdir(ocOut, { recursive: true })
await cp(path.join(oc, "LICENSE"), path.join(ocOut, "LICENSE"))
for (const f of ["replicad_single.js", "replicad_single.wasm"]) await cp(path.join(oc, "dist", f), path.join(ocOut, f))
await writeFile(path.join(ocOut, "package.json"), `${JSON.stringify({ type: "module" })}\n`)
// ACP adapters for the chat window's outside agents (desktop/README.md, "Outside agents in the chat window"):
// codex-acp (Apache-2.0) ships as one bundled file. It runs the person's own `codex`, never a copy of ours.
const agentsOut = path.join(dist, "agents")
const codexAcp = path.join(root, "node_modules/@agentclientprotocol/codex-acp")
await mkdir(agentsOut, { recursive: true })
await cp(path.join(codexAcp, "dist/index.js"), path.join(agentsOut, "codex-acp.mjs"))
await cp(path.join(codexAcp, "LICENSE"), path.join(agentsOut, "codex-acp.LICENSE"))
// Electron's binary runs the adapter as Node (ELECTRON_RUN_AS_NODE); what the adapter starts must not inherit that.
await writeFile(
  path.join(agentsOut, "launch.mjs"),
  [
    "// Runs an ACP adapter (the file named after this one) with Electron's Node, without passing",
    "// ELECTRON_RUN_AS_NODE on to the agent it starts.",
    "delete process.env.ELECTRON_RUN_AS_NODE",
    "const [file] = process.argv.splice(2, 1)",
    "await import(new URL(file, import.meta.url).href)",
    "",
  ].join("\n"),
)

const vite = path.join(appDir, "node_modules/.bin/vite")
const run = (args, env = {}) =>
  new Promise((resolve, reject) => {
    const p = spawn(vite, args, { cwd: appDir, stdio: "inherit", env: { ...process.env, ...env } })
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`vite ${args[0] ?? ""} exited with ${code}`))))
  })

/**
 * The template library (templates/ at the top of the repository) into dist/templates: the welcome page,
 * the `template` command and the first-launch example read it. Last, so a template that doesn't check out
 * fails the build with everything else already in place.
 */
const buildTemplates = () =>
  new Promise((resolve, reject) => {
    const p = spawn(path.join(appDir, "node_modules/.bin/tsx"), ["scripts/templates.ts", path.join(dist, "templates")], { cwd: appDir, stdio: "inherit" })
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`the template library didn’t build (exit ${code})`))))
  })

if (!dev) {
  await run(["build", "--config", "vite.desktop.config.ts"])
  await buildTemplates()
  if (process.argv.includes("--previews")) {
    await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, ["--expose-gc", "--import", "tsx", path.join(root, "scripts/bake-previews.mts"), dist], {
        cwd: appDir, stdio: "inherit", env: { ...process.env, TSX_TSCONFIG_PATH: path.join(appDir, "tsconfig.app.json") },
      })
      p.on("exit", (code) => code === 0 ? resolve() : reject(new Error("Template preview build failed")))
    })
  }
  console.log(`built Turnery ${pkg.version} → ${path.relative(process.cwd(), dist) || "."}`)
} else {
  await buildTemplates()
  const port = Number(process.env.TURNERY_DEV_PORT ?? 5288)
  const server = spawn(vite, ["--config", "vite.desktop.config.ts", "--port", String(port), "--strictPort"], { cwd: appDir, stdio: "inherit" })
  await new Promise((r) => setTimeout(r, 1500))
  const electron = path.join(root, "node_modules/.bin/electron")
  const app = spawn(electron, ["."], { cwd: root, stdio: "inherit", env: { ...process.env, TURNERY_RENDERER_URL: `http://localhost:${port}/desktop.html` } })
  app.on("exit", () => server.kill())
}
