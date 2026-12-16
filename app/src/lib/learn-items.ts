import { LESSONS } from "@/content/lessons"
import { START_ROUTE } from "@/content/start"

/**
 * Small helpers for what the learning section lists, without curriculum codes on screen. The codes stay
 * in addresses and as anchors (/learn/1.2#1.2.5), where links from the atlas land.
 */

/** 「基准面：一切几何的参照」 → 「基准面」: the name, without the subtitle. */
export const shortTitle = (title: string) => title.split(/[：:]/)[0].trim()

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id)

/** A lesson counts as done once every curriculum entry it covers is. */
export const lessonDone = (codes: string[], done: string[]) => codes.length > 0 && codes.every((c) => done.includes(c))

/**
 * The start route's length, to the nearest 5 minutes: summed from its lessons' own minutes (measured from
 * their narration), so the line under the route's heading stays true when a lesson changes.
 */
export const startRouteMinutes = () => Math.round(START_ROUTE.reduce((n, id) => n + (lessonById(id)?.minutes ?? 0), 0) / 5) * 5
