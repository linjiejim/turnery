// Which Chrome or Chromium draws look's pictures when there is no Turnery window (offscreen.ts).
// Turnery doesn't ship one: it uses the browser installed on the machine. No app/ imports here, so
// `node --test` can load it (browser.test.ts).
import { accessSync, constants, statSync } from "node:fs"
import path from "node:path"

/** Commands on PATH, the lightest first: Chrome's own headless build, then the full browsers. */
const COMMANDS = ["chrome-headless-shell", "google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "microsoft-edge-stable", "microsoft-edge"]

/** Where the browsers install themselves, by platform. */
function installed(platform: string, home: string): string[] {
  if (platform === "darwin")
    return ["/Applications", path.join(home, "Applications")].flatMap((dir) => [
      path.join(dir, "Google Chrome.app/Contents/MacOS/Google Chrome"),
      path.join(dir, "Chromium.app/Contents/MacOS/Chromium"),
      path.join(dir, "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
    ])
  if (platform === "linux") return ["/opt/google/chrome/chrome", "/usr/lib/chromium/chromium", "/snap/bin/chromium"]
  return []
}

const runnable = (file: string) => {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

export type BrowserLookup = { env: Record<string, string | undefined>; platform: string; home: string; isRunnable?: (file: string) => boolean }

/**
 * The browser to draw with: TURNERY_CHROME when set (used as given, so a wrong path says so), else the
 * first of the usual commands on PATH, else the usual install locations. null: none here.
 */
export function findBrowser({ env, platform, home, isRunnable = runnable }: BrowserLookup): string | null {
  const own = env.TURNERY_CHROME?.trim()
  if (own) return own
  const dirs = (env.PATH ?? "").split(path.delimiter).filter(Boolean)
  for (const name of COMMANDS) for (const dir of dirs) if (isRunnable(path.join(dir, name))) return path.join(dir, name)
  return installed(platform, home).find(isRunnable) ?? null
}

/**
 * How to start it: without a window, talking over a pipe (no port to open), in a profile of its own,
 * drawing in software (SwiftShader) so the pictures come out the same with or without a GPU (servers
 * have none; Chrome no longer falls back to it unasked). The page it runs is Turnery's own.
 */
export function browserArgs(opts: { profile: string; platform: string; root: boolean }): string[] {
  return [
    "--headless",
    "--remote-debugging-pipe",
    `--user-data-dir=${opts.profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-component-update",
    "--disable-background-networking",
    "--disable-default-apps",
    "--disable-sync",
    "--mute-audio",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    // Chrome's own password store would ask for the keychain (macOS) or a keyring (Linux).
    ...(opts.platform === "darwin" ? ["--use-mock-keychain"] : ["--password-store=basic"]),
    // Chrome refuses to start as root with its sandbox: containers often run as root.
    ...(opts.root ? ["--no-sandbox"] : []),
  ]
}
