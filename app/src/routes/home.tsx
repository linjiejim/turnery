import * as React from "react"
import { Link } from "react-router"
import { ArrowRight, Box, Download, FileText, Layers, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LESSONS } from "@/content/lessons"
import { OPS } from "@/content/ops"
import { CARDS } from "@/content/cards"
import { TurneryMark } from "@/components/turnery-mark"
import { HomeHeader } from "@/components/home-header"
import { useContinue } from "@/lib/progress"
import { useModelIndex } from "@/lib/use-async"
import { cn } from "@/lib/utils"
import { byLocale, isEn, t } from "@/lib/i18n"
import { learnPath } from "@/lib/learn-paths"
import { ELECTIVES, MAIN_LINE, stageItems } from "@/content/toc"

// The 3D comes with three.js in a chunk of its own: the text shows first.
const HeroBuild = React.lazy(() => import("./home-3d").then((m) => ({ default: m.HeroBuild })))

/** The product's front page, outside the kit shell around every other page (components/learn/learn-shell.tsx). */
export function HomePage() {
  return (
    <div className="min-h-dvh">
      <HomeHeader />
      <Home />
    </div>
  )
}

function Home() {
  return (
    <main>
      <section className="relative overflow-hidden border-b">
        <div className="bg-blueprint pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden />
        <div className="relative mx-auto grid max-w-[1200px] grid-cols-[1fr_1.15fr] items-center gap-10 px-6 pb-16 pt-12 max-lg:grid-cols-1 max-sm:px-4">
          <div>
            <div className="font-mono text-small text-primary">{t("Turnery / 给 agent 用的开源 CAD", "Turnery / Open-source CAD for your coding agent")}</div>
            <h1 className="mt-3 text-hero font-semibold tracking-tight">
              {byLocale(
                <>
                  agent 来建，内核来核对
                  <br />
                  你来定方向
                </>,
                <>
                  Your agent builds.
                  <br />
                  The kernel checks.
                  <br />
                  You steer.
                </>,
              )}
            </h1>
            <p className="mt-4 max-w-[34em] text-reading text-muted-foreground">
              {t(
                "一句话说要什么零件，Claude Code、Codex 一步一步把它建出来。你给的每个尺寸都会量一遍，哪里不对，就点那个面说一句。",
                "Say what part you need, and Claude Code or Codex builds it step by step. Every size you gave is measured on the result. Something off? Click that face and say so.",
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {/* A finished model to take apart, not an empty page: replay it, change a number, watch the checks. */}
              <Button asChild variant="primary" size="lg">
                <Link to={TRY_MODEL}>
                  {t("在浏览器里试", "Try it in your browser")}
                  <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg">
                <Link to="/desktop">
                  <Download />
                  {t("下载桌面版", "Get the desktop app")}
                </Link>
              </Button>
            </div>
            <p className="mt-3 text-small text-faint-foreground">{t("网页不用注册。桌面版支持 macOS，MIT 开源。", "No sign-up in the browser. The desktop app is for macOS. MIT licensed.")}</p>
          </div>
          <React.Suspense fallback={<div className="aspect-[5/4] rounded-xl border bg-scene" aria-hidden />}>
            <HeroBuild />
          </React.Suspense>
        </div>
      </section>

      <section className="border-b">
        <div className="mx-auto max-w-[1200px] px-6 py-12 max-sm:px-4">
          <h2 className="text-title-lg font-semibold">{t("和 agent 一起做零件，难在说清楚和信得过", "The hard part is pointing at things, and trusting the numbers")}</h2>
          <ul className="mt-6 grid grid-cols-2 gap-4 max-md:grid-cols-1">
            {DIFFERENCES.map((d) => (
              <li key={d.shot} className="flex flex-col">
                <Shot file={d.shot} className="aspect-[16/10]" />
                <h3 className="mt-4 text-heading font-semibold">{d.title}</h3>
                <p className="mt-1 text-body text-muted-foreground">{d.text}</p>
              </li>
            ))}
          </ul>
          <ul className="mt-10 grid grid-cols-2 gap-4 max-md:grid-cols-1">
            {ALSO.map((d) => (
              <li key={d.title} className="flex gap-4 rounded-lg border p-5">
                <span className="mt-0.5 text-primary [&_svg]:size-5">{d.icon}</span>
                <div>
                  <h3 className="text-heading font-semibold">{d.title}</h3>
                  <p className="mt-1 text-body text-muted-foreground">{d.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Course />

      <section className="bg-sunken">
        <div className="mx-auto flex max-w-[1200px] items-center gap-8 px-6 py-12 max-md:flex-col max-md:items-start max-sm:px-4">
          <TurneryMark className="size-14 shrink-0" />
          <div className="flex-1">
            <h2 className="text-title-lg font-semibold">{t("接上你的 agent，从一句话开始", "Connect your agent and start with a sentence")}</h2>
            <p className="mt-2 max-w-[44em] text-body text-muted-foreground">
              {t(
                "用你现有的 Claude Code 或 Codex，不用另外买模型。其他支持 MCP 的 agent 也能接。",
                "It works with the Claude Code or Codex you already have, with no model to buy. Any other MCP agent connects too.",
              )}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button asChild variant="primary">
              <Link to="/desktop">{t("了解桌面版", "About the desktop app")}</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-1 px-6 py-6 text-small text-faint-foreground max-sm:px-4">
          <span>Turnery · 2026</span>
          <span>{t("几何：build123d + OpenCascade · 渲染：three.js · 草图求解：FreeCAD planegcs", "Geometry: build123d + OpenCascade · Rendering: three.js · Sketch solver: FreeCAD planegcs")}</span>
        </div>
      </footer>
    </main>
  )
}

/** What a first visitor opens: a finished part with its checks, in the workbench (routes/studio.tsx, ?template=). */
const TRY_MODEL = "/studio?template=sensor-enclosure"

/** What sets it apart, each shown on the real window (public/shots/). */
const DIFFERENCES = [
  {
    shot: "note",
    title: t("指给它看，不用描述半天", "Point instead of explaining"),
    text: t("点一个面，写「这个开口再宽 1 mm」。agent 下一次动手，拿到的就是这个面和这句话。", "Click a face and write “make this opening 1 mm wider”. The agent’s next call gets that exact face and those words."),
  },
  {
    shot: "check",
    title: t("尺寸是量出来的，不靠 agent 自己说", "The numbers are measured, not claimed"),
    text: t("你给的外形、壁厚、孔和间隙都变成核对，每改一次重新量一遍。壁厚从 2 改到 3，「壁厚 2」这条马上提醒你。", "The sizes, walls, holes and clearances you asked for become checks, measured again after every change. Take the walls from 2 to 3 mm and the “2 mm walls” check says so at once."),
  },
]

const ALSO = [
  {
    icon: <Layers />,
    title: t("交回来的是特征树", "You get a feature tree"),
    text: t("不是网格，也不是一段脚本：有名字的参数，加上按顺序排的每一步。改一个数，后面都跟着变。", "Not a mesh, not a script: named parameters and every step in order. Change one number and the rest follows."),
  },
  {
    icon: <Users />,
    title: t("团队的零件，放在你们自己的 GitHub 仓库", "Your team’s parts, in your own GitHub repo"),
    text: t(
      "两个人改同一个零件，按参数和步骤合并，改到同一处才问你。agent 能拉取同事的改动，推送要你点头。",
      "Two people changing one part are merged parameter by parameter and step by step; you’re asked only when both changed the same thing. The agent can pull your teammates’ changes, but pushing takes your click.",
    ),
  },
]

/** A real screenshot, one per appearance and language; a hidden lazy image never downloads. */
function Shot({ file, className }: { file: string; className?: string }) {
  const lang = isEn ? "en" : "zh"
  return (
    <div className={cn("overflow-hidden rounded-lg border bg-sunken", className)}>
      <img src={`${import.meta.env.BASE_URL}shots/${file}-${lang}-light.webp`} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top dark:hidden" />
      <img src={`${import.meta.env.BASE_URL}shots/${file}-${lang}-dark.webp`} alt="" loading="lazy" decoding="async" className="hidden size-full object-cover object-top dark:block" />
    </div>
  )
}

/** Three pictures of the course: a 3D lesson, a teardown, a card (public/shots/, light and dark, per language). */
const SHOTS = [
  { file: "lesson", icon: Box, caption: t("3D 互动课", "3D lessons") },
  { file: "teardown", icon: Layers, caption: t("拆解", "Teardowns") },
  { file: "card", icon: FileText, caption: t("图文卡", "Cards") },
]

/**
 * The course, for whoever wants to know how parts are modeled: how much there is, the main line's four stages
 * in order, the two electives beside them, three pictures, and the way in. The section (/learn) has the rest.
 */
function Course() {
  const models = useModelIndex()
  const next = useContinue()
  return (
    <section className="border-b">
      <div className="mx-auto max-w-[1200px] px-6 py-12 max-sm:px-4">
        <div className="flex items-center gap-4 max-md:flex-col max-md:items-start">
          <div className="flex-1">
            <h2 className="text-title-lg font-semibold">{t("想看懂零件是怎么来的，有一门免费的课", "Want to know how parts are made? There’s a free course")}</h2>
            <p className="mt-1 max-w-[50em] text-body text-muted-foreground">
              {t("讲建模的思路，不教某个软件里点哪里。知道一个形状是怎么一步步做出来的，才说得清要 agent 做什么。", "It teaches how modeling thinks, not where to click in one program. Knowing how a shape comes about is what lets you tell an agent what you want.")}
            </p>
          </div>
          <Button asChild variant="secondary">
            {/* 开始第一课 for a newcomer, then 继续学习 to the next item not done (the sidebar's first entry too). */}
            <Link to={next.to}>
              {next.label}
              <ArrowRight />
            </Link>
          </Button>
        </div>
        <dl className="mt-6 grid max-w-2xl grid-cols-4 gap-4 max-sm:grid-cols-2">
          <Stat value={LESSONS.length} label={t("节互动课", "interactive lessons")} />
          <Stat value={models.length} label={t("个拆解", "teardowns")} />
          <Stat value={OPS.length} label={t("个建模命令", "modeling commands")} />
          <Stat value={CARDS.length} label={t("张图文卡", "illustrated cards")} />
        </dl>

        <ol className="relative mt-8 grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {MAIN_LINE.map((stage) => (
            <li key={stage.id}>
              <Link to={`${learnPath.home}#${stage.id}`} className="flex h-full flex-col rounded-lg border p-4 transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40">
                <span className="flex items-baseline gap-2">
                  <span className="text-title font-semibold tabular text-primary">{String(stage.n).padStart(2, "0")}</span>
                  <span className="text-heading font-semibold">{stage.title}</span>
                </span>
                <span className="mt-1.5 text-small text-muted-foreground">{stage.summary}</span>
                <span className="mt-3 flex-1 text-small text-faint-foreground">{stage.chapters.map((c) => c.title).join(t("、", " · "))}</span>
                <span className="mt-3 text-caption tabular text-muted-foreground">{t(`${stageItems(stage).length} 节`, `${stageItems(stage).length} items`)}</span>
              </Link>
            </li>
          ))}
        </ol>
        <div className="mt-3 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          {ELECTIVES.map((stage) => (
            <Link key={stage.id} to={`${learnPath.home}#${stage.id}`} className="flex items-baseline gap-3 rounded-lg border border-dashed p-4 transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40 max-md:flex-col max-md:gap-1">
              <span className="shrink-0 text-small text-faint-foreground">{t("选修", "Elective")}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-heading font-semibold">{stage.title}</span>
                <span className="block text-small text-muted-foreground">{stage.summary}</span>
              </span>
              <span className="shrink-0 text-caption tabular text-muted-foreground">{t(`${stageItems(stage).length} 节`, `${stageItems(stage).length} items`)}</span>
            </Link>
          ))}
        </div>

        <div className="mt-8 grid grid-cols-3 gap-4 max-md:grid-cols-1">
          {SHOTS.map((shot) => (
            <figure key={shot.file}>
              <Shot file={shot.file} className="aspect-[16/10]" />
              <figcaption className="mt-2 flex items-center gap-1.5 text-small text-muted-foreground">
                <shot.icon className="size-3.5 shrink-0" />
                {shot.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd>
        <div className="text-display font-semibold tabular">{value}</div>
        <div className="text-small text-muted-foreground">{label}</div>
      </dd>
    </div>
  )
}
