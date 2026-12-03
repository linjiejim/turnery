// Prints the words every played lesson and teardown says in one language, as JSON (see words.ts):
//   node scripts/voice/words-cli.mjs en|zh
// The lessons import modules that read import.meta.env, so they load through Vite, as in the build.
import path from "node:path"
import { createServer } from "vite"

const lang = process.argv[2]
if (lang !== "en" && lang !== "zh") {
  console.error("usage: node scripts/voice/words-cli.mjs en|zh")
  process.exit(2)
}
process.env.TURNERY_LANG = lang
const root = path.resolve(import.meta.dirname, "../..")
const server = await createServer({ root, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false } })
try {
  const { voiceWords } = await server.ssrLoadModule("/scripts/voice/words.ts")
  process.stdout.write(JSON.stringify(await voiceWords(path.join(root, "public"))))
} finally {
  await server.close()
}
