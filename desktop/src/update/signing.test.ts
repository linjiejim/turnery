// node --test src/update/   (Node 22.18+ runs the TypeScript directly)
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { CREDENTIAL_VARS, missingCredentials, planSigning, wrongTeam, type SigningEnv } from "./signing.ts"

const credentials = {
  DEVELOPER_ID_APPLICATION: "Developer ID Application: Turnery (ABCDE12345)",
  APPLE_ID: "release@example.com",
  APPLE_APP_SPECIFIC_PASSWORD: "abcd-efgh-ijkl-mnop",
  APPLE_TEAM_ID: "ABCDE12345",
}
const env = (over: SigningEnv = {}): SigningEnv => ({ ...credentials, ...over })
const NONE: SigningEnv = {}

describe("signing", () => {
  it("signs, notarizes and staples with the four credentials, with no flag", () => {
    assert.deepEqual(planSigning({ env: env() }), {
      mode: "team",
      identity: credentials.DEVELOPER_ID_APPLICATION,
      appleId: credentials.APPLE_ID,
      password: credentials.APPLE_APP_SPECIFIC_PASSWORD,
      teamId: credentials.APPLE_TEAM_ID,
    })
  })

  it("keeps team signing when --allow-adhoc is given as well: credentials win", () => {
    assert.equal(planSigning({ env: env(), allowAdhoc: true }).mode, "team")
  })

  it("refuses without credentials, and says what to set and how to test locally", () => {
    const plan = planSigning({ env: NONE })
    assert.equal(plan.mode, "refuse")
    if (plan.mode !== "refuse") return
    assert.deepEqual(plan.missing, [...CREDENTIAL_VARS])
    for (const name of CREDENTIAL_VARS) assert.match(plan.error, new RegExp(name))
    assert.match(plan.error, /--allow-adhoc/)
    assert.match(plan.error, /Gatekeeper/)
    assert.match(plan.error, /别的机器/)
  })

  it("makes an ad hoc build with --allow-adhoc, warning about Gatekeeper and the missing credentials", () => {
    const plan = planSigning({ env: NONE, allowAdhoc: true })
    assert.equal(plan.mode, "adhoc")
    if (plan.mode !== "adhoc") return
    assert.deepEqual(plan.missing, [...CREDENTIAL_VARS])
    assert.match(plan.warning, /Gatekeeper/)
    assert.match(plan.warning, /别的 Mac/)
    for (const name of CREDENTIAL_VARS) assert.match(plan.warning, new RegExp(name))
  })

  it("names only the credentials that are missing, so setting three isn't silently ad hoc", () => {
    const partial = { APPLE_ID: credentials.APPLE_ID }
    const missing = ["DEVELOPER_ID_APPLICATION", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"]
    const refused = planSigning({ env: partial })
    assert.equal(refused.mode, "refuse")
    if (refused.mode !== "refuse") return
    assert.deepEqual(refused.missing, missing)
    for (const name of missing) assert.match(refused.error, new RegExp(name))
    assert.equal(refused.error.includes("APPLE_ID"), false)

    const adhoc = planSigning({ env: partial, allowAdhoc: true })
    assert.equal(adhoc.mode, "adhoc")
    if (adhoc.mode !== "adhoc") return
    assert.deepEqual(adhoc.missing, missing)
    for (const name of missing) assert.match(adhoc.warning, new RegExp(name))
  })

  it("keeps --keep-signature as it was, whatever the credentials and flags", () => {
    for (const environment of [NONE, env(), env({ APPLE_ID: "" })]) {
      for (const allowAdhoc of [false, true]) {
        assert.deepEqual(planSigning({ env: environment, keepSignature: true, allowAdhoc }), { mode: "keep" })
      }
    }
  })

  it("trims values and treats blank ones as missing", () => {
    const spaced = env({
      DEVELOPER_ID_APPLICATION: `  ${credentials.DEVELOPER_ID_APPLICATION}  `,
      APPLE_ID: `\t${credentials.APPLE_ID}\n`,
      APPLE_APP_SPECIFIC_PASSWORD: ` ${credentials.APPLE_APP_SPECIFIC_PASSWORD} `,
      APPLE_TEAM_ID: ` ${credentials.APPLE_TEAM_ID} `,
    })
    assert.deepEqual(planSigning({ env: spaced }), {
      mode: "team",
      identity: credentials.DEVELOPER_ID_APPLICATION,
      appleId: credentials.APPLE_ID,
      password: credentials.APPLE_APP_SPECIFIC_PASSWORD,
      teamId: credentials.APPLE_TEAM_ID,
    })
    assert.deepEqual(missingCredentials(env({ APPLE_TEAM_ID: "   " })), ["APPLE_TEAM_ID"])
    assert.deepEqual(missingCredentials(env({ APPLE_TEAM_ID: "" })), ["APPLE_TEAM_ID"])
    assert.equal(planSigning({ env: env({ APPLE_TEAM_ID: "   " }) }).mode, "refuse")
  })

  it("accepts only a signature by APPLE_TEAM_ID's team", () => {
    const signed = (team: string) => `Executable=/x/Turnery.app/Contents/MacOS/Turnery\nAuthority=Developer ID Application: Someone (${team})\nTeamIdentifier=${team}\n`
    assert.equal(wrongTeam(signed("ABCDE12345"), "ABCDE12345"), null)
    assert.match(wrongTeam(signed("ZZZZZ99999"), "ABCDE12345") ?? "", /ZZZZZ99999.*ABCDE12345.*选错了证书/)
    assert.equal(wrongTeam("Signature=adhoc\nTeamIdentifier=not set\n", "ABCDE12345"), "没有团队签名")
  })
})
