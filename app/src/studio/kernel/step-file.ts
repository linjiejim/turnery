// STEP files the host hands over (`import`, an assembly's purchased parts): read through the wasm file
// system, and told apart by content.
import { getOC, type AnyShape } from "replicad"
import { own } from "./topo"
import { ta } from "../../lib/agent-lang"
import { InputError } from "./errors"

/** FNV-1a over the bytes, and their length: tells one version of a file from another. */
export function contentHash(bytes: Uint8Array) {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193)
  }
  return `${bytes.length}:${(h >>> 0).toString(16)}`
}

/** A STEP file as a shape, read synchronously through the wasm file system (replicad's importSTEP is async). */
export function readStep(bytes: Uint8Array): AnyShape {
  const oc = getOC()
  const name = `/turnery-import-${Math.random().toString(36).slice(2)}.step`
  oc.FS.writeFile(name, bytes)
  const reader = new oc.STEPControl_Reader()
  try {
    if (!reader.ReadFile(name)) throw new InputError(ta("不是能读的 STEP 文件", "Not a readable STEP file"))
    reader.TransferRoots()
    const raw = reader.OneShape()
    if (raw.IsNull()) {
      raw.delete()
      throw new InputError(ta("STEP 文件里没有形体", "The STEP file has no shapes"))
    }
    return own<AnyShape>(raw)
  } finally {
    reader.delete()
    oc.FS.unlink(name)
  }
}
