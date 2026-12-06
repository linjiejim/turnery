import { describe, expect, it } from "vitest"
import { decodeLook, encodeLook } from "@/desktop/core/look-wire"
import type { LookRequest } from "@/desktop/core/protocol"

describe("look-wire", () => {
  it("carries the mesh's typed arrays as the same kinds of array, and the rest as it is", () => {
    const vertices = new Float32Array([0, 0, 0, 1.5, -2.25, 3e-7, 0, 1, 0])
    // A view into a bigger buffer, at an offset: only its own bytes go.
    const big = new Uint32Array([9, 9, 0, 1, 2, 9])
    const triangles = big.subarray(2, 5)
    const req = {
      display: { index: 3, mesh: { vertices, normals: new Float32Array(9), triangles }, groups: [{ start: 0, count: 1, status: "new", origin: "e1", hash: 42 }], edges: null, edgeGroups: [], sketch: null },
      views: ["iso", "top"],
      pins: [{ n: 1, point: [1, 2, 3] }],
      size: "large",
    } as unknown as LookRequest
    const back = decodeLook(encodeLook(req))
    const mesh = back.display.mesh!
    expect(mesh.vertices).toBeInstanceOf(Float32Array)
    expect(Array.from(mesh.vertices)).toEqual(Array.from(vertices))
    expect(mesh.triangles).toBeInstanceOf(Uint32Array)
    expect(Array.from(mesh.triangles)).toEqual([0, 1, 2])
    expect(back.display.edges).toBeNull()
    expect(back.display.groups).toEqual(req.display.groups)
    expect(back.views).toEqual(["iso", "top"])
    expect(back.pins).toEqual(req.pins)
    expect(back.size).toBe("large")
  })

  it("leaves an object that only looks like a carried array alone", () => {
    const req = { display: { note: { $typed: "Function", base64: "AAAA" } }, views: [], pins: [] } as unknown as LookRequest
    expect(decodeLook(encodeLook(req)).display).toEqual({ note: { $typed: "Function", base64: "AAAA" } })
  })
})
