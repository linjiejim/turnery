// Temporary projects (#219): what can be done with one, on its card on the start page and in the title bar
// while it is open.
import * as React from "react"
import { ChevronDown } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { useAssistant } from "../assistant-context"
import { turnery } from "../bridge"
import type { SpaceHere } from "../core/protocol"
import { useSpaces } from "./spaces-state"
import { useTemporary, writable } from "./temporary-state"

/** The menu's rows for a temporary project. */
export function TemporaryItems({ root, name, open, spaces, actions }: { root: string; name: string; open: boolean; spaces: SpaceHere[]; actions: ReturnType<typeof useTemporary> }) {
  return (
    <>
      <DropdownMenuItem onSelect={() => void actions.keep(root, name)}>{t("保留", "Keep")}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => actions.move(root)}>{t("移到文件夹…", "Move to a folder…")}</DropdownMenuItem>
      {spaces.map((s) => (
        <DropdownMenuItem key={s.id} onSelect={() => actions.toSpace(root, s, open)}>
          {t(`移到空间「${s.name}」`, `Move to the space “${s.name}”`)}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem tone="danger" onSelect={() => void actions.trash(root, name)}>
        {t("放进废纸篓…", "Move to Trash…")}
      </DropdownMenuItem>
    </>
  )
}

/** 「临时」 beside the open project's name, with what to do about it; nothing for any other project. */
export function TemporaryChip({ root, name, className }: { root: string; name: string; className?: string }) {
  const [marked, setMarked] = React.useState<string | null>(null)
  const read = React.useCallback(() => {
    void turnery.temporary?.is(root).then((yes) => setMarked(yes ? root : null)).catch(() => {})
  }, [root])
  // The mark comes a moment after the project opens (the agent's call has to be over).
  const { busy } = useAssistant()
  React.useEffect(() => {
    read()
    const again = setTimeout(read, 1500)
    return () => clearTimeout(again)
  }, [read, busy])
  const actions = useTemporary(read)
  const spaces = writable(useSpaces()?.spaces)
  return (
    <>
      {marked === root && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" title={t("临时项目：保留、移走或放进废纸篓", "Temporary project: keep it, move it, or put it in the Trash")} className={cn("flex shrink-0 items-center gap-0.5 rounded-sm bg-muted px-1.5 text-caption text-muted-foreground hover:text-foreground", className)}>
              {t("临时", "Temporary")}
              <ChevronDown className="size-3" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <TemporaryItems root={root} name={name} open spaces={spaces} actions={actions} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {actions.element}
    </>
  )
}
