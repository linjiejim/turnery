// What release.mjs does about the signature, decided before it touches release/upload/: sign, notarize
// and staple with the team's Developer ID certificate when all four credentials are set; keep a team
// signature and notarization made earlier (--keep-signature); make an unsigned ad hoc test build
// (--allow-adhoc, warned about); or stop and say what is missing. Plain Node: scripts/release.mjs and
// scripts/macos-sign.mjs import this file too, so it uses only TypeScript Node can strip.

/** Everything notarization and a Developer ID signature need, all from the environment. */
export const CREDENTIAL_VARS = [
  "DEVELOPER_ID_APPLICATION",
  "APPLE_ID",
  "APPLE_APP_SPECIFIC_PASSWORD",
  "APPLE_TEAM_ID",
] as const

export type CredentialVar = (typeof CREDENTIAL_VARS)[number]

export type SigningEnv = Record<string, string | undefined>

export type SigningPlan =
  | { mode: "team"; identity: string; appleId: string; password: string; teamId: string }
  | { mode: "keep" }
  | { mode: "adhoc"; warning: string; missing: string[] }
  | { mode: "refuse"; error: string; missing: string[] }

const value = (env: SigningEnv, name: CredentialVar) => (env[name] ?? "").trim()

/** The credentials that are unset or blank, in CREDENTIAL_VARS order. */
export function missingCredentials(env: SigningEnv): string[] {
  return CREDENTIAL_VARS.filter((name) => !value(env, name))
}

const list = (names: string[]) => names.join(", ")

/**
 * Teams sign by default: with the four credentials the release signs, notarizes and staples. Without
 * them it stops and says what to set, unless --allow-adhoc asks for an unsigned test build; that
 * warning is the only way ad hoc happens. --keep-signature comes first and keeps the old meaning.
 */
export function planSigning(options: { env: SigningEnv; keepSignature?: boolean; allowAdhoc?: boolean }): SigningPlan {
  const { env, keepSignature = false, allowAdhoc = false } = options
  if (keepSignature) return { mode: "keep" }

  const missing = missingCredentials(env)
  if (!missing.length) {
    return {
      mode: "team",
      identity: value(env, "DEVELOPER_ID_APPLICATION"),
      appleId: value(env, "APPLE_ID"),
      password: value(env, "APPLE_APP_SPECIFIC_PASSWORD"),
      teamId: value(env, "APPLE_TEAM_ID"),
    }
  }

  if (allowAdhoc) {
    return {
      mode: "adhoc",
      warning: [
        "未签名、未公证的 ad-hoc 包：别的 Mac 上会被 Gatekeeper 拦下，只适合本机测试。",
        `缺的签名凭据：${list(missing)}。四个凭据都设好就不用 --allow-adhoc，会自动做 Developer ID 签名、公证并 staple。`,
      ].join("\n"),
      missing,
    }
  }

  return {
    mode: "refuse",
    error: [
      `macOS 发布需要团队签名，还缺：${list(missing)}。`,
      "把这四个凭据都设好，打包时会自动做 Developer ID 签名、公证并 staple；或者显式加 --allow-adhoc，做一个只在本机测试的包（该包未签名、未公证，别的机器上会被 Gatekeeper 拦）。",
    ].join("\n"),
    missing,
  }
}

/**
 * Why a signature from `codesign -dv` isn't this team's, or null when it is. The name alone doesn't pin the
 * team: a Mac can hold several Developer ID certificates, and installed copies only take an update signed
 * by the team they were signed by.
 */
export function wrongTeam(codesignOutput: string, teamId: string): string | null {
  const team = /^TeamIdentifier=(.+)$/m.exec(codesignOutput)?.[1]?.trim()
  if (!team || team === "not set") return "没有团队签名"
  return team === teamId.trim() ? null : `签名的团队是 ${team}，APPLE_TEAM_ID 是 ${teamId.trim()}：DEVELOPER_ID_APPLICATION 选错了证书`
}
