import * as React from "react"
import { Box, FolderOpen, PanelLeft, Plug } from "lucide-react"
import { TurneryMark } from "@/components/turnery-mark"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader } from "@/components/ui/dialog"
import { notify } from "@/components/ui/toast"
import { locale, t } from "@/lib/i18n"
import { turnery, inApp } from "../bridge"
import type { ProjectHere, TemplateCard } from "../core/protocol"
import { TemplateLibrary } from "@/components/template-grid"
import { featuredTemplates } from "../core/templates"
import { useAssistant } from "../assistant-context"
import { Home } from "./home"
import { useSpaces } from "./spaces-state"
import { StartComposer, StartConversation } from "./start-chat"
import { useAnswerer } from "./use-answerer"

/** Templates on the welcome page: one row of the featured ones; the rest, and what each one is, are behind the link beside the row's title. */
const SHOWN = 4

/**
 * Nothing open yet: say what to make, with the projects to go on with under it (Home), or, with none at all,
 * the other ways in and the templates. Once something was said, the conversation, until the agent opens a project.
 */
export function Welcome({ onSetup }: { onSetup: () => void }) {
  /** null: not read yet (neither page is shown, so one doesn't flash before the other). */
  const [projects, setProjects] = React.useState<ProjectHere[] | null>(null)
  const [templates, setTemplates] = React.useState<TemplateCard[]>([])
  const [opening, setOpening] = React.useState<string | null>(null)
  const [allTemplates, setAllTemplates] = React.useState(false)
  const spaces = useSpaces()
  const chat = useAssistant()
  const who = useAnswerer(chat)
  /** Looking at the projects while a turn of the conversation still runs. */
  const [away, setAway] = React.useState(false)
  const readProjects = React.useCallback(() => {
    void turnery
      .projects()
      .then(setProjects)
      .catch(() => setProjects((x) => x ?? []))
  }, [])
  // Again when a space changes too: a project of one may have moved, or gone.
  const roots = spaces?.spaces.flatMap((s) => s.projects.map((p) => p.root)).join("\n")
  React.useEffect(readProjects, [readProjects, roots])
  React.useEffect(() => {
    let alive = true
    void turnery
      .templates()
      .then((list) => alive && setTemplates(list))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  const openTemplate = async (x: TemplateCard) => {
    setOpening(x.id)
    try {
      if (await turnery.openTemplate(x.id).catch(() => false)) setAllTemplates(false)
      else notify.error(t("没能打开这个模板", "Couldn’t open this template"))
    } finally {
      setOpening(null)
    }
  }
  if (!inApp)
    return (
      <div className="grid h-full place-items-center p-8 text-body text-muted-foreground">{t("这个页面是 Turnery 桌面版的窗口，要在 Turnery App 里打开。", "This page is the Turnery desktop app’s window. Open it in the Turnery app.")}</div>
    )
  const library = (
    <Dialog open={allTemplates} onOpenChange={setAllTemplates}>
      <DialogContent size="xl">
        <DialogHeader title={t("从模板开始", "Start from a template")} description={t("复制一份成新项目，改参数，或者让 agent 接着改。", "Copies it into a new project: change its parameters, or have your agent take it from there.")} />
        <DialogBody>
          <TemplateLibrary items={templates} onOpen={(x) => void openTemplate(x)} pending={opening} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
  if (chat.messages.length > 0 && !away)
    return (
      <StartConversation
        who={who}
        spaces={spaces?.spaces}
        onLeave={() => {
          readProjects()
          if (chat.busy) setAway(true)
          else chat.newChat()
        }}
      />
    )
  if (chat.messages.length === 0 && away) setAway(false)
  if (!projects) return null
  // The page without projects asks it in its heading.
  const how = t("可以先聊想法，也可以直接说要做的东西和尺寸", "Talk an idea through, or just say what to make and how big")
  const composer = (first: boolean) => <StartComposer who={who} spaces={spaces?.spaces} placeholder={first ? how : t(`想做什么？${how}`, "What do you want to make? Talk an idea through, or just say what and how big")} onBack={() => setAway(false)} />
  if (projects.length || spaces?.spaces.length || spaces?.adds.length)
    return (
      <>
        <Home projects={projects} spaces={spaces} composer={composer(false)} onSetup={onSetup} onTemplates={() => setAllTemplates(true)} onChanged={readProjects} />
        {library}
      </>
    )
  const featured = featuredTemplates(templates)
  const row = (featured.length ? featured : templates).slice(0, SHOWN)
  return (
    <div className="grid h-full place-items-center overflow-y-auto p-8">
      <div className="flex w-full max-w-xl flex-col items-center text-center">
        <TurneryMark className="size-14" />
        <h1 className="mt-5 mb-6 text-heading font-semibold">{t("想做什么？", "What do you want to make?")}</h1>
        <div className="w-full text-left">{composer(true)}</div>
        <div className="mt-4 flex flex-wrap justify-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              if (!(await turnery.openExample().catch(() => false))) notify.error(t("没能打开示例", "Couldn’t open the example"))
            }}
          >
            <Box />
            {t("看一个示例", "See an example")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void turnery.openPart()}>
            <FolderOpen />
            {t("打开…", "Open…")}
          </Button>
          <Button variant="ghost" size="sm" onClick={onSetup}>
            <Plug />
            {t("接入 Agent", "Connect an agent")}
          </Button>
        </div>
        {templates.length > 0 && (
          <section aria-label={t("从模板开始", "Start from a template")} className="mt-8 w-full text-left">
            <div className="flex items-baseline px-2.5 pb-1.5">
              <h2 className="font-sans text-caption text-faint-foreground">{t("从模板开始", "Start from a template")}</h2>
              <button
                type="button"
                onClick={() => setAllTemplates(true)}
                className="ml-auto rounded-sm text-caption text-muted-foreground hover:text-foreground"
              >
                {templates.length > SHOWN ? t(`查看全部 ${templates.length} 个`, `See all ${templates.length}`) : t("全部", "See all")}
              </button>
            </div>
            <TemplateRow items={row} onOpen={(x) => void openTemplate(x)} pending={opening} />
          </section>
        )}
      </div>
      {library}
    </div>
  )
}

/**
 * A few templates as small tiles, plain until pointed at: the welcome page stays quiet, the
 * colours come up under the pointer (or keyboard focus) as a hint that the tile opens. The picture
 * is greyed, flattened and then lifted (in that order, so its white stays white): the parts read as
 * an unpainted model.
 */
function TemplateRow({ items, onOpen, pending }: { items: TemplateCard[]; onOpen: (item: TemplateCard) => void; pending: string | null }) {
  return (
    <ul className="grid grid-cols-4 gap-1">
      {items.map((x) => (
        <li key={x.id} className="min-w-0">
          <button
            type="button"
            title={x.summary[locale]}
            disabled={Boolean(pending)}
            onClick={() => onOpen(x)}
            className="group flex w-full flex-col gap-1.5 rounded-md p-1.5 text-left transition-colors duration-(--duration-fast) hover:bg-accent disabled:opacity-60"
          >
            <span className="block aspect-[4/3] w-full overflow-hidden rounded-sm border bg-scene">
              <img
                src={x.image}
                alt=""
                loading="lazy"
                className="size-full object-contain transition-[filter] duration-(--duration-slow) [filter:grayscale(1)_contrast(0.6)_brightness(1.25)] group-hover:[filter:none] group-focus-visible:[filter:none] motion-reduce:transition-none"
              />
            </span>
            <span className="line-clamp-2 px-0.5 text-caption text-muted-foreground group-hover:text-foreground">{pending === x.id ? t("正在打开…", "Opening…") : x.title[locale]}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** A project is open but none of its files: say where to pick one. */
export function ProjectStart({ name }: { name: string }) {
  return (
    <div className="grid h-full place-items-center p-8">
      <div className="flex max-w-sm flex-col items-center gap-2 text-center">
        <PanelLeft className="size-6 text-faint-foreground" />
        <p className="text-body font-medium">{name}</p>
        <p className="text-small text-muted-foreground">{t("从左栏选一个装配或零件打开，或者让 agent 在这个项目里建模。", "Open an assembly or part from the left panel, or have an agent model in this project.")}</p>
      </div>
    </div>
  )
}
