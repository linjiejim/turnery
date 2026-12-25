// Keeping, moving and throwing away a temporary project (#219), for its card and the title bar (temporary.tsx).
import { useConfirm } from "@/components/ui/confirm-dialog"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { useAssistant } from "../assistant-context"
import { turnery } from "../bridge"
import type { SpaceHere } from "../core/protocol"

/** The spaces a project can be put in. */
export const writable = (spaces: SpaceHere[] | undefined) => (spaces ?? []).filter((s) => !s.readOnly && !s.missing)

type Said = { ok: boolean; text: string; root?: string } | null

/** Keep, move or throw away a temporary project. `open`: this window shows it. `onDone`: something about it changed. */
export function useTemporary(onDone: () => void) {
  const { confirm, element } = useConfirm()
  const { whileMoving } = useAssistant()
  const say = (r: Said) => {
    if (r?.ok) notify.success(r.text)
    else if (r) notify.error(r.text)
    onDone()
  }
  const failed = (e: unknown) => say({ ok: false, text: e instanceof Error ? e.message : String(e) })
  return {
    element,
    keep: async (root: string, name: string) => {
      await turnery.temporary?.keep(root)
      say({ ok: true, text: t(`「${name}」已保留，在本机的项目里`, `“${name}” is kept, among this computer’s projects`) })
    },
    move: (root: string) => void whileMoving(root, async () => (await turnery.temporary?.move(root)) ?? null).then(say, failed),
    toSpace: (root: string, space: SpaceHere, open: boolean) =>
      void whileMoving(root, async (): Promise<Said> => (open ? await turnery.spaces!.upload(space.id) : await turnery.spaces!.uploadMany(space.id, [root]))).then(say, failed),
    trash: async (root: string, name: string) => {
      const go = await confirm({ title: t(`把「${name}」放进废纸篓？`, `Put “${name}” in the Trash?`), description: t("整个项目文件夹都会放进去，想要时可以从废纸篓里拿回来。", "The whole project folder goes there; you can take it back out of the Trash."), confirmLabel: t("放进废纸篓", "Move to Trash"), tone: "danger" })
      if (go) await turnery.temporary?.trash(root).then(say, failed)
    },
  }
}
