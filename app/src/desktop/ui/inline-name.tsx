import { useRef, useState } from "react"
import { Input } from "@/components/ui/input"

/** A name being edited in place: Enter keeps it (the row stays open when it wasn't taken), Esc leaves it. */
export function InlineName({ value, label, onDone, onCancel }: { value: string; label: string; onDone: (name: string) => Promise<boolean>; onCancel: () => void }) {
  const [draft, setDraft] = useState(value)
  const [busy, setBusy] = useState(false)
  const settled = useRef(false)
  const commit = async () => {
    if (settled.current || busy) return
    const name = draft.trim()
    if (!name) return onCancel()
    setBusy(true)
    const ok = await onDone(name)
    setBusy(false)
    if (ok) settled.current = true
  }
  return (
    <Input
      autoFocus
      aria-label={label}
      value={draft}
      disabled={busy}
      maxLength={60}
      className="mx-1 h-7 min-w-0 flex-1 text-small"
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (!settled.current && !busy) {
          settled.current = true
          onCancel()
        }
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === "Enter") {
          e.preventDefault()
          void commit()
        } else if (e.key === "Escape") {
          e.preventDefault()
          e.stopPropagation()
          settled.current = true
          onCancel()
        }
      }}
    />
  )
}
