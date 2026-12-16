// Whether this Turnery is signed by a developer team, read from the running app's own signature.
//
// Release builds are bundled unsigned and signed afterwards (#96), so this can't be settled when
// bundling. macOS lets a team-signed app back into its keychain item without asking, also after an
// update signed by the same team; an ad hoc or unsigned build is asked again after every update.
import { spawnSync } from "node:child_process"

/** The team named in `codesign -dv` output; null for an ad hoc or unsigned build ("TeamIdentifier=not set", or no line). */
export function teamOf(codesignOutput: string): string | null {
  return /^TeamIdentifier=([A-Z0-9]{10})$/m.exec(codesignOutput)?.[1] ?? null
}

let cached: boolean | undefined

/** True for a packaged macOS app signed by a developer team. Read once (codesign takes about 15 ms). */
export function signedByTeam(packaged: boolean): boolean {
  if (cached === undefined) {
    cached = false
    if (packaged && process.platform === "darwin") {
      const r = spawnSync("/usr/bin/codesign", ["-dv", process.execPath], { encoding: "utf8", timeout: 5000 })
      cached = teamOf(r.stderr ?? "") !== null
    }
  }
  return cached
}
