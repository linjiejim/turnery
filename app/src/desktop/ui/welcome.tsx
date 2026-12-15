import * as React from "react"
import { Box, Cloud, Folder, FolderOpen, FolderPlus, PanelLeft, Plug } from "lucide-react"
import { TurneryMark } from "@/components/turnery-mark"
import { Hint } from "@/components/hint"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogHeader } from "@/components/ui/dialog"
import { notify } from "@/components/ui/toast"
import { locale, t } from "@/lib/i18n"
import { turnery, inApp } from "../bridge"
import type { RecentProject, TemplateCard } from "../core/protocol"
import { TemplateLibrary } from "@/components/template-grid"
import { featuredTemplates } from "../core/templates"
import { openSpaces, useSpaces } from "./spaces-state"

/** Templates on the welcome page: one row of the featured ones; the rest, and what each one is, are behind 「查看全部」. */
const SHOWN = 4

/** Nothing open yet: the mark, one line, the three ways in, the projects opened lately, and the templates. */
export function Welcome({ onSetup }: { onSetup: () => void }) {
  const [recent, setRecent] = React.useState<RecentProject[]>([])
  const [templates, setTemplates] = React.useState<TemplateCard[]>([])
  const [opening, setOpening] = React.useState<string | null>(null)
  const [allTemplates, setAllTemplates] = React.useState(false)
  const shared = useSpaces()?.spaces.filter((s) => s.projects.length) ?? []
  // A project of a space is listed with its space, not again among the recent ones.
  const inSpace = new Set(shared.flatMap((s) => s.projects.map((p) => p.root)))
  const recentHere = recent.filter((p) => !inSpace.has(p.root))
  React.useEffect(() => {
    let alive = true
    void turnery.recentProjects().then((list) => alive && setRecent(list))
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
  const home = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~")
  const featured = featuredTemplates(templates)
  const row = (featured.length ? featured : templates).slice(0, SHOWN)
  return (
    <div className="grid h-full place-items-center overflow-y-auto p-8">
      <div className="flex w-full max-w-md flex-col items-center text-center">
        <TurneryMark className="size-14" />
        <h1 className="mt-5 flex items-center gap-1.5 text-heading font-semibold">
          {t("让本机的 agent 来建模", "Let your local agent do the modeling")}
          <Hint
            label={t("怎么开始", "How to start")}
            align="center"
            tips={[
              t("点「接入 Agent」，把一条命令复制到终端运行一次。", "Click “Connect an agent” and run the one command in a terminal."),
              t("然后对 agent 说要建什么，它会在这里一步步建出来。", "Then tell the agent what to build; it builds it here step by step."),
              t("你在这里看每一步、拖参数，在面上给它留备注。", "Here you watch each step, drag parameters and leave it notes on faces."),
              t("零件和装配都是 JSON 文件，可以放进 git。", "Parts and assemblies are JSON files, so they can go in git."),
            ]}
          />
        </h1>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={onSetup}>
            <Plug />
            {t("接入 Agent", "Connect an agent")}
          </Button>
          <Button onClick={() => void turnery.newProject()}>
            <FolderPlus />
            {t("新建项目", "New project")}
          </Button>
          <Button variant="ghost" onClick={() => void turnery.openPart()}>
            <FolderOpen />
            {t("打开…", "Open…")}
          </Button>
        </div>
        <div className="mt-5 flex flex-col items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              if (!(await turnery.openExample().catch(() => false))) notify.error(t("没能打开示例", "Couldn’t open the example"))
            }}
          >
            <Box />
            {t("先看一个示例：传感器外壳", "See an example first: sensor enclosure")}
          </Button>
          <p className="text-caption text-faint-foreground">{t("不用接 agent。打开后在「参数」里把 t 改成 3：壁变厚，「壁厚 2」这项核对变红。", "No agent needed. Open it and change t to 3 under Parameters: the walls get thicker and the wall-thickness check turns red.")}</p>
        </div>
        {recentHere.length > 0 && (
          <section aria-label={t("最近的项目", "Recent projects")} className="mt-10 w-full text-left">
            <h2 className="font-sans px-2.5 pb-1.5 text-caption text-faint-foreground">{t("最近的项目", "Recent projects")}</h2>
            <ul className="flex flex-col">
              {recentHere.map((p) => (
                <li key={p.root}>
                  <button
                    type="button"
                    title={p.root}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={async () => {
                      if (!(await turnery.openProjectAt(p.root).catch(() => false))) notify.error(t(`打不开 ${p.name}`, `Couldn’t open ${p.name}`))
                    }}
                  >
                    <Folder className="size-4 shrink-0 text-faint-foreground" />
                    <span className="max-w-[60%] shrink-0 truncate text-body">{p.name}</span>
                    <span className="min-w-0 flex-1 truncate text-right text-caption text-faint-foreground">{home(p.root)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {shared.length > 0 && (
          <section aria-label={t("共享空间", "Shared spaces")} className="mt-8 w-full text-left">
            <div className="flex items-baseline px-2.5 pb-1.5">
              <h2 className="font-sans text-caption text-faint-foreground">{t("共享空间", "Shared spaces")}</h2>
              <button
                type="button"
                onClick={() => openSpaces()}
                className="ml-auto rounded-sm text-caption text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("管理", "Manage")}
              </button>
            </div>
            <ul className="flex flex-col">
              {shared.flatMap((s) =>
                s.projects.map((p) => (
                  <li key={p.root}>
                    <button
                      type="button"
                      title={`${s.id}/${p.name}`}
                      className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={async () => {
                        if (!(await turnery.openProjectAt(p.root).catch(() => false))) notify.error(t(`打不开 ${p.name}`, `Couldn’t open ${p.name}`))
                      }}
                    >
                      <Cloud className="size-4 shrink-0 text-faint-foreground" />
                      <span className="max-w-[60%] shrink-0 truncate text-body">{p.name}</span>
                      <span className="min-w-0 flex-1 truncate text-right text-caption text-faint-foreground">{s.name}</span>
                    </button>
                  </li>
                )),
              )}
            </ul>
          </section>
        )}
        {templates.length > 0 && (
          <section aria-label={t("从模板开始", "Start from a template")} className="mt-8 w-full text-left">
            <div className="flex items-baseline px-2.5 pb-1.5">
              <h2 className="font-sans text-caption text-faint-foreground">{t("从模板开始", "Start from a template")}</h2>
              <button
                type="button"
                onClick={() => setAllTemplates(true)}
                className="ml-auto rounded-sm text-caption text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {templates.length > SHOWN ? t(`查看全部 ${templates.length} 个`, `See all ${templates.length}`) : t("查看介绍", "What they are")}
              </button>
            </div>
            <TemplateRow items={row} onOpen={(x) => void openTemplate(x)} pending={opening} />
          </section>
        )}
      </div>
      <Dialog open={allTemplates} onOpenChange={setAllTemplates}>
        <DialogContent size="xl">
          <DialogHeader title={t("从模板开始", "Start from a template")} description={t("复制一份成新项目，改参数，或者让 agent 接着改。", "Copies it into a new project: change its parameters, or have your agent take it from there.")} />
          <DialogBody>
            <TemplateLibrary items={templates} onOpen={(x) => void openTemplate(x)} pending={opening} />
          </DialogBody>
        </DialogContent>
      </Dialog>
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
            className="group flex w-full flex-col gap-1.5 rounded-md p-1.5 text-left outline-none transition-colors duration-(--duration-fast) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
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
