import * as React from "react"
import { turnery } from "@/desktop/bridge"
import { renderLook } from "@/desktop/look-render"
import { useAssistant } from "@/desktop/assistant-context"
import { AssistantProvider } from "@/desktop/use-assistant"
import { AssistantPanel } from "@/desktop/ui/assistant-panel"
import { BUILD_IDEAS } from "@/studio/chat-ideas"

/**
 * The site's conversation: the desktop window's, on the page's own engine (web-host/web-assistant.ts).
 * A chunk of its own, loaded when the chat is first opened; it stays mounted after that, so a turn goes
 * on while the parameters are in view.
 */
export default function WebChat({ project, part, empty, onBusy }: { project: string | null; part: string | null; empty: boolean; onBusy: (busy: boolean) => void }) {
  // The model sees what it built in the pictures the page draws.
  React.useEffect(() => turnery.onLook(async (req) => renderLook(req)), [])
  return (
    <AssistantProvider project={project} part={part} tab="turnery:web-chat">
      <Busy onBusy={onBusy} />
      <AssistantPanel ideas={empty ? BUILD_IDEAS : undefined} />
    </AssistantProvider>
  )
}

function Busy({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const { busy } = useAssistant()
  React.useEffect(() => {
    onBusy(busy)
    return () => onBusy(false)
  }, [busy, onBusy])
  return null
}
