// A look request as text, for a page drawn by a browser the engine drives without a window
// (desktop/src/engine/offscreen.ts → look-page.ts). The mesh is typed arrays, which JSON would turn
// into objects of numbers: they travel as base64 and come back as the same kind of array.
import type { LookRequest } from "./protocol"

type Wire = { $typed: string; base64: string }

const KINDS = { Float32Array, Float64Array, Uint32Array, Int32Array, Uint16Array, Int16Array, Uint8Array, Int8Array } as const
type Kind = keyof typeof KINDS

function toBase64(bytes: Uint8Array) {
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

function fromBase64(text: string) {
  const s = atob(text)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export function encodeLook(req: LookRequest): string {
  return JSON.stringify(req, (_key, value: unknown) => {
    if (!ArrayBuffer.isView(value) || value instanceof DataView) return value
    const kind = value.constructor.name
    if (!(kind in KINDS)) throw new Error(`look-wire: ${kind} isn't carried`)
    return { $typed: kind, base64: toBase64(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) } satisfies Wire
  })
}

export function decodeLook(text: string): LookRequest {
  return JSON.parse(text, (_key, value: unknown) => {
    const w = value as Partial<Wire> | null
    if (!w || typeof w !== "object" || typeof w.$typed !== "string" || typeof w.base64 !== "string" || !(w.$typed in KINDS)) return value
    // A new Uint8Array starts its own buffer, so every kind's alignment holds.
    return new KINDS[w.$typed as Kind](fromBase64(w.base64).buffer)
  }) as LookRequest
}
