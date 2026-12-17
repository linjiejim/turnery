// What the person's login shell knows that an app opened from the Finder doesn't: its PATH (nvm,
// Homebrew), where it finds each agent, and its proxy variables. One run of `$SHELL -ilc <script>`
// prints each on a marked line of its own; whatever the rc files print around them is ignored.

/** The script: PATH, `command -v` of each program and each variable, every one on a marked line. */
export function shellScript(bins: readonly string[], vars: readonly string[]) {
  const lines = [`printf '\\n__TURNERY__%s' "$PATH"`, ...bins.map((b) => `printf '\\n__TURNERY_BIN__${b}=%s' "$(command -v ${b} 2>/dev/null)"`), ...vars.map((v) => `printf '\\n__TURNERY_ENV__${v}=%s' "$(printenv ${v})"`), `printf '\\n'`]
  return lines.join("; ")
}

/** What the script printed. `PATH`: null when the shell printed nothing usable. Empty values count as unset. */
export function readShell(stdout: string, bins: readonly string[], vars: readonly string[]) {
  const line = (marker: string) => new RegExp(`^${marker}(.*)$`, "m").exec(stdout)?.[1]?.trim() || null
  const found: Record<string, string | null> = {}
  for (const b of bins) found[b] = line(`__TURNERY_BIN__${b}=`)
  const env: Record<string, string> = {}
  for (const v of vars) {
    const value = line(`__TURNERY_ENV__${v}=`)
    if (value) env[v] = value
  }
  return { PATH: line("__TURNERY__"), found, env }
}
