// The open conversation, for whoever shows or steers it. Apart from use-assistant.ts, which holds it and
// brings the AI SDK along: the website's workbench loads that only when its chat is opened.
import * as React from "react"
import type { Assistant } from "./use-assistant"

export const AssistantContext = React.createContext<Assistant | null>(null)

export function useAssistant(): Assistant {
  const a = React.useContext(AssistantContext)
  if (!a) throw new Error("useAssistant outside AssistantProvider")
  return a
}
