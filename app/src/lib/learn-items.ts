import { LESSONS } from "@/content/lessons"

/**
 * Small helpers for what the learning section lists, without curriculum codes on screen. The codes stay
 * in addresses and as anchors (/learn/1.2#1.2.5), where links from the atlas land.
 */

/** 「基准面：一切几何的参照」 → 「基准面」: the name, without the subtitle. */
export const shortTitle = (title: string) => title.split(/[：:]/)[0].trim()

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id)

/** A lesson counts as done once every curriculum entry it covers is. */
export const lessonDone = (codes: string[], done: string[]) => codes.length > 0 && codes.every((c) => done.includes(c))
