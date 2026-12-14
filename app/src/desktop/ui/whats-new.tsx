import * as React from "react"
import { parseChangelog } from "@/lib/changelog"
import { isEn } from "@/lib/i18n"
import { s } from "@/lib/strings"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { ReleaseNotes, useReleaseNotes } from "@/components/ui/release-notes"
import changelogEn from "../../../../desktop/CHANGELOG.md?raw"
import changelogZh from "../../../../desktop/CHANGELOG.zh-CN.md?raw"
import { turnery } from "../bridge"

/** The full history, beyond what the changelog in the app has. */
const RELEASES_URL = "https://github.com/linjiejim/turnery/releases"

// The notes this build was made with, in the window's language (fixed for the life of the page).
const releases = parseChangelog(isEn ? changelogEn : changelogZh)

/**
 * After an update, once: 「已更新到 0.14.0 · 查看更新内容」, and the dialog with every version since the one
 * last opened. A first install says nothing. Turnery → 查看更新内容… opens it with every version. The desktop
 * window only: the website has no versions.
 */
export function WhatsNew() {
  const notes = useReleaseNotes({ version: turnery.version, releases, storageKey: "turnery:release-notes:seen" })
  const { openAll } = notes
  const openRef = React.useRef(openAll)
  React.useEffect(() => {
    openRef.current = openAll
  })
  React.useEffect(() => turnery.onMenu((action) => action === "whats-new" && openRef.current()), [])
  return (
    <Dialog open={notes.dialog.open} onOpenChange={notes.dialog.onOpenChange}>
      <DialogContent size="lg" fixed className="sm:max-w-3xl">
        <DialogHeader title={s().whatsNew} />
        <DialogBody>
          <ReleaseNotes releases={notes.dialog.releases} />
        </DialogBody>
        <DialogFooter className="justify-start border-t pt-3 pb-4">
          <Button variant="link" size="sm" asChild>
            <a href={RELEASES_URL} target="_blank" rel="noopener">{s().allReleaseNotes}</a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
