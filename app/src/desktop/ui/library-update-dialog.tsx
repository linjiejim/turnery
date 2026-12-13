import { useEffect, useState } from "react"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { turnery } from "../bridge"
import type { LibraryChanges } from "../core/library"

/** The new look the engine sends back when it turned an update down because things changed since the look. */
function staleOf(text: string): (LibraryChanges & { stale: string }) | null {
  try {
    const v = JSON.parse(text) as Partial<LibraryChanges>
    return v.stale && Array.isArray(v.lines) ? (v as LibraryChanges & { stale: string }) : null
  } catch {
    return null
  }
}

/**
 * A component copied from the library has a newer version there: what would change first, then the copy in
 * lib/ is overwritten. Changes made to the copy in the project are warned about, since they go.
 */
export function LibraryUpdateDialog({ assembly, file, name, onClose }: { assembly: string; file: string; name: string; onClose: () => void }) {
  const [changes, setChanges] = useState<LibraryChanges | null>(null)
  useEffect(() => {
    let alive = true
    void turnery.call("library_update", { file }, assembly).then((r) => {
      if (!alive) return
      if (!r.ok) {
        notify.error(r.text.replace(/^✗ /, ""))
        return onClose()
      }
      const look = JSON.parse(r.text) as LibraryChanges
      // Nothing to confirm when it can't be updated at all: only why, and what to do instead.
      if (look.blocked) {
        notify.error(look.blocked)
        return onClose()
      }
      setChanges(look)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assembly, file])

  if (!changes) return null
  const lines = changes.lines.slice(0, 12)
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(`更新「${name}」`, `Update “${name}”`)}
      confirmLabel={t("更新", "Update")}
      description={
        <span className="block space-y-2 text-left">
          {changes.blocked && <span className="block text-foreground">{changes.blocked}</span>}
          {changes.modified && <span className="block text-foreground">{t("更新会覆盖你在项目里对它的修改。", "Updating overwrites the changes you made to it in the project.")}</span>}
          <span className="block">{changes.same ? t("库里的版本和项目里的一样。", "The library’s version is the same as the project’s.") : t(`库里的「${changes.title}」和项目里 ${changes.dir} 的差别：`, `How “${changes.title}” in the library differs from ${changes.dir} in the project:`)}</span>
          {lines.length > 0 && (
            <span className="block">
              {lines.map((l, i) => (
                <span key={i} className="block">
                  · {l}
                </span>
              ))}
              {changes.lines.length > lines.length && <span className="block">{t(`…还有 ${changes.lines.length - lines.length} 处`, `… ${changes.lines.length - lines.length} more`)}</span>}
            </span>
          )}
        </span>
      }
      onConfirm={async () => {
        const r = await turnery.call("library_update", { file, apply: true, token: changes.token }, assembly)
        if (!r.ok) {
          // Turned down because the library or the copy changed since it was shown: the new differences are shown, to confirm again.
          const again = staleOf(r.text)
          if (again) {
            setChanges(again)
            throw new Error(again.stale)
          }
          throw new Error(r.text.replace(/^✗ /, ""))
        }
        notify.success(r.text)
      }}
    />
  )
}
