// Who answers in the chat (the built-in assistant with the model chosen, or an outside agent), whether it can,
// and putting pictures into the message: the same for the chat panel and the start page.
import * as React from "react"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { MAX_IMAGES, pictureFiles, readPicture, refusedWords } from "../attach"
import { turnery } from "../bridge"
import { presetSees, type AgentsState, type ModelSettings } from "../core/protocol"
import type { Assistant } from "../use-assistant"

export type Answerer = ReturnType<typeof useAnswerer>

export function useAnswerer(chat: Assistant) {
  const [settings, setSettings] = React.useState<ModelSettings | null>(null)
  const [agents, setAgents] = React.useState<AgentsState | null>(null)
  /** Who answers, known at once (the full state waits for the agent's check, which takes seconds). */
  const [use, setUse] = React.useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  React.useEffect(() => {
    void turnery.models().then(setSettings)
    void turnery.agentUse?.().then(setUse)
    void turnery.agents().then(setAgents)
    // Changed in another window too: a send goes to whoever answers now, so this window shows that.
    const offAgents = turnery.onAgentsChanged(setAgents)
    const offModels = turnery.onModelsChanged?.(() => void turnery.models().then(setSettings))
    return () => {
      offAgents()
      offModels?.()
    }
  }, [])

  const current = settings?.presets.find((p) => p.id === settings.current)
  /** The outside agent answering instead of the built-in assistant (null: the built-in one). */
  const agent = agents && agents.use !== "builtin" ? (agents.agents.find((a) => a.id === agents.use) ?? null) : null
  const usable = agent ? !agent.problem : Boolean(current && (current.keyless || current.hasKey) && (current.model || current.defaultModel))
  /** It is known whether `usable` holds. */
  const known = Boolean(settings) && (Boolean(agents) || use === "builtin")
  /** Not usable, known for sure, and nothing said yet: the empty chat's button is the way to settings. */
  const setupFirst = !usable && known && chat.messages.length === 0
  /** Until it's known that an outside agent answers and how it is, no name: not the built-in model's for a second, then Codex. */
  const name =
    !agents && use !== "builtin"
      ? null
      : agent
        ? agent.problem
          ? t(`${agent.name} · 还不能用`, `${agent.name} · not ready`)
          : agent.name
        : current
          ? `${current.name} · ${current.model || current.defaultModel || t("还没填模型名", "No model name yet")}`
          : t("配置模型", "Set up model")
  /** Why pictures can't go with a message now (null: they can). */
  const noPictures = !usable
    ? agent
      ? t(`先把 ${agent.name} 装好、登录`, `Install and sign in to ${agent.name} first`)
      : t("先配置模型", "Set up a model first")
    : !agent && current && !presetSees(current)
      ? t("这个模型看不了图：在模型设置里打开「这个模型能看图」", "This model can’t see images: turn on “This model can see images” in the model settings")
      : null
  /** Pictures dropped, pasted or picked: the ones that fit go into the input, the rest are named. */
  const attach = async (files: File[]) => {
    if (noPictures) return void notify.warning(noPictures)
    const { images, others } = pictureFiles(files)
    const take = images.slice(0, Math.max(0, MAX_IMAGES - chat.images.length))
    const refused = refusedWords(others, images.length - take.length)
    if (refused) notify.warning(refused)
    const read = await Promise.allSettled(take.map(readPicture))
    const ok = read.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
    if (ok.length < take.length) notify.error(t("有图片没能读出来", "Some pictures couldn’t be read"))
    if (ok.length) chat.setImages((cur) => [...cur, ...ok].slice(0, MAX_IMAGES))
  }
  return {
    agent,
    name,
    usable,
    known,
    setupFirst,
    noPictures,
    attach,
    /** The provider that can be signed in to instead of pasting a key, while there is no key. */
    signIn: agent ? undefined : settings?.presets.find((p) => p.signIn && !p.hasKey)?.id,
    settingsOpen,
    setSettingsOpen,
    openSettings: () => setSettingsOpen(true),
    setSettings,
    setAgents,
  }
}
