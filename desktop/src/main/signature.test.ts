// node --test src/main/signature.test.ts
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { signedByTeam, teamOf } from "./signature.ts"

// `codesign -dv` output (it writes to stderr), trimmed to the lines that matter.
const TEAM = "Executable=/Applications/Turnery.app/Contents/MacOS/Turnery\nIdentifier=com.linjiejim.turnery\nFormat=app bundle with Mach-O thin (arm64)\nCodeDirectory v=20500 size=1234 flags=0x10000(runtime) hashes=28+7 location=embedded\nSignature size=9054\nTimestamp=16 Dec 2026 at 10:00:00\nInfo.plist entries=32\nTeamIdentifier=ABCDE12345\nRuntime Version=15.0.0\n"
const ADHOC = "Executable=/tmp/Turnery.app/Contents/MacOS/Turnery\nIdentifier=Turnery\nFormat=app bundle with Mach-O thin (arm64)\nCodeDirectory v=20400 size=1234 flags=0x20002(adhoc,linker-signed) hashes=28+0 location=embedded\nSignature=adhoc\nInfo.plist=not bound\nTeamIdentifier=not set\nSealed Resources=none\n"

describe("teamOf", () => {
  it("reads the team of a signed build", () => assert.equal(teamOf(TEAM), "ABCDE12345"))
  it("has none for an ad hoc build", () => assert.equal(teamOf(ADHOC), null))
  it("has none when codesign says the file isn't signed", () => assert.equal(teamOf("/tmp/x: code object is not signed at all\n"), null))
  it("has none for empty output", () => assert.equal(teamOf(""), null))
})

describe("signedByTeam", () => {
  // Running from source (node, or Electron from node_modules) never counts, whoever signed the runtime.
  it("is false when not packaged", () => assert.equal(signedByTeam(false), false))
})
