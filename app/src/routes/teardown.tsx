import * as React from "react"
import * as THREE from "three"
import { Link, useNavigate, useParams } from "react-router"
import { ArrowLeft, ArrowRight, CircleX, ExternalLink, Play, SlidersHorizontal, SquareDashed, TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button, IconButton } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Page, PageHeader } from "@/components/ui/page"
import { StateView } from "@/components/ui/state"
import { Spinner } from "@/components/ui/spinner"
import { WideState } from "@/components/learn/wide-state"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Viewport } from "@/components/viewport"
import { OpIcon } from "@/components/op-icon"
import { OpTerm } from "@/components/op-term"
import { CodeBlock } from "@/components/code-block"
import { useBakedThumbnail } from "@/components/thumbnail"
import { markDone, markVisited } from "@/lib/progress"
import { PLANNED_MODELS } from "@/content/teardowns"
import { starterFor } from "@/studio/starters"
import { sourceUrl } from "@/lib/site"
import { useAsync } from "@/lib/use-async"
import { loadGlb, loadIndex, loadManifest, type AssemblyManifest, type Manifest, type ModelIndexEntry, type PartManifest } from "@/three/baked"
import { BakedAssemblyScene, BakedPartScene, type BakedState, type FaceStats } from "@/three/teardown-scene"
import type { Viewer } from "@/three/viewer"
import { isEn, t } from "@/lib/i18n"
import { featureNameEn } from "@/content/ops"
import { chapterOfItem } from "@/content/toc"
import { SidebarToggle } from "jim-learn/kit/shell"
import { learnPath } from "@/lib/learn-paths"
import { Caption } from "@/components/play/caption"
import { CameraHeld, PausedHint } from "@/components/play/hints"
import { pressPauses } from "@/components/play/press"
import { followsVoice } from "@/components/play/cues"
import { IdeaCard } from "@/components/play/idea-card"
import { Transport } from "@/components/play/transport"
import { readingSeconds, usePlayback } from "@/components/play/use-playback"
import { AFTER_CLIP, useMuted, useStepAudio, useVoice } from "@/components/play/use-voice"
import { TEARDOWN_IDEAS } from "@/content/ideas"

/**
 * A feature's name as shown: the models name features like 「拉伸2」, which on English pages reads
 * "Extrude2" (the CAD packages' own English style). Other names stay as they are.
 */
const featureName = (name: string) => (isEn ? featureNameEn(name) : name)


// ------------------------------------------------------------------ gallery

export function TeardownIndex() {
  const index = useAsync(loadIndex, [])
  const models = index.data ? Object.values(index.data) : []
  return (
    <Page width="wide">
      <PageHeader
        title={t("案例拆解", "Teardowns")}
        info={t(
          "真实物件按特征树一步步重建：几何由 build123d 和 OpenCascade 内核离线算出，每个面都标明是哪一步生成或修改的。",
          "Real objects rebuilt one feature at a time. The geometry is computed ahead of time with build123d and the OpenCascade kernel, and every face is marked with the step that created or changed it.",
        )}
      />
      {index.error ? (
        <StateView kind="error" description={t("模型清单没加载出来。", "The model list didn't load.")} onRetry={index.retry} />
      ) : (
        <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {index.loading && Array.from({ length: 3 }, (_, i) => <div key={i} className="aspect-[4/3] rounded-lg border bg-sunken" />)}
          {models.map((m) => (
            <ModelCard key={m.id} model={m} />
          ))}
          {PLANNED_MODELS.filter((p) => !models.some((m) => m.title === p.title)).map((p) => (
            <div key={p.title} className="flex flex-col overflow-hidden rounded-lg border">
              <div className="grid aspect-[4/3] place-items-center bg-sunken">
                <div className="flex gap-3 text-faint-foreground [&_svg]:size-6">
                  {p.ops.map((o) => (
                    <OpIcon key={o} op={o} />
                  ))}
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-1 border-t p-3">
                <div className="flex items-center gap-2">
                  <span className="text-heading font-semibold">{p.title}</span>
                  <Badge tone="outline" className="ml-auto">
                    {t("规划中", "Planned")}
                  </Badge>
                </div>
                <div className="text-small text-muted-foreground">{p.subtitle}</div>
                <div className="mt-1 text-caption text-faint-foreground">
                  {p.level} · {p.kind}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Page>
  )
}

function ModelCard({ model }: { model: ModelIndexEntry }) {
  const src = useBakedThumbnail(model.id)
  return (
    <Link to={`/learn/teardown/${model.id}`} className="group flex flex-col overflow-hidden rounded-lg border transition-colors duration-(--duration-fast) hover:border-input">
      <div className="aspect-[4/3] bg-scene">{src && <img src={src} alt="" className="size-full object-contain" />}</div>
      <div className="flex flex-1 flex-col gap-1 border-t p-3">
        <div className="flex items-center gap-2">
          <span className="text-heading font-semibold">{model.title}</span>
          <span className="ml-auto text-caption text-faint-foreground">{model.level}</span>
        </div>
        <div className="text-small text-muted-foreground">{model.subtitle}</div>
        <div className="mt-1 text-caption text-faint-foreground">
          {model.kind === "part" ? t(`单零件 · ${model.features} 个特征`, `Part · ${model.features} features`) : t(`装配 · ${model.parts} 种零件`, `Assembly · ${model.parts} distinct parts`)}
        </div>
      </div>
    </Link>
  )
}

// ------------------------------------------------------------------ page

export function TeardownPage() {
  const { id = "" } = useParams()
  const manifest = useAsync(() => loadManifest(id), [id])
  React.useEffect(() => {
    if (manifest.data) markVisited(id)
  }, [manifest.data, id])
  if (manifest.loading)
    return (
      <WideState>
        <Spinner label={t("正在加载模型", "Loading the model")} />
      </WideState>
    )
  if (manifest.error || !manifest.data)
    return (
      <WideState>
        <StateView kind="empty" title={t("没有这个案例", "No such teardown")} action={<Link to={learnPath.teardowns}>{t("回到案例列表", "Back to teardowns")}</Link>} />
      </WideState>
    )
  const m = manifest.data as Manifest
  return m.kind === "part" ? <PartTeardown key={m.id} manifest={m} /> : <AssemblyTeardown key={m.id} manifest={m} />
}

function Shell({
  title,
  meta,
  actions,
  left,
  right,
  children,
}: {
  title: string
  meta: string
  actions?: React.ReactNode
  left: React.ReactNode
  right: React.ReactNode
  children: React.ReactNode
}) {
  const navigate = useNavigate()
  // Back to the chapter it is listed in; the teardown list if the contents don't have it.
  const { id = "" } = useParams()
  const chapter = chapterOfItem(learnPath.teardown(id))
  // The bar over the view only; the panels beside it run the full height, like the shell's sidebar.
  return (
    <div className="flex h-full bg-background max-lg:flex-col">
      {/* The feature tree: beside the shell's open sidebar only when there is room; the play bar lists the steps too. */}
      <aside className="w-64 shrink-0 overflow-y-auto border-r max-lg:hidden group-data-[sidebar=open]/shell:max-[1700px]:hidden">{left}</aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:flex-none">
        <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
          <SidebarToggle />
          <IconButton
            label={chapter ? t(`返回「${chapter.title}」`, `Back to ${chapter.title}`) : t("返回案例列表", "Back to teardowns")}
            onClick={() => navigate(chapter?.to ?? learnPath.teardowns)}
          >
            <ArrowLeft />
          </IconButton>
          <span className="truncate text-body font-semibold">{title}</span>
          <span className="truncate text-small text-faint-foreground max-xl:hidden">{meta}</span>
          <div className="ml-auto flex shrink-0 items-center gap-4 pr-1">{actions}</div>
        </header>
        <div className="relative min-h-0 min-w-0 flex-1 max-lg:h-[50dvh] max-lg:flex-none">{children}</div>
      </div>
      <aside className="w-[340px] shrink-0 overflow-y-auto border-l max-lg:min-h-0 max-lg:w-full max-lg:flex-1 max-lg:border-l-0 max-lg:border-t">{right}</aside>
    </div>
  )
}

/** A small switch over the view, with a line under its name saying what it does. */
function ToggleLabel({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = React.useId()
  return (
    <div className="flex items-start gap-2 max-sm:hidden">
      <Switch
        id={id}
        aria-describedby={`${id}-hint`}
        checked={checked}
        onCheckedChange={onChange}
        className="mt-0.5 h-4 w-7 [&>span]:size-3 [&>span]:data-[state=checked]:translate-x-3"
      />
      <div className="flex flex-col leading-tight">
        <label htmlFor={id} className="cursor-pointer text-small text-foreground">
          {label}
        </label>
        <span id={`${id}-hint`} className="text-caption text-faint-foreground">
          {hint}
        </span>
      </div>
    </div>
  )
}

function SourceLink({ path, label, className }: { path: string; label: string; className?: string }) {
  const url = sourceUrl(path)
  const cls = cn("inline-flex items-center gap-1 text-small text-muted-foreground", className)
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className={cn(cls, "hover:text-foreground")}>
      {label} <span className="font-mono text-caption">{path}</span>
      <ExternalLink className="size-3.5" />
    </a>
  ) : (
    <div className={cls}>
      {label}
      {t("：", ": ")}
      <span className="font-mono text-caption">{path}</span>
    </div>
  )
}

// ------------------------------------------------------------------ part

function PartTeardown({ manifest: m }: { manifest: PartManifest }) {
  const scene = React.useRef<BakedPartScene | null>(null)
  const grid = m.params.filter((p) => p.values.length)
  const defaults = React.useMemo(() => Object.fromEntries(m.params.map((p) => [p.id, p.default])), [m])
  const [values, setValues] = React.useState<Record<string, number>>(defaults)
  const [upto, setUpto] = React.useState(m.features.length - 1)
  const [state, setState] = React.useState<BakedState>({ loading: true, error: null, variant: null, available: 0 })
  const [stats, setStats] = React.useState<FaceStats | null>(null)
  const [showFuture, setShowFuture] = React.useState(true)
  const [section, setSection] = React.useState(false)
  const [tab, setTab] = React.useState("step")
  const idea = TEARDOWN_IDEAS[m.id]
  const count = m.features.length
  const available = state.available
  const last = Math.max(0, available - 1)
  const failedAt = state.variant && !state.variant.ok ? state.variant.failedAt : undefined
  const failedIndex = failedAt ? m.features.findIndex((f) => f.id === failedAt) : -1
  const failedFeature = m.features[failedIndex]

  const onReady = React.useCallback(
    (v: Viewer) => {
      const s = new BakedPartScene(v, m)
      s.onState = (st) => {
        setState(st)
        setUpto(s.upto)
      }
      s.onStats = setStats
      scene.current = s
      s.setValues(defaults, { frame: true })
      return () => {
        s.dispose()
        scene.current = null
      }
    },
    [m, defaults],
  )

  const rollTo = React.useCallback(
    (i: number, animate = true) => {
      const n = Math.max(0, Math.min(last, i))
      setUpto(n)
      // Each step turns to its view, unless the learner has the camera (Viewer.yieldsToUser, CameraHeld).
      return scene.current?.rollTo(n, { animate, camera: true }) ?? Promise.resolve()
    },
    [last],
  )

  // Played step by step (docs/dev/lesson-authoring.md): each feature stays for as long as
  // its 「为什么」 takes to read; with values that fail, playing stops at the failing step.
  // Narrated in Chinese: each step lasts its clip and a breath after it.
  const clips = useVoice("teardown", m.id, m.features.map((x) => x.why))
  const [muted, setMuted] = useMuted()
  const pb = usePlayback({
    count,
    hasEnd: Boolean(idea),
    seconds: (i) => (clips?.[i] ? clips[i]!.duration + AFTER_CLIP : readingSeconds(m.features[i]?.why)),
    onStep: (i) => void rollTo(Math.min(i, count - 1)),
    reach: failedIndex >= 0 ? failedIndex : undefined,
    // Opens on the finished part, as before; 「从头播放」 goes back to the first step.
    initial: m.features.length - 1,
  })
  const [started, setStarted] = React.useState(false)
  const { goTo, toggle, interrupt } = pb
  const voiceAt = useStepAudio(pb, clips, muted)
  /** The step the learner is on: past the last one built when these values fail there. */
  const at = Math.min(pb.step, count - 1)
  /** Opened on the finished part, not played yet: the big play button stands where the subtitles go. */
  const intro = !started && !pb.still && !pb.playing && pb.step === count - 1 && available === count
  // New values loaded: the model back to the learner's step (as far as it builds).
  const variant = state.variant
  React.useEffect(() => {
    if (variant && scene.current && scene.current.upto !== Math.min(at, Math.max(0, available - 1))) void scene.current.rollTo(at, { animate: false, camera: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant])
  // Seen to the end from an earlier step: counts as studied. Opening on the finished part doesn't.
  const fromEarlier = React.useRef(false)
  React.useEffect(() => {
    if (pb.step < count - 1) fromEarlier.current = true
    else if (fromEarlier.current) markDone(m.id)
  }, [pb.step, count, m.id])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest("input, textarea, [role=tab], [role=slider]")) return
      if (e.key === " " && !el.closest("button, a")) {
        e.preventDefault()
        toggle()
      }
      if (e.key === "ArrowDown" || e.key === "ArrowRight") goTo(pb.step + 1)
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") goTo(pb.step - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [goTo, toggle, pb.step])

  const setParam = (id: string, v: number) => {
    interrupt()
    const next = { ...values, [id]: v }
    setValues(next)
    scene.current?.setValues(next)
  }

  const f = m.features[at]
  const built = at < available
  const stepParams = grid.filter((p) => p.feature === f.id)
  const summary = state.variant?.summaries?.[f.id] ?? (f.summaryTemplate ? f.summaryTemplate.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? "")) : f.summary)
  return (
    <Shell
      title={m.title}
      meta={t(`案例拆解 · 单零件 · ${m.features.length} 个特征`, `Teardown · part · ${m.features.length} features`)}
      actions={
        <>
          <ToggleLabel
            label={t("后续特征", "Later features")}
            hint={t("半透明显示还没建的部分", "What’s still to come, see-through")}
            checked={showFuture}
            onChange={(v) => {
              setShowFuture(v)
              scene.current?.setShowFuture(v)
            }}
          />
          <ToggleLabel
            label={t("剖切", "Section")}
            hint={t("切开看里面", "Cut it open to see inside")}
            checked={section}
            onChange={(v) => {
              setSection(v)
              scene.current?.setSection(v)
            }}
          />
        </>
      }
      left={
        <div className="p-2">
          <div className="px-2 pb-1 pt-1 text-small font-medium text-muted-foreground">{t("特征树", "Feature tree")}</div>
          <div className="flex h-8 items-center gap-2 rounded-sm px-2 text-body text-faint-foreground">
            <SquareDashed className="size-4" />
            {t("原点与基准面", "Origin and planes")}
          </div>
          {m.features.map((x, i) => {
            const failed = i === failedIndex
            const unavailable = i >= available
            return (
              <React.Fragment key={x.id}>
                <button
                  type="button"
                  disabled={unavailable && !failed}
                  onClick={() => {
                    setTab("step")
                    goTo(i)
                  }}
                  onMouseEnter={() => i <= upto && scene.current?.setHover(x.id)}
                  onMouseLeave={() => scene.current?.setHover(null)}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-body transition-colors duration-(--duration-fast) focus-inset hover:bg-accent disabled:cursor-not-allowed disabled:hover:bg-transparent",
                    i === at && !failed && "bg-selected font-medium",
                    i > at && !failed && "text-faint-foreground",
                    failed && "text-destructive",
                  )}
                >
                  {failed ? (
                    <CircleX className="size-4" />
                  ) : (
                    <OpIcon op={x.op} className={cn("size-4", i === at ? "text-primary" : "text-muted-foreground")} />
                  )}
                  <span className="shrink-0">{featureName(x.name)}</span>
                  <span className="truncate text-small text-faint-foreground">{failed ? t("重建失败", "Rebuild failed") : x.title}</span>
                </button>
                {i === at && i < m.features.length - 1 && !failed && (
                  <div className="mx-2 my-1 flex items-center gap-2" aria-label={t("回滚条", "Rollback bar")}>
                    <span className="h-0.5 flex-1 rounded-full bg-primary" />
                    <span className="text-caption text-primary">{t("回滚到这里", "Rolled back to here")}</span>
                  </div>
                )}
              </React.Fragment>
            )
          })}
          <p className="mt-4 px-2 text-caption text-faint-foreground">
            {t(
              "↑ ↓ 逐步回滚。悬停一个特征，看它生成（蓝）和修改（橙）了哪些面。",
              "↑ ↓ roll back one step at a time. Hover a feature to see the faces it created (blue) and changed (orange).",
            )}
          </p>
        </div>
      }
      right={
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-full flex-col">
          <TabsList className="sticky top-0 z-(--z-sticky) h-12 shrink-0 items-end bg-background px-4">
            <TabsTrigger value="step">{t("这一步", "This step")}</TabsTrigger>
            <TabsTrigger value="code">{t("代码", "Code")}</TabsTrigger>
            <TabsTrigger value="params">
              {t("参数", "Parameters")}
              {failedAt && <span className="size-1.5 rounded-full bg-destructive" aria-label={t("这组参数会失败", "These values fail")} />}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="step" className="p-4">
            {pb.atEnd && idea ? (
              <IdeaCard idea={idea}>
                <div className="border-t pt-4">
                  <div className="text-small font-medium text-muted-foreground">{t("这个案例教什么", "What this teardown teaches")}</div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-body">
                    {(m.teaches ?? []).map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
              </IdeaCard>
            ) : (
              <>
                <div className="text-small text-muted-foreground">
                  {t(`第 ${at + 1} 步，共 ${m.features.length} 步`, `Step ${at + 1} of ${m.features.length}`)}
                </div>
                <h2 className="mt-1 flex items-center gap-2 text-title font-semibold">
                  <OpIcon op={f.op} className="size-5 text-primary" />
                  {featureName(f.name)} · {f.title}
                </h2>
                <div className="mt-1 font-mono text-caption tabular text-muted-foreground">{summary}</div>
                {/* A narrow screen reads the words here (the subtitles over the view only follow the voice). */}
                {!followsVoice(pb, clips?.[at]) && <p className="mt-3 text-reading lg:hidden">{f.why}</p>}
                {f.pitfall && (
                  <div className="mt-3 flex gap-2 rounded-md bg-warning-subtle px-3 py-2 text-body text-warning">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                    <span>{f.pitfall}</span>
                  </div>
                )}
                {stepParams.length > 0 && (
                  <section aria-label={t("调一调", "Try the numbers")} className="mt-4 rounded-lg border p-3">
                    <div className="flex items-center gap-1.5 text-small font-medium text-muted-foreground [&_svg]:size-3.5">
                      <SlidersHorizontal />
                      {t("调一调", "Try the numbers")}
                      <span className="ml-auto font-normal text-faint-foreground">{t("虚线的组合会失败", "Dashed ones fail")}</span>
                    </div>
                    <div className="mt-2 space-y-3">
                      {stepParams.map((p) => (
                        <ParamChoices key={p.id} m={m} param={p} values={values} onPick={(v) => setParam(p.id, v)} />
                      ))}
                    </div>
                  </section>
                )}
                {!built && failedAt === f.id && (
                  <div className="mt-4 rounded-lg bg-destructive-subtle p-3">
                    <div className="flex items-center gap-2 text-body font-medium text-destructive">
                      <CircleX className="size-4" />
                      {t("这组参数做到这一步就失败了", "With these values this step fails")}
                    </div>
                    <p className="mt-1 text-body">{m.failures[f.id] ?? t("内核没能完成这一步。", "The kernel couldn't finish this step.")}</p>
                    <p className="mt-1 font-mono text-caption text-muted-foreground">
                      {t("内核原话：", "Kernel message: ")}
                      {state.variant?.reason}
                    </p>
                  </div>
                )}
                {!built && failedAt !== f.id && <p className="mt-4 text-body text-muted-foreground">{t("这组参数在前面的步骤就失败了，这一步建不出来。", "With these values an earlier step fails, so this one can't be built.")}</p>}
                {built && f.op !== "sketch" && stats && (
                  <div className="mt-4 grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 gap-y-1 text-small">
                    <span className="size-2.5 rounded-xs bg-primary" />
                    <span>{t("这一步新生成的面", "Faces created by this step")}</span>
                    <span className="tabular text-muted-foreground">{stats.new}</span>
                    <span className="size-2.5 rounded-xs bg-scene-modified" />
                    <span>{t("被这一步修改的面", "Faces changed by this step")}</span>
                    <span className="tabular text-muted-foreground">{stats.modified}</span>
                    <span className="size-2.5 rounded-xs border bg-muted" />
                    <span>{t("没有变化的面", "Unchanged faces")}</span>
                    <span className="tabular text-muted-foreground">{stats.kept}</span>
                    {/* A big orange area reads as "this step reshaped it"; it only means the edges moved. */}
                    {stats.modifiedShare >= 0.2 && (
                      <p className="col-span-3 mt-1 text-caption text-muted-foreground">
                        {t(
                          "「被修改」只是边界变了：面还在原来的曲面上，被这一步裁剪或延伸。",
                          "“Changed” only means the boundary moved: the face is still on the same surface, trimmed or extended by this step.",
                        )}
                      </p>
                    )}
                  </div>
                )}
                <div className="mt-4">
                  <OpTerm id={f.op} />
                </div>
                <div className="mt-6 border-t pt-4">
                  <div className="text-small font-medium text-muted-foreground">{t("这个案例教什么", "What this teardown teaches")}</div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-body">
                    {(m.teaches ?? []).map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </div>
              </>
            )}
          </TabsContent>
          <TabsContent value="code" className="space-y-3 p-4">
            <p className="text-small text-muted-foreground">
              {t(
                "这一步在 build123d 里的写法。整个模型就是这样一段 Python：网站上的几何，正是由它离线算出来的。",
                "This step as build123d code. The whole model is one Python script like this, and the geometry on this site was computed from it ahead of time.",
              )}
            </p>
            {f.code ? <CodeBlock code={f.code} /> : <p className="text-small text-faint-foreground">{t("这一步没有单独的代码。", "This step has no code of its own.")}</p>}
            <SourceLink path={m.source} label={t("完整源码", "Full source")} />
          </TabsContent>
          <TabsContent value="params" className="p-4">
            <p className="text-small text-muted-foreground">
              {t(
                "这些组合都在内核里实际算过。失败的组合不隐藏：它们说明了特征之间的约束。",
                "The kernel has actually computed every combination here. The ones that fail stay visible: they show how the features constrain each other.",
              )}
            </p>
            {starterFor(m.id) && (
              <Link
                to={`/studio?start=${starterFor(m.id)!.id}`}
                className="mt-3 flex items-center gap-2 rounded-md border p-3 text-small transition-colors duration-(--duration-fast) hover:bg-accent"
              >
                <span className="flex-1">
                  <span className="font-medium text-foreground">{t("在工作台里打开", "Open in the Workbench")}</span>
                  <span className="block text-muted-foreground">
                    {t("同一棵特征树，参数可以取任意值，还能接着加特征。", "The same feature tree, where parameters take any value and you can keep adding features.")}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            )}
            {failedAt && (
              <div className="mt-3 rounded-lg bg-destructive-subtle p-3">
                <div className="flex items-center gap-2 text-body font-medium text-destructive">
                  <CircleX className="size-4" />
                  {t(`这组参数在「${failedFeature?.name ?? ""}」失败`, `These values fail at “${featureName(failedFeature?.name ?? "")}”`)}
                </div>
                <p className="mt-1 text-body">{m.failures[failedAt] ?? t("内核没能完成这一步。", "The kernel couldn't finish this step.")}</p>
                <p className="mt-1 font-mono text-caption text-muted-foreground">
                  {t("内核原话：", "Kernel message: ")}
                  {state.variant?.reason}
                </p>
              </div>
            )}
            <div className="mt-4 space-y-4">
              {grid.map((p) => (
                <div key={p.id} data-testid={`param-${p.id}`}>
                  <div className="flex items-baseline gap-2">
                    <span className="text-small font-medium">{p.label}</span>
                    <span className="text-caption text-faint-foreground">
                      {t(`在 ${m.features.find((x) => x.id === p.feature)?.name ?? ""} 里生效`, `Used by ${featureName(m.features.find((x) => x.id === p.feature)?.name ?? "")}`)}
                    </span>
                  </div>
                  <ParamChoices m={m} param={p} values={values} onPick={(v) => setParam(p.id, v)} bare />
                </div>
              ))}
            </div>
            <div className="mt-6 border-t pt-4">
              <div className="text-small font-medium text-muted-foreground">{t("其他尺寸（固定）", "Other dimensions (fixed)")}</div>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-small">
                {m.params
                  .filter((p) => !p.values.length)
                  .map((p) => (
                    <div key={p.id} className="contents">
                      <dt className="text-muted-foreground">{p.label}</dt>
                      <dd className="font-mono tabular">
                        {p.default}
                        {p.unit}
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          </TabsContent>
        </Tabs>
      }
    >
      {/* Reaching into the model pauses on this step; turning the view doesn't (the camera is the learner's, CameraHeld). */}
      <div className="absolute inset-0" onPointerDownCapture={(e) => pressPauses(e.target) && interrupt()}>
        {/* The triad by the view cube: the bottom edge is the subtitles' and the bar's. */}
        <Viewport className="absolute inset-0" onReady={onReady} triadBesideCube>
          <CameraHeld />
          {state.loading && (
            <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-md border bg-popover px-3 py-1.5 text-small shadow-popover">
              <Spinner />
              {t("正在加载这组参数的模型", "Loading the model for these values")}
            </div>
          )}
          {state.error && (
            <div className="absolute left-3 top-3">
              <StateView size="sm" kind="error" description={state.error} onRetry={() => scene.current?.setValues(values)} />
            </div>
          )}
          {failedAt && !state.loading && (
            <div className="absolute left-3 top-3 flex max-w-[min(420px,calc(100%-120px))] gap-2 rounded-md border bg-popover px-3 py-2 text-small shadow-popover">
              <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" />
              <span>
                <span className="font-medium">{t("重建失败 · ", "Rebuild failed · ")}</span>
                {t(
                  `这组参数做到「${failedFeature?.name ?? ""} ${failedFeature?.title ?? ""}」就失败了，模型停在上一步。`,
                  `With these values the rebuild fails at “${featureName(failedFeature?.name ?? "")} ${failedFeature?.title ?? ""}”, so the model stops at the step before.`,
                )}
                <button type="button" className="ml-1 underline underline-offset-4" onClick={() => setTab("params")}>
                  {t("为什么", "Why")}
                </button>
              </span>
            </div>
          )}
          {intro && (
            <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center">
              <Button
                variant="primary"
                size="lg"
                className="pointer-events-auto rounded-full px-5 shadow-popover"
                onClick={() => {
                  setStarted(true)
                  goTo(0)
                  pb.play()
                }}
              >
                <Play />
                {t("从头播放：一步步建出来", "Play from the start: build it step by step")}
              </Button>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col gap-2">
            <PausedHint pb={pb} onPlay={() => pb.play()} />
            {!intro && !pb.atEnd && <Caption key={at} pb={pb} text={f.why} clip={clips?.[at]} voiceAt={voiceAt} />}
            <div data-transport className="pointer-events-auto">
              <Transport
                pb={{
                  ...pb,
                  toggle: () => {
                    setStarted(true)
                    toggle()
                  },
                }}
                // Under each segment the operation (草图 → 旋转 → 圆角 …): the bar reads as the build order.
                steps={m.features.map((x, i) => ({
                  title: `${featureName(x.name)} · ${x.title}`,
                  label: featureName(x.name).replace(/\d+$/, ""),
                  failed: i === failedIndex,
                  disabled: i >= available && i !== failedIndex,
                }))}
                end={idea ? t("思路卡", "Idea card") : undefined}
                voice={clips?.some(Boolean) ? { muted, onMuted: setMuted } : undefined}
              />
            </div>
          </div>
        </Viewport>
      </div>
    </Shell>
  )
}

/** One sandbox parameter's values as buttons; the ones that fail with the other values are dashed. */
function ParamChoices({ m, param: p, values, onPick, bare }: { m: PartManifest; param: PartManifest["params"][number]; values: Record<string, number>; onPick: (v: number) => void; bare?: boolean }) {
  const grid = m.params.filter((x) => x.values.length)
  return (
    <div data-testid={bare ? undefined : `step-param-${p.id}`}>
      {!bare && <div className="text-small font-medium">{p.label}</div>}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {p.values.map((val) => {
          const probe = { ...values, [p.id]: val }
          const key = grid
            .map((g) => g.id)
            .sort()
            .map((id) => `${id}-${Number(probe[id].toPrecision(6))}`)
            .join("_")
          const ok = m.variants[key]?.ok
          return (
            <button
              key={val}
              type="button"
              onClick={() => onPick(val)}
              aria-pressed={values[p.id] === val}
              className={cn(
                "h-7 min-w-12 rounded-sm border px-2 font-mono text-caption tabular transition-colors duration-(--duration-fast) hover:bg-accent",
                values[p.id] === val && "border-primary bg-selected text-foreground",
                !ok && "border-dashed text-destructive",
              )}
              title={ok ? undefined : t("这个组合会失败", "This combination fails")}
            >
              {val}
              {p.unit && <span className="text-faint-foreground">{p.unit}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ assembly

/** A part's name on the play bar: the name without its size (「灯杆 Ø20」 → 「灯杆」, "Coin cell CR2032" → "Coin cell"). */
const shortName = (name: string) => (isEn ? name.replace(/(\s+\S*\d\S*)+$/, "") : name.split(" ")[0]) || name

function AssemblyTeardown({ manifest: m }: { manifest: AssemblyManifest }) {
  const scene = React.useRef<BakedAssemblyScene | null>(null)
  const [ready, setReady] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [explode, setExplode] = React.useState(0)
  const [hover, setHover] = React.useState<string | null>(null)
  const [section, setSection] = React.useState(false)
  const [cut, setCut] = React.useState(0)
  const [range, setRange] = React.useState<[number, number]>([-40, 40])
  const [joints, setJoints] = React.useState<Record<string, number>>({})
  const moving = m.parts.filter((p) => p.motion)
  const parts = React.useMemo(() => [...m.parts].sort((a, b) => a.order - b.order), [m])
  const count = parts.length
  const total = m.parts.reduce((n, p) => n + p.qty, 0)
  const idea = TEARDOWN_IDEAS[m.id]

  // Played in assembly order (docs/dev/lesson-authoring.md): each step puts one part on,
  // the way it really goes on, and says why it is made the way it is.
  const clips = useVoice("teardown", m.id, parts.map((p) => p.note))
  const [muted, setMuted] = useMuted()
  const still = React.useRef(false)
  const pb = usePlayback({
    count,
    hasEnd: Boolean(idea),
    seconds: (i) => (clips?.[i] ? clips[i]!.duration + AFTER_CLIP : readingSeconds(parts[i]?.note)),
    onStep: (i) => {
      const s = scene.current
      if (!s) return
      setExplode(0)
      // The first part: the whole kit apart, framed once; the camera stays while it goes together.
      if (i === 0) void s.frameApart(!still.current)
      s.buildTo(i, { animate: !still.current })
      if (i >= count) void s.frame(!still.current)
    },
    // Opens on the finished thing; 「从头播放」 goes back to the first part.
    initial: count - 1,
  })
  React.useLayoutEffect(() => {
    still.current = pb.still
  })
  const [started, setStarted] = React.useState(false)
  const { goTo, toggle, pause, interrupt } = pb
  const voiceAt = useStepAudio(pb, clips, muted)
  const at = Math.min(pb.step, count - 1)
  const part = parts[at]
  const intro = !started && !pb.still && !pb.playing && pb.step === count - 1 && ready
  React.useEffect(() => {
    if (started && pb.step >= count - 1) markDone(m.id)
  }, [started, pb.step, count, m.id])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest("input, textarea, [role=tab], [role=slider], [role=switch]")) return
      if (e.key === " " && !el.closest("button, a")) {
        e.preventDefault()
        setStarted(true)
        toggle()
      }
      if (e.key === "ArrowDown" || e.key === "ArrowRight") goTo(pb.step + 1)
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") goTo(pb.step - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [goTo, toggle, pb.step])

  /** A part picked (in the view or the list): its step, paused there. */
  const pick = React.useRef((id: string | null) => void id)
  React.useLayoutEffect(() => {
    pick.current = (id) => {
      const i = parts.findIndex((p) => p.id === id)
      if (i < 0) return
      pause()
      goTo(i)
    }
  })

  const onReady = React.useCallback(
    (v: Viewer) => {
      // Disposal happens long after this render: keep it in an object instead of reassigning locals.
      const life = { alive: true, cleanup: () => {} }
      loadGlb(m.id, m.file).then(
        (glb) => {
          if (!life.alive) return
          const s = new BakedAssemblyScene(v, m, glb as THREE.Group)
          scene.current = s
          setRange(s.sectionRange())
          setReady(true)
          const el = v.renderer.domElement
          const down = { x: 0, y: 0, on: false }
          const move = (e: PointerEvent) => {
            if (e.buttons) return
            const id = s.pickPart(e)
            s.setHover(id)
            setHover(id)
            el.style.cursor = id ? "pointer" : ""
          }
          const press = (e: PointerEvent) => Object.assign(down, { x: e.clientX, y: e.clientY, on: true })
          const click = (e: PointerEvent) => {
            if (!down.on || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return
            down.on = false
            pick.current(s.pickPart(e))
          }
          el.addEventListener("pointermove", move)
          el.addEventListener("pointerdown", press)
          el.addEventListener("pointerup", click)
          life.cleanup = () => {
            el.removeEventListener("pointermove", move)
            el.removeEventListener("pointerdown", press)
            el.removeEventListener("pointerup", click)
            s.dispose()
          }
        },
        (e) => life.alive && setError(e instanceof Error ? e.message : String(e)),
      )
      return () => {
        life.alive = false
        life.cleanup()
        scene.current = null
      }
    },
    [m],
  )

  /** The learner's own explode: the whole thing apart by that much (the step's build waits). */
  const onExplode = (f: number) => {
    interrupt()
    setExplode(f)
    scene.current?.assembled()
    scene.current?.setExplode(f)
  }

  return (
    <Shell
      title={m.title}
      meta={t(`案例拆解 · 装配 · ${m.parts.length} 种 ${total} 个零件`, `Teardown · assembly · ${total} parts, ${m.parts.length} distinct`)}
      actions={
        <ToggleLabel
          label={t("剖切", "Section")}
          hint={t("切开看零件怎么配合", "Cut it open to see how the parts fit")}
          checked={section}
          onChange={(v) => {
            setSection(v)
            scene.current?.setSection(v ? cut : null)
          }}
        />
      }
      left={
        <div className="p-2">
          <div className="flex items-center px-2 pb-1 pt-1 text-small font-medium text-muted-foreground">
            <span className="flex-1">{t("零件清单", "Parts list")}</span>
            <span className="text-caption font-normal">{t("装配顺序", "Assembly order")}</span>
          </div>
          {parts.map((p, i) => (
            <button
              key={p.id}
              type="button"
              aria-current={i === at && !pb.atEnd ? "step" : undefined}
              onMouseEnter={() => {
                scene.current?.setHover(p.id)
                setHover(p.id)
              }}
              onMouseLeave={() => {
                scene.current?.setHover(null)
                setHover(null)
              }}
              onClick={() => pick.current(p.id)}
              className={cn(
                "flex h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-body transition-colors duration-(--duration-fast) focus-inset hover:bg-accent",
                hover === p.id && "bg-accent",
                i === at && !pb.atEnd && "bg-selected",
              )}
            >
              <span className="w-4 text-right font-mono text-caption tabular text-faint-foreground">{p.order}</span>
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {p.qty > 1 && <span className="text-small tabular text-muted-foreground">×{p.qty}</span>}
            </button>
          ))}
        </div>
      }
      right={
        <div className="p-4">
          {pb.atEnd && idea ? (
            <IdeaCard idea={idea}>
              {m.notes.length > 0 && (
                <div className="border-t pt-4">
                  <div className="text-small font-medium text-muted-foreground">{t("这件东西里的设计规则", "Design rules at work here")}</div>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-body">
                    {m.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                  <SourceLink path={m.source} label={t("build123d 源码", "build123d source")} className="mt-4" />
                </div>
              )}
            </IdeaCard>
          ) : (
            part && (
              <div key={part.id} className="animate-fade-in">
                <div className="text-small text-muted-foreground">{t(`第 ${at + 1} 步，共 ${count} 步`, `Step ${at + 1} of ${count}`)}</div>
                <h2 className="mt-1 text-title font-semibold">
                  {part.name}
                  {part.qty > 1 && <span className="ml-1.5 font-normal tabular text-muted-foreground">×{part.qty}</span>}
                </h2>
                {/* A narrow screen reads the words here (the subtitles over the view only follow the voice). */}
                {!followsVoice(pb, clips?.[at]) && <p className="mt-3 text-reading lg:hidden">{part.note}</p>}
                <dl className={cn("mt-3 grid gap-y-1.5 text-body", isEn ? "grid-cols-[80px_1fr]" : "grid-cols-[64px_1fr]")}>
                  <dt className="text-muted-foreground">{t("材料", "Material")}</dt>
                  <dd>{part.material}</dd>
                  <dt className="text-muted-foreground">{t("工艺", "Process")}</dt>
                  <dd>{part.process}</dd>
                </dl>
                {part.model && (
                  <Button asChild variant="secondary" size="sm" className="mt-4">
                    <Link to={`/learn/teardown/${part.model}`}>{t("看这个零件的特征树", "See this part's feature tree")}</Link>
                  </Button>
                )}
              </div>
            )
          )}

          {/* The whole thing's own numbers: always there; touching them pauses. */}
          <section aria-label={t("调一调", "Try the numbers")} className="mt-5 space-y-3 rounded-lg border p-3" onPointerDownCapture={() => interrupt()} onKeyDownCapture={() => interrupt()}>
            <div className="flex items-center gap-1.5 text-small font-medium text-muted-foreground [&_svg]:size-3.5">
              <SlidersHorizontal />
              {t("调一调", "Try the numbers")}
              <span className="ml-auto font-normal text-faint-foreground">{t("动一下就暂停", "Touching pauses")}</span>
            </div>
            <label className="flex items-center gap-3 text-small font-medium">
              {t("爆炸", "Explode")}
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explode}
                disabled={!ready}
                onChange={(e) => onExplode(Number(e.target.value))}
                onPointerUp={() => scene.current?.frame()}
                className="h-5 flex-1 cursor-pointer accent-primary"
              />
              <span className="w-9 text-right font-mono text-caption tabular text-muted-foreground">{Math.round(explode * 100)}%</span>
            </label>
            {section && (
              <label className="flex items-center gap-3 text-small font-medium">
                {t("剖切位置", "Section position")}
                <input
                  type="range"
                  min={range[0]}
                  max={range[1]}
                  step={0.5}
                  value={cut}
                  onChange={(e) => {
                    const x = Number(e.target.value)
                    setCut(x)
                    scene.current?.setSection(x)
                  }}
                  className="h-5 flex-1 cursor-pointer accent-primary"
                />
              </label>
            )}
            {moving.map((p) => (
              <label key={p.id} className="flex items-center gap-3 text-small font-medium">
                {p.motion!.label}
                <input
                  type="range"
                  min={p.motion!.min}
                  max={p.motion!.max}
                  step={1}
                  value={joints[p.id] ?? 0}
                  disabled={!ready}
                  onChange={(e) => {
                    const a = Number(e.target.value)
                    setJoints((j) => ({ ...j, [p.id]: a }))
                    scene.current?.setMotion(p.id, a)
                  }}
                  className="h-5 flex-1 cursor-pointer accent-primary"
                />
                <span className="w-9 text-right font-mono text-caption tabular text-muted-foreground">{joints[p.id] ?? 0}°</span>
              </label>
            ))}
            <p className="text-caption text-faint-foreground">
              {t("零件沿真实的拆卸方向分开；打开右上角的剖切，看零件之间怎么配合、怎么固定。", "Parts move apart the way they really come off; turn on the section (top right) to see how they fit and what holds them.")}
            </p>
          </section>
        </div>
      }
    >
      {/* Reaching into the model pauses on this step; turning the view doesn't (the camera is the learner's, CameraHeld). */}
      <div className="absolute inset-0" onPointerDownCapture={(e) => pressPauses(e.target) && interrupt()}>
        {/* The triad by the view cube: the bottom edge is the subtitles' and the bar's. */}
        <Viewport className="absolute inset-0" onReady={onReady} triadBesideCube>
          <CameraHeld />
          {!ready && !error && (
            <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-md border bg-popover px-3 py-1.5 text-small shadow-popover">
              <Spinner />
              {t("正在加载装配", "Loading the assembly")}
            </div>
          )}
          {error && (
            <div className="absolute left-3 top-3">
              <StateView size="sm" kind="error" description={error} />
            </div>
          )}
          {intro && (
            <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center">
              <Button
                variant="primary"
                size="lg"
                className="pointer-events-auto rounded-full px-5 shadow-popover"
                onClick={() => {
                  setStarted(true)
                  goTo(0)
                  pb.play()
                }}
              >
                <Play />
                {t("从头播放：一个个装上去", "Play from the start: put it together part by part")}
              </Button>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col gap-2">
            <PausedHint pb={pb} onPlay={() => pb.play()} />
            {!intro && !pb.atEnd && part && <Caption key={at} pb={pb} text={part.note} clip={clips?.[at]} voiceAt={voiceAt} />}
            <div data-transport className="pointer-events-auto">
              <Transport
                pb={{
                  ...pb,
                  toggle: () => {
                    setStarted(true)
                    toggle()
                  },
                }}
                // Under each segment the part that goes on: the bar reads as the assembly order.
                steps={parts.map((p) => ({ title: p.qty > 1 ? `${p.name} ×${p.qty}` : p.name, label: shortName(p.name), disabled: !ready }))}
                end={idea ? t("思路卡", "Idea card") : undefined}
                voice={clips?.some(Boolean) ? { muted, onMuted: setMuted } : undefined}
              />
            </div>
          </div>
        </Viewport>
      </div>
    </Shell>
  )
}
