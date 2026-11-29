"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { cn } from "@/lib/utils"

/*
 * The navigation drawer from the left: AppShell's sidebar on phones, on its
 * own, for pages whose navigation sits beside a top bar instead of in an
 * AppShell (a course's contents). Same look: sunken, min(80vw, 300) wide,
 * slides in from the left over a scrim; Esc, the scrim or choosing a link
 * closes it. The owner closes it on navigation.
 */
export function NavDrawer({
  open,
  onOpenChange,
  title,
  header,
  footer,
  className,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Accessible name of the drawer. */
  title: string
  /** The 48px row at the top (brand, or the drawer's own title). */
  header?: React.ReactNode
  footer?: React.ReactNode
  /** Breakpoint classes that hide it where the page shows the navigation itself (e.g. "lg:hidden"). */
  className?: string
  children: React.ReactNode
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-slot="scrim" className={cn("fixed inset-0 z-50 bg-scrim data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out", className)} />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex w-[min(80vw,300px)] flex-col bg-sunken shadow-overlay outline-none",
            "data-[state=open]:animate-slide-in-left data-[state=closed]:animate-fade-out",
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          {header && <div className="flex h-12 shrink-0 items-center gap-2 px-3">{header}</div>}
          <nav aria-label={title} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {children}
          </nav>
          {footer && <div className="shrink-0 border-t p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
