import { notify } from "@/components/ui/toast"
import { turnery } from "../bridge"

/** Run a command as the person; a refusal is told in a toast. */
export async function ask(command: string, input: Record<string, unknown>) {
  const r = await turnery.call(command, input)
  if (!r.ok) notify.error(r.text.replace(/^✗ /, ""))
  return r
}

/** Put a version back (all of it, or one file); the first line of the answer tells what came back. */
export async function restoreVersion(id: string, only?: string) {
  const r = await ask("restore_version", only ? { version: id, path: only } : { version: id })
  if (r.ok) notify.success(r.text.split("\n")[0])
}
