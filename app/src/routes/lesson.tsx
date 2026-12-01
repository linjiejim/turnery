import * as React from "react"
import { Link, useParams } from "react-router"
import { StateView } from "@/components/ui/state"
import { Spinner } from "@/components/ui/spinner"
import { PlayLesson } from "@/components/play/play-lesson"
import { lessonMeta } from "@/content/lessons"
import { learnPath } from "@/lib/learn-paths"
import type { LessonDef } from "@/content/lessons/types"
import { t } from "@/lib/i18n"

/**
 * A lesson page: loads the lesson and plays it step by step over the 3D view (PlayLesson,
 * docs/specs/2026-11-30-lesson-playback.md).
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
      <div className="grid h-[calc(100dvh-3rem)] place-items-center">
        <StateView kind="empty" title={t("没有这节课", "No such lesson")} action={<Link to={learnPath.home}>{t("回到学习首页", "Back to Learn")}</Link>} />
      </div>
    )
  if (error)
    return (
      <div className="grid h-[calc(100dvh-3rem)] place-items-center">
        <StateView kind="error" description={t("课程没加载出来。", "The lesson didn't load.")} onRetry={() => location.reload()} />
      </div>
    )
  if (!def)
    return (
      <div className="grid h-[calc(100dvh-3rem)] place-items-center">
        <Spinner label={t("正在加载课程", "Loading the lesson")} />
      </div>
    )
  return <PlayLesson key={def.id} def={def} />
}
