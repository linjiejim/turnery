import * as React from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { ArrowLeft } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { StateView } from "@/components/ui/state"
import { Spinner } from "@/components/ui/spinner"
import { Viewport } from "@/components/viewport"
import { OpTerm } from "@/components/op-term"
import { Note, Quiz, StepBar, TaskCard } from "@/components/lesson-ui"
import { markDone, markVisited, recordQuiz, useProgress } from "@/lib/progress"
import { practiceFor } from "@/content/practice"
import { practiceKey } from "@/studio/practice-state"
import { Badge } from "@/components/ui/badge"
import { lessonMeta } from "@/content/lessons"
import { chapterOfItem, neighbours } from "@/content/toc"
import { ContentsButton } from "@/components/learn/learn-layout"
import { SiteSearch } from "@/components/site-search"
import { learnPath } from "@/lib/learn-paths"
import type { LessonController, LessonDef } from "@/content/lessons/types"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"

/**
 * Lesson player: text on the left, model on the right (stacked on phones).
 * Each step sets a key view, asks for one small task in the viewport, and
 * the last step is a short quiz with explanatory feedback.
 */
/** Lesson files not yet in the registry still open in dev at /lesson/<file-name>. */
const lessonFiles = import.meta.glob<{ default: LessonDef<any, any> }>(["../content/lessons/*.tsx"]) // eslint-disable-line @typescript-eslint/no-explicit-any

export function LessonPage() {
  const { id } = useParams()
  // Memoised on id: a fresh object every render would re-run the loader effect forever.
  const meta = React.useMemo(() => {
    const registered = lessonMeta(id)
    if (registered) return registered
    const devFile = import.meta.env.DEV ? lessonFiles[`../content/lessons/${id}.tsx`] : undefined
    return devFile ? { id: id!, codes: [], title: id!, track: "T1" as const, minutes: 5, gist: "", load: devFile } : undefined
  }, [id])
  // The result remembers which lesson it belongs to, so a new id shows the spinner without resetting state in the effect.
  const [loaded, setLoaded] = React.useState<{ meta: typeof meta; def: LessonDef<any, any> | null; error: boolean } | null>(null) // eslint-disable-line @typescript-eslint/no-explicit-any
  React.useEffect(() => {
    if (!meta) return
    let alive = true
    meta.load().then(
      (m) => alive && setLoaded({ meta, def: m.default, error: false }),
      () => alive && setLoaded({ meta, def: null, error: true }),
    )
    return () => {
      alive = false
    }
  }, [meta])
  const current = loaded?.meta === meta ? loaded : null
  const def = current?.def ?? null
  const error = current?.error ?? false
  if (!meta)
    return (
      <div className="grid h-dvh place-items-center">
        <StateView kind="empty" title={t("没有这节课", "No such lesson")} action={<Link to={learnPath.home}>{t("回到学习首页", "Back to Learn")}</Link>} />
      </div>
    )
  if (error)
    return (
      <div className="grid h-dvh place-items-center">
        <StateView kind="error" description={t("课程没加载出来。", "The lesson didn't load.")} onRetry={() => location.reload()} />
      </div>
    )
  if (!def)
    return (
      <div className="grid h-dvh place-items-center">
        <Spinner label={t("正在加载课程", "Loading the lesson")} />
      </div>
    )
  return <Player key={def.id} def={def} />
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Player({ def }: { def: LessonDef<any, LessonController<any>> }) {
  const navigate = useNavigate()
  const ctrl = React.useRef<LessonController<unknown> | null>(null)
  const [controller, setController] = React.useState<LessonController<unknown> | null>(null)
  const [state, setState] = React.useState<unknown>(null)
  const [search] = useSearchParams()
  const [step, setStep] = React.useState(() => (search.get("quiz") ? def.steps.length : 0))
  const [quizDone, setQuizDone] = React.useState(false)
  const total = def.steps.length + 1
  const isQuiz = step === def.steps.length
  const meta = lessonMeta(def.id) ?? { minutes: 5 }
  // Next in the contents, whatever its kind (a card, a teardown); the chapter to go back to.
  const here = learnPath.lesson(def.id)
  const nextItem = neighbours(here).next
  const chapter = chapterOfItem(here)

  React.useEffect(() => markVisited(def.codes[0]), [def])

  const onReady = React.useCallback(
    (v: Viewer) => {
      const c = def.create(v, (s) => setState(s))
      ctrl.current = c
      setController(c)
      setState(c.state)
      c.enter(search.get("quiz") ? def.steps.length - 1 : 0)
      return () => {
        c.dispose()
        ctrl.current = null
        setController(null)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [def],
  )

  const go = React.useCallback(
    (i: number) => {
      const n = Math.max(0, Math.min(total - 1, i))
      setStep(n)
      ctrl.current?.enter(Math.min(n, def.steps.length - 1))
    },
    [total, def],
  )

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest("input, textarea, [contenteditable]")) return
      if (e.key === "ArrowRight") go(step + 1)
      if (e.key === "ArrowLeft") go(step - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go, step])

  const finishQuiz = React.useCallback(
    (score: number) => {
      setQuizDone(true)
      recordQuiz(def.id, score, def.quiz.length)
    },
    [def],
  )

  const s = def.steps[Math.min(step, def.steps.length - 1)]
  const done = !isQuiz && state && s.task ? s.task.done(state) : true
  const ctx = state && controller ? { s: state, c: controller } : null

  return (
    <div className="flex h-dvh flex-col bg-background">
      <SiteSearch />
      <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <ContentsButton />
        <IconButton label={chapter ? t(`返回「${chapter.title}」`, `Back to ${chapter.title}`) : t("返回学习", "Back to Learn")} onClick={() => navigate(chapter?.to ?? learnPath.home)}>
          <ArrowLeft />
        </IconButton>
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-body font-semibold">{def.title}</span>
          <span className="text-small text-faint-foreground max-sm:hidden">
            {t(`约 ${meta.minutes} 分钟`, `About ${meta.minutes} min`)}
          </span>
        </div>
        <StepBar titles={[...def.steps.map((x) => x.title), t("小测", "Quiz")]} current={step} onJump={go} className="mx-auto max-sm:hidden" />
        <span className="ml-auto pr-2 text-small tabular text-muted-foreground sm:ml-0">
          {step + 1} / {total}
        </span>
      </header>

      <div className="flex min-h-0 flex-1 max-md:flex-col-reverse">
        <aside className="flex w-[400px] shrink-0 flex-col border-r max-md:h-[50dvh] max-md:w-full max-md:border-r-0 max-md:border-t">
          <div key={step} className="min-h-0 flex-1 animate-fade-in overflow-y-auto px-5 py-5">
            <div className="text-small text-muted-foreground">{isQuiz ? t("最后", "Last") : t(`第 ${step + 1} 步`, `Step ${step + 1}`)}</div>
            <h1 className="mt-1 text-title font-semibold">{isQuiz ? t("小测", "Quiz") : s.title}</h1>
            {isQuiz ? (
              <>
                <p className="mt-3 text-reading">
                  {t("答完就完成本课。每题都有解释，答错也有收获。", "Answer every question to finish the lesson. Each one comes with an explanation, so a wrong answer still teaches you something.")}
                </p>
                <Quiz items={def.quiz} onDone={finishQuiz} />
                <PracticeLinks lesson={def.id} />
                {quizDone && (
                  <div className="mt-6 rounded-lg border p-4">
                    <div className="text-heading font-semibold">{t("本课要点", "Takeaways")}</div>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-body text-muted-foreground">
                      {def.takeaways.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                    {def.next && (
                      <div className="mt-3 text-small text-muted-foreground">
                        {t("接着看", "Read next:")}{" "}
                        <Link to={def.next.to} className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                          {def.next.label}
                        </Link>
                        {t("：", ": ")}
                        {def.next.text}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="mt-3 space-y-3 text-reading text-foreground">{s.body}</div>
                {s.task && state != null && <TaskCard done={s.task.done(state)}>{s.task.label}</TaskCard>}
                {ctx && s.extra?.(ctx)}
                {s.note && <Note title={s.noteTitle}>{s.note}</Note>}
                {s.terms && (
                  <div className="mt-6">
                    <div className="mb-2 text-small text-faint-foreground">{t("本步用到", "Used in this step")}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {s.terms.map((term) => (
                        <OpTerm key={term} id={term} />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2 border-t px-4 py-3">
            <Button variant="secondary" disabled={step === 0} onClick={() => go(step - 1)}>
              {t("上一步", "Back")}
            </Button>
            {isQuiz ? (
              <Button
                variant="primary"
                className="flex-1"
                disabled={!quizDone}
                onClick={() => {
                  for (const c of def.codes) markDone(c)
                  navigate(nextItem?.to ?? chapter?.to ?? learnPath.home)
                }}
              >
                {nextItem ? t("完成，下一节", "Done, next") : t("完成本课", "Finish the lesson")}
              </Button>
            ) : (
              <Button variant={done ? "primary" : "secondary"} className="flex-1" onClick={() => go(step + 1)}>
                {done ? t("下一步", "Next") : t("先跳过", "Skip for now")}
              </Button>
            )}
          </div>
        </aside>

        <Viewport className="min-h-0 flex-1" onReady={onReady} triad={def.triad !== false}>
          {ctx && def.overlay?.(ctx)}
        </Viewport>
      </div>
    </div>
  )
}

/** 「去工作台练一练」: the lesson's practices, each opening the workbench with its task. */
function PracticeLinks({ lesson }: { lesson: string }) {
  const progress = useProgress()
  const list = practiceFor(lesson)
  if (!list.length) return null
  return (
    <div className="mt-6 space-y-2">
      <div className="text-small text-faint-foreground">{t("去工作台练一练", "Practice in the Workbench")}</div>
      {list.map((p) => {
        const done = progress.done.includes(practiceKey(p.id))
        return (
          <Link key={p.id} to={`/studio?practice=${p.id}`} className="block rounded-lg border p-3 transition-colors duration-(--duration-fast) hover:bg-accent">
            <div className="flex items-center gap-2">
              <span className="text-body font-medium">{p.title}</span>
              {done && <Badge tone="success">{t("已完成", "Done")}</Badge>}
            </div>
            <p className="mt-1 text-small text-muted-foreground">{p.task}</p>
          </Link>
        )
      })}
    </div>
  )
}
