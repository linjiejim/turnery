import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { turnery } from "../bridge"

/** Run a command as the person; a refusal is told in a toast. */
export async function ask(command: string, input: Record<string, unknown>) {
  const r = await turnery.call(command, input)
  if (!r.ok) notify.error(r.text.replace(/^✗ /, ""))
  return r
}

/**
 * Put a version back (all of it, or one file). The engine's answer is written for the agent (version ids,
 * file paths), so the toast says it in the window's own words.
 */
export async function restoreVersion(id: string, only?: string) {
  const r = await ask("restore_version", only ? { version: id, path: only } : { version: id })
  if (!r.ok) return
  const same = /^(现在就是版本|The project already is as version)/.test(r.text)
  notify.success(same ? t("现在就是这一版，没有改动", "Already at this version; nothing changed") : only ? t("已恢复当前文件", "Open file restored") : t("已恢复这一版", "Version restored"))
}
