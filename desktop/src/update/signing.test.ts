// node --test src/update/   (Node 22.18+ runs the TypeScript directly)
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { missingCredentials, planSigning, wrongTeam, type SigningEnv } from "./signing.ts"

const identity = { DEVELOPER_ID_APPLICATION: "Developer ID Application: Turnery (ABCDE12345)", APPLE_TEAM_ID: "ABCDE12345" }
const apiKey = { APPLE_API_KEY_PATH: "/tmp/AuthKey_KEY1234567.p8", APPLE_API_KEY_ID: "KEY1234567", APPLE_API_ISSUER: "00000000-0000-0000-0000-000000000000" }
const appleId = { APPLE_ID: "release@example.com", APPLE_APP_SPECIFIC_PASSWORD: "abcd-efgh-ijkl-mnop" }
const NONE: SigningEnv = {}

describe("signing", () => {
  it("signs and notarizes with the identity and an API key, with no flag", () => {
    assert.deepEqual(planSigning({ env: { ...identity, ...apiKey } }), {
      mode: "team",
      identity: identity.DEVELOPER_ID_APPLICATION,
      teamId: identity.APPLE_TEAM_ID,
      notary: { kind: "api-key", keyPath: apiKey.APPLE_API_KEY_PATH, keyId: apiKey.APPLE_API_KEY_ID, issuer: apiKey.APPLE_API_ISSUER },
    })
  })

  it("notarizes with an Apple ID when that's the complete set, and prefers the API key when both are", () => {
    const byId = planSigning({ env: { ...identity, ...appleId } })
    assert.equal(byId.mode, "team")
    assert.deepEqual(byId.mode === "team" && byId.notary, { kind: "apple-id", appleId: appleId.APPLE_ID, password: appleId.APPLE_APP_SPECIFIC_PASSWORD })
    const both = planSigning({ env: { ...identity, ...appleId, ...apiKey } })
    assert.equal(both.mode === "team" && both.notary.kind, "api-key")
  })

  it("keeps team signing when --allow-adhoc is given as well: credentials win", () => {
    assert.equal(planSigning({ env: { ...identity, ...apiKey }, allowAdhoc: true }).mode, "team")
  })

  it("refuses without credentials, and says what to set and how to test locally", () => {
    const plan = planSigning({ env: NONE })
    assert.equal(plan.mode, "refuse")
    if (plan.mode !== "refuse") return
    assert.deepEqual(plan.missing, ["DEVELOPER_ID_APPLICATION", "APPLE_TEAM_ID", "APPLE_API_KEY_PATH", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"])
    assert.match(plan.error, /APPLE_APP_SPECIFIC_PASSWORD/)
    assert.match(plan.error, /--allow-adhoc/)
  })

  it("makes an ad hoc build with --allow-adhoc, warning about Gatekeeper and the missing credentials", () => {
    const plan = planSigning({ env: NONE, allowAdhoc: true })
    assert.equal(plan.mode, "adhoc")
    if (plan.mode !== "adhoc") return
    assert.match(plan.warning, /Gatekeeper/)
    assert.match(plan.warning, /DEVELOPER_ID_APPLICATION/)
  })

  it("names only what's missing, from the way of notarizing that was started", () => {
    assert.deepEqual(missingCredentials({ ...identity, APPLE_API_KEY_PATH: "/k.p8" }), ["APPLE_API_KEY_ID", "APPLE_API_ISSUER"])
    assert.deepEqual(missingCredentials({ ...identity, APPLE_ID: "a@b.c" }), ["APPLE_APP_SPECIFIC_PASSWORD"])
    assert.deepEqual(missingCredentials({ ...apiKey }), ["DEVELOPER_ID_APPLICATION", "APPLE_TEAM_ID"])
    assert.deepEqual(missingCredentials({ ...identity, ...apiKey }), [])
  })

  it("keeps --keep-signature as it was, whatever the credentials and flags", () => {
    assert.deepEqual(planSigning({ env: NONE, keepSignature: true }), { mode: "keep" })
    assert.deepEqual(planSigning({ env: { ...identity, ...apiKey }, keepSignature: true, allowAdhoc: true }), { mode: "keep" })
  })

  it("trims values and treats blank ones as missing", () => {
    const plan = planSigning({ env: { ...identity, ...apiKey, APPLE_API_ISSUER: "   ", APPLE_TEAM_ID: " ABCDE12345 " } })
    assert.equal(plan.mode, "refuse")
    if (plan.mode !== "refuse") return
    assert.deepEqual(plan.missing, ["APPLE_API_ISSUER"])
  })

  it("accepts only a signature by APPLE_TEAM_ID's team", () => {
    const signed = (team: string) => `Executable=/x/Turnery.app/Contents/MacOS/Turnery\nAuthority=Developer ID Application: Someone (${team})\nTeamIdentifier=${team}\n`
    assert.equal(wrongTeam(signed("ABCDE12345"), "ABCDE12345"), null)
    assert.match(wrongTeam(signed("ZZZZZ99999"), "ABCDE12345") ?? "", /ZZZZZ99999.*ABCDE12345.*选错了证书/)
    assert.equal(wrongTeam("Signature=adhoc\nTeamIdentifier=not set\n", "ABCDE12345"), "没有团队签名")
  })
})
