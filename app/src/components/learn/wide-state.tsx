import type * as React from "react"
import { SidebarToggle } from "jim-learn/kit/shell"

/**
 * A lesson or teardown that is still loading, doesn't exist or didn't load. These are the shell's wide pages,
 * which have no shell bar of their own, so the state keeps the page's bar with the sidebar toggle in it: the
 * way to the contents is there before the page is (on a phone the toggle opens the drawer).
 */
export function WideState({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <SidebarToggle />
      </div>
      <div className="grid min-h-0 flex-1 place-items-center">{children}</div>
    </div>
  )
}
