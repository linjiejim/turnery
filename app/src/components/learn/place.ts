import { useLocation } from "react-router"
import { CHAPTERS, chapterOfItem, STAGES } from "@/content/toc"

/** Where the reader is in the learning section, from the address: the page, its chapter and stage. */
export function useTocPlace() {
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, "") || "/"
  const chapter = CHAPTERS.find((c) => c.to === path) ?? chapterOfItem(path)
  return { path, chapter, stage: chapter ? STAGES.find((s) => s.id === chapter.stage) : undefined }
}
