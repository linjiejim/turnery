import { createHash } from "node:crypto"

/**
 * Drop a ComponentSource's derived native payload, never user params or notes; and the part info of a tree or
 * a component feature, which never changes a shape (editing it must not make a cache miss).
 */
export function contentKey(inputs: unknown, canonical = false) {
  const json = JSON.stringify(inputs, function (key, value) {
    if (key === "compiled" && typeof this?.file === "string" && value && typeof value === "object" && Array.isArray(value.parts) && Number.isInteger(value.failed)) return undefined
    if (key === "info" && this && typeof this === "object" && (Array.isArray((this as { features?: unknown }).features) || (this as { op?: unknown }).op === "component")) return undefined
    // Bytes (a STEP file) stand in by their hash: as JSON a 17 MB file is an object of 17 million
    // entries, which held the engine up for 12.8 s over the keys of one `turnery check`.
    if (ArrayBuffer.isView(value)) return `${value.constructor.name}:${value.byteLength}:${createHash("sha256").update(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)).digest("hex")}`
    // The editor can insert optional fields (notably shared parameter notes)
    // in a different order from the parser. Arrays retain their semantic order.
    if (canonical && value && typeof value === "object" && !Array.isArray(value))
      return Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]))
    return value
  })
  return createHash("sha256").update(json).digest("hex")
}
