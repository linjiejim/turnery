import assert from "node:assert/strict"
import { Readable } from "node:stream"
import { test } from "node:test"
import { readModelList } from "./codex-models.ts"

const start = [
  { id: 1, result: {} },
  { method: "account/updated", params: {} },
  { id: 2, result: { data: [{ id: "first", displayName: "gpt-6.3-astra", isDefault: true }], nextCursor: "next" } },
]
const replies = (last: object[]) => Readable.from([...start, ...last].map((message) => JSON.stringify(message)))

test("reads every visible model page without opening a thread", async () => {
  const calls: unknown[] = []
  const lines = replies([{ id: 3, result: { data: [{ id: "other", displayName: "Other" }], nextCursor: null } }])
  const models = await readModelList(lines, (method, params, id) => calls.push([method, params, id]), "1")
  assert.deepEqual(calls, [
    ["initialize", { clientInfo: { name: "turnery", version: "1" } }, 1],
    ["initialized", {}, undefined],
    ["model/list", { cursor: null, limit: null }, 2],
    ["model/list", { cursor: "next", limit: null }, 3],
  ])
  assert.deepEqual(models.map((m) => [m.value, m.name]), [["first", "6.3 Astra"], ["other", "Other"]])
  assert.equal(models[0].isDefault, true)
})

test("an interrupted, failed or malformed second page never replaces the cache with a partial list", async () => {
  for (const last of [[], [{ id: 3, error: { code: -1 } }], [{ id: 3, result: { data: [{}] } }]]) {
    await assert.rejects(readModelList(replies(last), () => {}, "1"), /complete model list/)
  }
})
