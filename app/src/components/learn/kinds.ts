import { Box, FileText, Layers } from "lucide-react"
import type { TocKind } from "@/content/toc"
import { t } from "@/lib/i18n"

/** How each kind of item is shown: its icon and its name. */
export const KIND_ICON: Record<TocKind, typeof Box> = { lesson: Box, card: FileText, teardown: Layers }
export const KIND_LABEL: Record<TocKind, string> = { lesson: t("互动课", "Lesson"), card: t("图文卡", "Card"), teardown: t("拆解", "Teardown") }
