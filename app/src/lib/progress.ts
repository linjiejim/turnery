import { useSyncExternalStore } from "react"
import { lessonForCode } from "@/content/lessons"
import { CARDS } from "@/content/cards"
import { ALL_LESSONS } from "@/content/curriculum"
import { t } from "@/lib/i18n"

/**
 * Learning progress, kept locally. Lessons and 图文卡 are marked done by curriculum id ("1.1.3");
 * teardowns by model id; workbench practices by `practice:<id>`. Quiz records are keyed by lesson id,
 * or `card:<code>` for cards. With the optional account (src/auth/), what is done also syncs: see
 * "The account's copy" below.
 */
type QuizRecord = { score: number; total: number; at: number }
type Progress = {
  done: string[]
  /** When each was finished (ms), for the account's copy. Older progress has none: it counts as now. */
  doneAt?: Record<string, number>
  last?: string
  quiz?: Record<string, QuizRecord[]>
}

const KEY = "arbor:progress"
/** Before the site was called Arbor: read once, moved to KEY, then removed. The key keeps the `arbor:` prefix after the rename to Turnery, so nobody loses progress. */
const OLD_KEY = "featuretree:progress"
const listeners = new Set<() => void>()
let cache: Progress | null = null

function read(): Progress {
  if (cache) return cache
  try {
    const old = localStorage.getItem(KEY) === null ? localStorage.getItem(OLD_KEY) : null
    if (old !== null) {
      localStorage.setItem(KEY, old)
      localStorage.removeItem(OLD_KEY)
    }
    cache = JSON.parse(localStorage.getItem(KEY) ?? "") as Progress
  } catch {
    cache = { done: [] }
  }
  if (!Array.isArray(cache.done)) cache = { done: [] }
  return cache
}

function write(p: Progress) {
  cache = p
  localStorage.setItem(KEY, JSON.stringify(p))
  listeners.forEach((l) => l())
}

export function markDone(id: string) {
  const p = read()
  if (p.done.includes(id)) return
  const at = Date.now()
  write({ ...p, done: [...p.done, id], doneAt: { ...p.doneAt, [id]: at }, last: id })
  const key = toAccountKey(id)
  if (key) changeListeners.forEach((l) => l(key, at))
}

// ---------------------------------------------------------------- the account's copy

/*
 * The account center keeps, per site and person, `done: { key: when }` (Ohmwork's worker/README.md):
 * keys are 1–128 of lowercase letters, digits and `. _ / -`. Outline codes and model ids fit as they
 * are; a practice's `practice:<id>` becomes `practice/<id>`. Quiz records (and the reviews due they
 * drive) and "where you were" stay on this device: the account has no place for them.
 */
export type DoneMap = Record<string, number>
export type PendingChanges = Record<string, number | null>

const OWNER_KEY = "turnery:progress-owner"
const PENDING_KEY = "turnery:progress-pending"
const ACCOUNT_KEY = /^[a-z0-9][a-z0-9._/-]{0,127}$/
const changeListeners = new Set<(key: string, value: number | null) => void>()

/** A progress id as the account center's key, or null when it can't be one (it stays local). */
export function toAccountKey(id: string): string | null {
  const key = id.startsWith("practice:") ? `practice/${id.slice("practice:".length)}` : id
  return ACCOUNT_KEY.test(key) ? key : null
}
export const fromAccountKey = (key: string) => (key.startsWith("practice/") ? `practice:${key.slice("practice/".length)}` : key)

/** What is done here, as the account keeps it. */
export function readDoneSnapshot(): DoneMap {
  const p = read()
  const now = Date.now()
  const out: DoneMap = {}
  for (const id of p.done) {
    const key = toAccountKey(id)
    if (key) out[key] = p.doneAt?.[id] ?? now
  }
  return out
}

/**
 * The account's copy becomes what is done here (signed in, after merging): ids the account can't hold
 * stay, as do the quiz records and where you were. No change events: this didn't happen here.
 */
export function replaceProgress(done: DoneMap, owner: string) {
  setProgressOwner(owner)
  const p = read()
  const local = p.done.filter((id) => !toAccountKey(id))
  const ids = Object.keys(done).map(fromAccountKey)
  const doneAt: Record<string, number> = {}
  for (const [key, at] of Object.entries(done)) doneAt[fromAccountKey(key)] = at
  for (const id of local) if (p.doneAt?.[id]) doneAt[id] = p.doneAt[id]
  write({ ...p, done: [...local, ...ids], doneAt })
}

/** Whose progress this browser holds: an account id once synced, null for a guest's. */
export function readProgressOwner(): string | null {
  try {
    return localStorage.getItem(OWNER_KEY)
  } catch {
    return null
  }
}

function setProgressOwner(owner: string | null) {
  try {
    if (owner) localStorage.setItem(OWNER_KEY, owner)
    else localStorage.removeItem(OWNER_KEY)
  } catch {
    /* storage blocked */
  }
}

/** Changes made while the account couldn't be reached, waiting to be sent. */
export function readPendingChanges(): PendingChanges {
  try {
    const parsed = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "{}")
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as PendingChanges) : {}
  } catch {
    return {}
  }
}

export function writePendingChanges(changes: PendingChanges) {
  try {
    if (Object.keys(changes).length === 0) localStorage.removeItem(PENDING_KEY)
    else localStorage.setItem(PENDING_KEY, JSON.stringify(changes))
  } catch {
    /* storage blocked */
  }
}

/** Something was finished here (with its account key and time): the account store sends it on. */
export function onLocalProgressChange(cb: (key: string, value: number | null) => void) {
  changeListeners.add(cb)
  return () => {
    changeListeners.delete(cb)
  }
}

export function markVisited(id: string) {
  const p = read()
  if (p.last !== id) write({ ...p, last: id })
}

export function useProgress() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
    read,
  )
}

/** Quiz results drive the review list (spaced repetition: 1 day, 1 week, 3 weeks). */
export function recordQuiz(lessonId: string, score: number, total: number) {
  const p = read()
  const quiz = { ...(p.quiz ?? {}) }
  quiz[lessonId] = [...(quiz[lessonId] ?? []), { score, total, at: Date.now() }]
  write({ ...p, quiz })
}

/** Quiz-record key of a 图文卡. */
export const cardQuizKey = (code: string) => `card:${code}`

/**
 * The learning path in curriculum order: interactive lessons and 图文卡.
 * A lesson that covers several codes appears once, at its first code.
 * Teardowns are references, not steps, so they stay out.
 */
const PATH: { to: string; codes: string[] }[] = (() => {
  const out: { to: string; codes: string[] }[] = []
  const seen = new Set<string>()
  for (const { id } of ALL_LESSONS) {
    const lesson = lessonForCode(id)
    const step = lesson
      ? { to: `/learn/lesson/${lesson.id}`, codes: lesson.codes }
      : CARDS.some((c) => c.code === id)
        ? { to: `/learn/card/${id}`, codes: [id] }
        : null
    if (step && !seen.has(step.to)) {
      seen.add(step.to)
      out.push(step)
    }
  }
  return out
})()

/** The next step to open: the first lesson or card in curriculum order not yet finished. */
export function useContinue(): { to: string; label: string } {
  const p = useProgress()
  const started = p.done.length > 0
  const next = PATH.find((step) => !step.codes.every((c) => p.done.includes(c)))
  if (!next) return { to: "/learn", label: t("复习", "Review") }
  return { to: next.to, label: started ? t("继续学习", "Continue") : t("开始第一课", "Start the first lesson") }
}

const DAY = 24 * 3600 * 1000
/** Review after 1 day, 1 week, 3 weeks; a quiz with mistakes comes back the next day. */
const INTERVALS = [1, 7, 21]

export type ReviewItem = { lessonId: string; dueAt: number; reason: string }

export function reviewDue(p: Progress, now = Date.now()): ReviewItem[] {
  const out: ReviewItem[] = []
  for (const [lessonId, records] of Object.entries(p.quiz ?? {})) {
    const last = records[records.length - 1]
    if (!last) continue
    const perfectRuns = records.filter((r) => r.score === r.total).length
    if (perfectRuns >= INTERVALS.length && last.score === last.total) continue
    const days = last.score < last.total ? 1 : INTERVALS[Math.min(perfectRuns - 1, INTERVALS.length - 1)]
    const dueAt = last.at + days * DAY
    if (dueAt <= now) out.push({ lessonId, dueAt, reason: last.score < last.total ? t("上次有题答错", "Missed a question last time") : t(`距上次 ${days} 天`, days === 1 ? "1 day since last time" : `${days} days since last time`) })
  }
  return out.sort((a, b) => a.dueAt - b.dueAt)
}
