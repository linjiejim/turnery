import * as React from "react"
import { Code, History, MessageSquare, PanelRightClose, PanelRightOpen, SlidersHorizontal, Sparkles, SquareMousePointer } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { IconButton } from "@/components/ui/button"
import { ResizeHandle } from "@/components/ui/resize-handle"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip } from "@/components/ui/tooltip"
import { RIGHT, RAIL } from "../panels"
import { useAssistant } from "../use-assistant"

export type PanelTab = "chat" | "details" | "notes" | "params" | "activity" | "code"

const TABS: { value: PanelTab; label: string; icon: React.ReactNode }[] = [
  { value: "chat", label: t("对话", "Chat"), icon: <Sparkles /> },
  { value: "details", label: t("详情", "Details"), icon: <SquareMousePointer /> },
  { value: "notes", label: t("备注", "Notes"), icon: <MessageSquare /> },
  { value: "params", label: t("参数", "Parameters"), icon: <SlidersHorizontal /> },
  { value: "activity", label: t("动态", "Activity"), icon: <History /> },
  { value: "code", label: t("代码", "Code"), icon: <Code /> },
]

/** The chat tab spins while a turn runs, so it shows from the other tabs too. */
function ChatBusy() {
  return useAssistant().busy ? <Spinner className="size-3" /> : null
}

/**
 * The right panel: the conversation first, then the selected step's or part's details, the notes,
 * parameters, activity and code. Its left edge drags it wider; closed, it is a rail of its tabs'
 * icons (notes and failing checks as badges) and a click on one opens the panel there. Without an
 * open file only the conversation is there.
 */
export function RightPanel({
  open,
  width,
  onWidth,
  onOpen,
  tab,
  onTab,
  details,
  openNotes,
  checksFailing,
  slot,
  children,
}: {
  open: boolean
  width: number
  /** `save: false` while the edge is being dragged. */
  onWidth: (w: number, save?: boolean) => void
  onOpen: (open: boolean) => void
  tab: PanelTab
  onTab: (t: PanelTab) => void
  /** A step or part is selected: its details are a tab. */
  details: boolean
  openNotes: number
  checksFailing: number
  /** Where the details go (the timeline renders them there). */
  slot: (el: HTMLDivElement | null) => void
  /** The tabs' contents; the file's tabs are left out when no file is open. */
  children: { chat: React.ReactNode } & Partial<Record<Exclude<PanelTab, "details" | "chat">, React.ReactNode>>
}) {
  const tabs = TABS.filter((t) => (t.value === "details" ? details : t.value === "chat" || children[t.value as keyof typeof children] !== undefined))
  const tabIcon = ({ value, icon }: (typeof TABS)[number]) => (
    <>
      {icon}
      {value === "chat" && (
        <span className="absolute top-0 right-0 rounded-full bg-background">
          <ChatBusy />
        </span>
      )}
      {value === "notes" && openNotes > 0 && (
        <span className="absolute top-0 right-0 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-caption leading-none font-semibold text-primary-foreground tabular">
          {openNotes > 9 ? "9+" : openNotes}
        </span>
      )}
      {value === "params" && checksFailing > 0 && (
        <span className="absolute top-0 right-0 grid size-3.5 place-items-center rounded-full bg-warning-subtle text-caption leading-none font-semibold text-warning">!</span>
      )}
    </>
  )
  const label = (item: (typeof TABS)[number]) => {
    if (item.value === "notes" && openNotes) return t(`备注（${openNotes} 条待处理）`, `Notes (${openNotes} open)`)
    if (item.value === "params" && checksFailing) return t(`参数（${checksFailing} 项未通过）`, `Parameters (${checksFailing} failed)`)
    return item.label
  }
  if (!open)
    return (
      <nav aria-label={t("右栏（已收起）", "Right panel (hidden)")} className="flex shrink-0 flex-col items-center gap-1 border-l pb-2" style={{ width: RAIL }}>
        {/* The top of the window, level with the title bar: it drags the window too. */}
        <div className="mb-1 flex h-12 w-full shrink-0 items-center justify-center border-b select-none [-webkit-app-region:drag]">
          <IconButton label={t("展开右栏（⌥⌘B）", "Show right panel (⌥⌘B)")} size="icon-sm" className="[-webkit-app-region:no-drag]" onClick={() => onOpen(true)}>
            <PanelRightOpen />
          </IconButton>
        </div>
        {tabs.map((item) => (
          <IconButton
            key={item.value}
            label={label(item)}
            tooltipSide="left"
            size="icon-sm"
            className={cn("relative", tab === item.value && "bg-selected text-primary")}
            onClick={() => {
              onTab(item.value)
              onOpen(true)
            }}
          >
            {tabIcon(item)}
          </IconButton>
        ))}
      </nav>
    )
  return (
    <Tabs value={tab} onValueChange={(v) => onTab(v as PanelTab)} className="relative flex shrink-0 flex-col border-l" style={{ width }}>
      <ResizeHandle
        side="left"
        label={t("调整右栏宽度", "Resize right panel")}
        value={width}
        min={RIGHT.min}
        max={RIGHT.max}
        defaultValue={RIGHT.initial}
        onValueChange={(w) => onWidth(w, false)}
        onValueCommit={(w) => onWidth(w)}
      />
      {/* The top of the window, level with the title bar: the tabs, and room to drag the window by. */}
      <div className="flex h-12 shrink-0 items-center gap-1 border-b px-1.5 select-none [-webkit-app-region:drag]">
        <TabsList aria-label={t("右栏", "Right panel")} className="min-w-0 border-b-0 [-webkit-app-region:no-drag] [&>div]:gap-0.5">
          {tabs.map((item) => (
            <Tooltip key={item.value} content={label(item)} side="bottom">
              <TabsTrigger
                value={item.value}
                aria-label={label(item)}
                className="mb-0 h-8 w-9 min-w-0 shrink justify-center rounded-md hover:bg-accent after:hidden focus-visible:-outline-offset-2 aria-selected:bg-selected aria-selected:text-primary"
              >
                {tabIcon(item)}
              </TabsTrigger>
            </Tooltip>
          ))}
        </TabsList>
        <IconButton label={t("收起右栏（⌥⌘B）", "Hide right panel (⌥⌘B)")} size="icon-sm" className="ml-auto self-center [-webkit-app-region:no-drag]" onClick={() => onOpen(false)}>
          <PanelRightClose />
        </IconButton>
      </div>
      <TabsContent value="chat" className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
        {children.chat}
      </TabsContent>
      {details && (
        <TabsContent value="details" className="relative min-h-0 flex-1">
          <div ref={slot} className="absolute inset-0" />
        </TabsContent>
      )}
      {children.notes !== undefined && (
        <TabsContent value="notes" className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          {children.notes}
        </TabsContent>
      )}
      {children.params !== undefined && (
        <TabsContent value="params" className="min-h-0 flex-1 overflow-y-auto">
          {children.params}
        </TabsContent>
      )}
      {children.activity !== undefined && (
        <TabsContent value="activity" className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          {children.activity}
        </TabsContent>
      )}
      {children.code !== undefined && (
        <TabsContent value="code" className="min-h-0 flex-1 overflow-y-auto">
          {children.code}
        </TabsContent>
      )}
    </Tabs>
  )
}
