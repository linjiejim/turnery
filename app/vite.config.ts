/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * The site's /desktop page shares its name with desktop.html (the Turnery window, a separate build):
 * the dev server would serve that file for /desktop. Send the page to the site's index.html instead.
 */
const desktopPage: Plugin = {
  name: "turnery-desktop-page",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/desktop\/?(\?.*)?$/.test(req.url)) req.url = "/index.html"
      next()
    })
  },
}

/** The commit this build is made from: deploy.yml's, else the checkout's. */
function commit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim()
  } catch {
    return "unknown"
  }
}
const COMMIT = commit()

const resolve = createRequire(import.meta.url).resolve
const KERNEL_WASM_FILE = resolve('replicad-opencascadejs/wasm')
/** The kernel's wasm, uncompressed: the workbench counts its download against this (studio-viewport.tsx). */
const KERNEL_WASM_BYTES = statSync(KERNEL_WASM_FILE).size

/**
 * The same kernel on npmmirror, for visitors in Greater China time zones (src/studio/kernel-wasm.ts): the installed package's
 * npm tarball, the wasm's path inside it, and the bundled wasm's size and SHA-256 that the download must match.
 */
const KERNEL_PACKAGE_JSON = resolve('replicad-opencascadejs/package.json')
const KERNEL_PACKAGE = JSON.parse(readFileSync(KERNEL_PACKAGE_JSON, 'utf8')) as { name: string; version: string }
const KERNEL_MIRROR = {
  url: `https://registry.npmmirror.com/${KERNEL_PACKAGE.name}/-/${KERNEL_PACKAGE.name}-${KERNEL_PACKAGE.version}.tgz`,
  path: `package/${path.relative(path.dirname(KERNEL_PACKAGE_JSON), KERNEL_WASM_FILE).split(path.sep).join('/')}`,
  sha256: createHash('sha256').update(readFileSync(KERNEL_WASM_FILE)).digest('hex'),
  bytes: KERNEL_WASM_BYTES,
}

/**
 * /version.json names the live build. A tab open on an older one compares it with the commit in its bundle
 * and offers a reload (components/new-version-prompt.tsx). Caddy serves it with `no-cache` (docs/deploy.md).
 */
const versionFile: Plugin = {
  name: "turnery-version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: `${JSON.stringify({ commit: COMMIT })}\n` })
  },
}

/**
 * Cloudflare Web Analytics. CF_WEB_ANALYTICS ("domain=token", several joined by commas) is a
 * repository variable only the deploy build reads, so forks, local builds and previews ship no
 * beacon. The token is public (every page carries it): a variable, not a secret. The beacon loads
 * only on that domain or its subdomains. The prerendered pages are copies of index.html, so they
 * carry it too (scripts/prerender.mjs).
 */
function cfWebAnalytics(spec = process.env.CF_WEB_ANALYTICS?.trim()): Plugin {
  const sites: Record<string, string> = {}
  for (const entry of spec ? spec.split(",") : []) {
    const [domain = "", token = ""] = entry.trim().split("=")
    if (!/^[a-z0-9.-]+$/.test(domain) || !/^[0-9a-f]{32}$/.test(token)) throw new Error(`CF_WEB_ANALYTICS: bad entry "${entry}"`)
    sites[domain] = token
  }
  const loader = `(function(m,h){for(var d in m)if(h===d||h.endsWith("."+d)){var s=document.createElement("script");s.defer=true;s.src="https://static.cloudflareinsights.com/beacon.min.js";s.setAttribute("data-cf-beacon",JSON.stringify({token:m[d]}));document.head.appendChild(s);return}})(${JSON.stringify(sites)},location.hostname)`
  return {
    name: "cf-web-analytics",
    apply: "build",
    transformIndexHtml: () => (Object.keys(sites).length ? [{ tag: "script", children: loader, injectTo: "head" }] : []),
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), desktopPage, versionFile, cfWebAnalytics()],
  define: {
    __TURNERY_COMMIT__: JSON.stringify(COMMIT),
    __KERNEL_WASM_BYTES__: JSON.stringify(KERNEL_WASM_BYTES),
    __KERNEL_MIRROR__: JSON.stringify(KERNEL_MIRROR),
  },
  // Kernel tests (OpenCascade in wasm) run side by side: a busy machine can take seconds per build.
  test: { testTimeout: 30_000 },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: { port: 5287, strictPort: true },
  // The OpenCascade glue locates its .wasm itself; keep it out of dependency pre-bundling.
  optimizeDeps: { exclude: ["replicad-opencascadejs"] },
  worker: { format: "es" },
  build: {
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // three.js changes rarely: its own long-cached chunk.
        advancedChunks: { groups: [{ name: "three", test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
})
