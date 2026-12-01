import * as React from "react"
import { Link } from "react-router"
import { ArrowRight, BookOpen, Box, Download, FileText, Layers, PencilRuler } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LESSONS } from "@/content/lessons"
import { OPS } from "@/content/ops"
import { CARDS } from "@/content/cards"
import { MoreLink, StartingPoints, StartRoute } from "@/components/learn-path"
import { TurneryMark } from "@/components/turnery-mark"
import { HomeHeader } from "@/components/home-header"
import { useContinue } from "@/lib/progress"
import { useModelIndex } from "@/lib/use-async"
import type { ModelIndexEntry } from "@/three/model-index"
import { byLocale, isEn, t } from "@/lib/i18n"
import { learnPath } from "@/lib/learn-paths"
import { ELECTIVES, MAIN_LINE, stageItems, TOC_COUNTS } from "@/content/toc"

// The 3D (the mug, the thumbnails) comes with three.js in a chunk of its own: the text shows first.
const HeroBuild = React.lazy(() => import("./home-3d").then((m) => ({ default: m.HeroBuild })))
const ModelThumb = React.lazy(() => import("./home-3d").then((m) => ({ default: m.ModelThumb })))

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
  const models = useModelIndex()
  const next = useContinue()
  return (
    <main>
      <section className="relative overflow-hidden border-b">
        <div className="bg-blueprint pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden />
        <div className="relative mx-auto grid max-w-[1200px] grid-cols-[1fr_1.15fr] items-center gap-10 px-6 pb-16 pt-12 max-lg:grid-cols-1 max-sm:px-4">
          <div>
            <div className="font-mono text-small text-primary">{t("Turnery / 工业建模互动课", "Turnery / A hands-on course in mechanical CAD")}</div>
            <h1 className="mt-3 text-hero font-semibold tracking-tight">
              {byLocale(
                <>
                  看懂每一个特征
                  <br />
                  是怎么长出来的
                </>,
                <>
                  See how every feature
                  <br />
                  takes shape
                </>,
              )}
            </h1>
            <p className="mt-4 max-w-[34em] text-reading text-muted-foreground">
              {t(
                "从草图、约束到抽壳、装配，用能亲手操作的 3D 一步步学参数化建模。先讲清概念，再对照 SOLIDWORKS、Fusion、Onshape 里的叫法。",
                "Learn parametric modeling one step at a time, from sketches and constraints to shells and assemblies, in 3D you work with yourself. Each concept comes first, then what SOLIDWORKS, Fusion and Onshape call it.",
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {/* 开始第一课 for a newcomer, then 继续学习 to the next item not done (the sidebar's first entry too). */}
              <Button asChild variant="primary" size="lg">
                <Link to={next.to}>
                  {next.label}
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
            <dl className="mt-10 grid max-w-lg grid-cols-4 gap-4">
              <Stat value={LESSONS.length} label={t("节互动课", "interactive lessons")} />
              <Stat value={models.length} label={t("个拆解案例", "teardowns")} />
              <Stat value={OPS.length} label={t("个建模命令", "modeling commands")} />
              <Stat value={CARDS.length} label={t("张图文卡", "illustrated cards")} />
            </dl>
          </div>
          <React.Suspense fallback={<div className="aspect-[5/4] rounded-xl border bg-scene" aria-hidden />}>
            <HeroBuild />
          </React.Suspense>
        </div>
      </section>

      <section className="bg-sunken">
        <div className="mx-auto max-w-[1200px] px-6 py-12 max-sm:px-4">
          <h2 className="text-title-lg font-semibold">{t("三步，从看懂到做出来", "Three steps, from understanding to making")}</h2>
          <ol className="relative mt-6 grid grid-cols-3 gap-4 max-md:grid-cols-1">
            <span aria-hidden className="absolute top-9 right-[16%] left-[16%] h-px bg-border max-md:hidden" />
            <Step
              n={1}
              icon={<BookOpen />}
              title={t("动手学概念", "Learn the idea, hands-on")}
              text={t(
                `${LESSONS.length} 节 3D 互动课，一步一个概念：拖角点、加约束、拉箭头，先猜结果再看发生了什么。`,
                `${LESSONS.length} 3D lessons, one concept per step: drag a corner, add a constraint, pull an arrow, guess the result before you see it.`,
              )}
              links={[{ to: learnPath.home, label: t("开始学习", "Start learning") }]}
            />
            <Step
              n={2}
              icon={<Layers />}
              title={t("看真零件怎么做", "See how real parts are made")}
              text={t(
                "马克杯、齿轮、带铰链的盒子按特征树一步步重建，每个面都标着是哪一步做出来的。",
                "A mug, a gear, a hinged box, rebuilt feature by feature, with every face marked by the step that made it.",
              )}
              links={[{ to: "/learn/teardown", label: t("看案例拆解", "Browse the teardowns") }]}
            />
            <Step
              n={3}
              icon={<PencilRuler />}
              title={t("自己做一个", "Make one yourself")}
              text={t(
                "在工作台里亲手一步步建，练课后的练习；要让自己的 Claude Code、Codex 建真东西，用桌面版。",
                "Build it yourself step by step in the Workbench, and do the lessons’ practices there; to have your own Claude Code or Codex build real things, use the desktop app.",
              )}
              links={[
                { to: "/studio", label: t("打开工作台", "Open the Workbench") },
                { to: "/desktop", label: t("桌面版", "Desktop app") },
              ]}
            />
          </ol>
          <p className="mt-6 text-small text-muted-foreground">
            {t("查资料：", "Look things up: ")}
            <Link to="/learn/atlas" className="font-medium text-foreground underline-offset-4 hover:underline">
              {t("工具图鉴", "Command atlas")}
            </Link>
            {t(`（${OPS.length} 个命令在 8 个软件里的叫法）· `, ` (${OPS.length} commands, named as in 8 CAD packages) · `)}
            <Link to="/learn/glossary" className="font-medium text-foreground underline-offset-4 hover:underline">
              {t("术语表", "Glossary")}
            </Link>
          </p>
        </div>
      </section>

      <WhatYouLearn />

      <section className="mx-auto max-w-[1200px] px-6 py-12 max-sm:px-4">
        <div className="flex items-end gap-4 max-sm:flex-col max-sm:items-start">
          <div className="flex-1">
            <h2 className="text-title-lg font-semibold">{t("从这五节开始", "Start with these five")}</h2>
            <p className="mt-1 text-body text-muted-foreground">{t("一个小时左右，后面所有的课都建立在它们上面。", "About an hour. Everything after builds on them.")}</p>
          </div>
          <MoreLink to={learnPath.home}>{t(`全部 ${LESSONS.length} 节课和 ${CARDS.length} 张图文卡`, `All ${LESSONS.length} lessons and ${CARDS.length} cards`)}</MoreLink>
        </div>
        <StartRoute className="mt-8" />
      </section>

      <section className="mx-auto max-w-[1200px] px-6 pb-12 max-sm:px-4">
        <div className="flex items-center">
          <h2 className="flex-1 text-title-lg font-semibold">{t("案例拆解", "Teardowns")}</h2>
          <Link to="/learn/teardown" className="flex items-center gap-1 text-body text-muted-foreground hover:text-foreground">
            {t(`全部 ${models.length} 个案例`, `All ${models.length} teardowns`)}
            <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {featured(models).map((m) => (
            <MiniModelCard key={m.id} id={m.id} title={m.title} subtitle={m.subtitle} />
          ))}
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto max-w-[1200px] px-6 py-12 max-sm:px-4">
          <h2 className="text-title-lg font-semibold">{t("按你的背景挑起点", "Pick a starting point")}</h2>
          <StartingPoints className="mt-4" />
        </div>
      </section>

      <section className="border-t bg-sunken">
        <div className="mx-auto flex max-w-[1200px] items-center gap-8 px-6 py-12 max-md:flex-col max-md:items-start max-sm:px-4">
          <TurneryMark className="size-14 shrink-0" />
          <div className="flex-1">
            <h2 className="text-title-lg font-semibold">{t("学会了，就让你的 agent 来建", "Once you know how, let your agent build it")}</h2>
            <p className="mt-2 max-w-[44em] text-body text-muted-foreground">
              {t(
                "Turnery 桌面版让 Claude Code、Codex 等 coding agent 建参数化零件和装配：每一步你都看得到，参数能拖，尺寸和间隙每次重建都自动核对。和这里是同一个内核、同一种文件。",
                "The Turnery desktop app lets Claude Code, Codex and other coding agents build parametric parts and assemblies: you watch every step, drag the parameters, and every rebuild checks the dimensions and clearances. Same kernel and same files as here.",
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

/** Three pictures of the course: a 3D lesson, a teardown, a card (public/shots/, light and dark, per language). */
const SHOTS = [
  { file: "lesson", icon: Box, caption: t("3D 互动课：拖一拖、加个约束，先猜再看", "3D lessons: drag, constrain, guess, then see") },
  { file: "teardown", icon: Layers, caption: t("拆解：真实零件按特征树一步步重建", "Teardowns: real parts rebuilt feature by feature") },
  { file: "card", icon: FileText, caption: t("图文卡：读懂就够的，附上来源", "Cards: what you only need to read, with sources") },
]

/**
 * What you can learn here: the main line's four stages in order, the two electives beside them, how
 * much there is, three pictures, and the way in. The section (/learn) has the rest.
 */
function WhatYouLearn() {
  const lang = isEn ? "en" : "zh"
  return (
    <section className="border-b">
      <div className="mx-auto max-w-[1200px] px-6 py-12 max-sm:px-4">
        <div className="flex items-end gap-4 max-md:flex-col max-md:items-start">
          <div className="flex-1">
            <h2 className="text-title-lg font-semibold">{t("能学什么", "What you can learn")}</h2>
            <p className="mt-1 max-w-[44em] text-body text-muted-foreground">
              {t(
                `一条主线分四个阶段，从读懂图纸到零件做得出来；学完前两个阶段，可以选修曲面造型或产品设计。${TOC_COUNTS.lessons} 节 3D 互动课、${TOC_COUNTS.cards} 张图文卡、${TOC_COUNTS.teardowns} 个真实零件的拆解。`,
                `One main line in four stages, from reading a drawing to a part that can be made; after the first two, take surfaces and styling or product design as electives. ${TOC_COUNTS.lessons} 3D lessons, ${TOC_COUNTS.cards} cards and ${TOC_COUNTS.teardowns} teardowns of real parts.`,
              )}
            </p>
          </div>
          <Button asChild variant="primary">
            <Link to={learnPath.home}>
              {t("开始学习", "Start learning")}
              <ArrowRight />
            </Link>
          </Button>
        </div>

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
              <div className="aspect-[16/10] overflow-hidden rounded-lg border bg-sunken">
                {/* One picture per appearance; a hidden lazy image never downloads. */}
                <img src={`${import.meta.env.BASE_URL}shots/${shot.file}-${lang}-light.webp`} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top dark:hidden" />
                <img src={`${import.meta.env.BASE_URL}shots/${shot.file}-${lang}-dark.webp`} alt="" loading="lazy" decoding="async" className="hidden size-full object-cover object-top dark:block" />
              </div>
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

/** Four teardowns that differ: a turned part, a patterned one, a gear, an assembly (else the first four). */
const FEATURED = ["mug", "brick", "gear", "enclosure"]
const featured = (models: ModelIndexEntry[]) => {
  const picked = FEATURED.flatMap((id) => models.find((m) => m.id === id) ?? [])
  return picked.length === FEATURED.length ? picked : models.slice(0, 4)
}

function MiniModelCard({ id, title, subtitle }: { id: string; title: string; subtitle: string }) {
  return (
    <Link to={`/learn/teardown/${id}`} className="flex flex-col overflow-hidden rounded-lg border transition-colors duration-(--duration-fast) hover:border-input">
      <div className="aspect-[4/3] bg-scene">
        <React.Suspense fallback={null}>
          <ModelThumb id={id} />
        </React.Suspense>
      </div>
      <div className="border-t p-3">
        <div className="text-body font-medium">{title}</div>
        <div className="truncate text-small text-muted-foreground">{subtitle}</div>
      </div>
    </Link>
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

/** One of the three steps on the home page: a big number, what it is, where to go. */
function Step({ n, icon, title, text, links }: { n: number; icon: React.ReactNode; title: string; text: string; links: { to: string; label: string }[] }) {
  return (
    <li className="relative flex flex-col rounded-lg border bg-background p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-full bg-primary text-body font-semibold text-primary-foreground tabular">{n}</span>
        <span className="text-primary [&_svg]:size-5">{icon}</span>
      </div>
      <div className="mt-4 text-heading font-semibold">{title}</div>
      <p className="mt-1 flex-1 text-body text-muted-foreground">{text}</p>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
        {links.map((l) => (
          <Link key={l.to} to={l.to} className="flex items-center gap-1 text-body font-medium hover:underline">
            {l.label}
            <ArrowRight className="size-4" />
          </Link>
        ))}
      </div>
    </li>
  )
}
