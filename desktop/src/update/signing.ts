// What release.mjs does about the signature, decided before it touches release/upload/: sign with the
// team's Developer ID certificate and notarize when the credentials are set; keep a team signature and
// notarization made earlier (--keep-signature); make an unsigned ad hoc test build (--allow-adhoc, warned
// about); or stop and say what is missing. Plain Node: scripts/release.mjs and scripts/macos-sign.mjs
// import this file too, so it uses only TypeScript Node can strip.
//
// The credentials, all from the environment:
// - DEVELOPER_ID_APPLICATION: the certificate's name in the keychain ("Developer ID Application: … (TEAM)")
// - APPLE_TEAM_ID: the team; the identity is picked by the certificate's team, not by its name alone
// - notarization, either an App Store Connect API key (APPLE_API_KEY_PATH to the .p8, APPLE_API_KEY_ID,
//   APPLE_API_ISSUER; what CI uses) or an Apple ID (APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD)

export const IDENTITY_VARS = ["DEVELOPER_ID_APPLICATION", "APPLE_TEAM_ID"] as const
export const API_KEY_VARS = ["APPLE_API_KEY_PATH", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"] as const
export const APPLE_ID_VARS = ["APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD"] as const

export type SigningEnv = Record<string, string | undefined>

export type Notary = { kind: "api-key"; keyPath: string; keyId: string; issuer: string } | { kind: "apple-id"; appleId: string; password: string }

export type SigningPlan =
  | { mode: "team"; identity: string; teamId: string; notary: Notary }
  | { mode: "keep" }
  | { mode: "adhoc"; warning: string; missing: string[] }
  | { mode: "refuse"; error: string; missing: string[] }

const value = (env: SigningEnv, name: string) => (env[name] ?? "").trim()
const unset = (env: SigningEnv, names: readonly string[]) => names.filter((name) => !value(env, name))

/**
 * The credentials that are unset or blank. For notarization only one of the two ways has to be complete:
 * when neither is, the one partly set is named (the API key when neither is started).
 */
export function missingCredentials(env: SigningEnv): string[] {
  const missing = unset(env, IDENTITY_VARS)
  const key = unset(env, API_KEY_VARS)
  const id = unset(env, APPLE_ID_VARS)
  if (key.length && id.length) missing.push(...(id.length < APPLE_ID_VARS.length && key.length === API_KEY_VARS.length ? id : key))
  return missing
}

const list = (names: string[]) => names.join(", ")
const HOW = "公证用 App Store Connect API key（APPLE_API_KEY_PATH、APPLE_API_KEY_ID、APPLE_API_ISSUER）或 Apple ID（APPLE_ID、APPLE_APP_SPECIFIC_PASSWORD），二选一。"

/**
 * Teams sign by default: with the credentials the release signs and notarizes. Without them it stops and
 * says what to set, unless --allow-adhoc asks for an unsigned test build; that warning is the only way ad
 * hoc happens. --keep-signature comes first and keeps the old meaning.
 */
export function planSigning(options: { env: SigningEnv; keepSignature?: boolean; allowAdhoc?: boolean }): SigningPlan {
  const { env, keepSignature = false, allowAdhoc = false } = options
  if (keepSignature) return { mode: "keep" }

  const missing = missingCredentials(env)
  if (!missing.length) {
    const notary: Notary = !unset(env, API_KEY_VARS).length
      ? { kind: "api-key", keyPath: value(env, "APPLE_API_KEY_PATH"), keyId: value(env, "APPLE_API_KEY_ID"), issuer: value(env, "APPLE_API_ISSUER") }
      : { kind: "apple-id", appleId: value(env, "APPLE_ID"), password: value(env, "APPLE_APP_SPECIFIC_PASSWORD") }
    return { mode: "team", identity: value(env, "DEVELOPER_ID_APPLICATION"), teamId: value(env, "APPLE_TEAM_ID"), notary }
  }

  if (allowAdhoc) {
    return {
      mode: "adhoc",
      warning: [
        "未签名、未公证的 ad-hoc 包：别的 Mac 上会被 Gatekeeper 拦下，只适合本机测试。",
        `缺的签名凭据：${list(missing)}。凭据设好就不用 --allow-adhoc，会自动做 Developer ID 签名并公证。${HOW}`,
      ].join("\n"),
      missing,
    }
  }

  return {
    mode: "refuse",
    error: [
      `macOS 发布需要团队签名，还缺：${list(missing)}。${HOW}`,
      "把凭据设好，打包时会自动做 Developer ID 签名并公证；或者显式加 --allow-adhoc，做一个只在本机测试的包（该包未签名、未公证，别的机器上会被 Gatekeeper 拦）。",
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
