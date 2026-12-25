// Turnery opened while the update it left behind is still being installed (team-signed copies). Squirrel's
// ShipIt starts once Turnery has quit, checks the new bundle (a second or two, half a minute on a busy
// machine), then looks for a running Turnery: with one there it gives up, and the download is thrown away.
// So a Turnery that starts in that time steps aside at once, and a small shell script that outlives it opens
// Turnery again when ShipIt is through, whichever version is in place then.
import { execFileSync, spawn } from "node:child_process"
import { readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { compareVersions } from "./manifest.ts"

const FILE = "update-ready.json"

/** An update is downloaded, and ShipIt waits for Turnery to quit. */
export function noteReady(home: string, version: string) {
  try {
    writeFileSync(path.join(home, FILE), `${JSON.stringify({ version })}\n`)
  } catch {
    /* then a start during the install isn't recognised, as before */
  }
}

/** The version noted by `noteReady` when it is newer than `mine`; a note this copy has caught up with goes. */
export function awaitedVersion(home: string, mine: string): string | null {
  const file = path.join(home, FILE)
  try {
    const { version } = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown }
    if (typeof version === "string" && compareVersions(version, mine) > 0) return version
    rmSync(file, { force: true })
  } catch {
    /* no note */
  }
  return null
}

/** macOS writes a path under /private (/tmp, /var) either way: Squirrel without it, Electron with it. */
const plain = (p: string) => p.replace(/^\/private(?=\/(tmp|var|etc)\/)/, "")

/** The process id of this bundle's ShipIt in `ps -axo pid=,command=`, or null. `bundles`: the paths it goes by. */
export function shipItOf(ps: string, bundles: string[]): number | null {
  const starts = bundles.map((b) => `${plain(b)}/Contents/Frameworks/Squirrel.framework/`)
  for (const line of ps.split("\n")) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (m && /\/ShipIt\s/.test(m[2]) && starts.some((s) => plain(m[2]).startsWith(s))) return Number(m[1])
  }
  return null
}

/** The ShipIt putting a newer version in this bundle's place right now, or null: this copy may go on starting. */
export function installUnderWay(bundle: string, home: string, mine: string): { pid: number; version: string } | null {
  const version = awaitedVersion(home, mine)
  if (!version) return null
  try {
    const ps = execFileSync("/bin/ps", ["-axo", "pid=,command="], { encoding: "utf8", maxBuffer: 32 << 20 })
    const pid = shipItOf(ps, [...new Set([bundle, realpathSync(bundle)])])
    return pid === null ? null : { pid, version }
  } catch {
    return null
  }
}

/** Passed to the Turnery opened again, so that a ShipIt that hangs can't keep it from starting. */
export const AFTER_INSTALL = "--after-install"

// $1 ShipIt's pid, $2 what to tell the person ("" with nobody there), $3 the button; then the command that opens Turnery.
const SCRIPT = `
pid=$1; say=$2; ok=$3; shift 3
note=
if [ -n "$say" ]; then
  /usr/bin/osascript -e 'on run argv' -e 'delay 1' -e 'display dialog (item 1 of argv) with title "Turnery" buttons {item 2 of argv} default button 1 giving up after 300' -e 'end run' "$say" "$ok" >/dev/null 2>&1 &
  note=$!
fi
i=0
while kill -0 "$pid" 2>/dev/null && [ $i -lt 1500 ]; do sleep 0.2; i=$((i + 1)); done
[ -n "$note" ] && kill "$note" 2>/dev/null
exec "$@"
`

export type Reopen = {
  /** Open Turnery again once this process is gone (five minutes at most). */
  pid: number
  bundle: string
  /** They go as documents: they arrive also when ShipIt has started the new version by itself, where arguments wouldn't. */
  files: string[]
  args: string[]
  /** Nobody asked for it (an agent did): it opens behind what is in front. */
  behind: boolean
  /** Told the person meanwhile. */
  say?: { text: string; ok: string }
}

export function reopenAfter(o: Reopen, open = "/usr/bin/open") {
  // `open` starts it through LaunchServices, which doesn't pass this process's environment on.
  const home = process.env.TURNERY_HOME ? ["--env", `TURNERY_HOME=${process.env.TURNERY_HOME}`] : []
  const command = [open, ...(o.behind ? ["-g"] : []), ...home, "-a", o.bundle, ...o.files, ...(o.args.length ? ["--args", ...o.args] : [])]
  const child = spawn("/bin/sh", ["-c", SCRIPT, "turnery-reopen", String(o.pid), o.say?.text ?? "", o.say?.ok ?? "", ...command], { detached: true, stdio: "ignore" })
  child.unref()
  return child
}
