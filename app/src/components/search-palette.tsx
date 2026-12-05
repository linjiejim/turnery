import { useNavigate } from "react-router"
import { BookA, BookOpen, Download, Home, Layers, LayoutTemplate, ListTree, PencilRuler, Shapes } from "lucide-react"
import { KIND_ICON, KIND_LABEL } from "@/components/learn/kinds"
import { CommandGroup, CommandItem, CommandPalette } from "@/components/ui/command-palette"
import { OpIcon } from "@/components/op-icon"
import { CHAPTERS, ITEMS, stageOf, chapterOfItem } from "@/content/toc"
import { OPS } from "@/content/ops"
import { TERMS } from "@/content/terms"
import { learnPath } from "@/lib/learn-paths"
import { t } from "@/lib/i18n"

/**
 * What ⌘K searches (components/site-search.tsx opens it): every lesson, card and teardown in the
 * contents, the chapters, the modeling commands (matched by their names in every CAD package too),
 * the glossary's concepts and the site's pages.
 */

const PAGES = [
  { to: "/", label: t("首页", "Home"), icon: Home, keywords: ["home", "turnery"] },
  { to: learnPath.home, label: t("学习", "Learn"), icon: BookOpen, keywords: ["learn", "start", "从这里开始", "学习路径"] },
  { to: learnPath.teardowns, label: t("案例拆解", "Teardowns"), icon: Layers, keywords: ["teardown", "拆解"] },
  { to: learnPath.atlas, label: t("工具图鉴", "Command atlas"), icon: Shapes, keywords: ["atlas", "command", "命令"] },
  { to: learnPath.glossary, label: t("术语表", "Glossary"), icon: BookA, keywords: ["glossary", "term", "名词"] },
  { to: "/studio", label: t("工作台", "Workbench"), icon: PencilRuler, keywords: ["studio", "workbench", "建模"] },
  { to: "/templates", label: t("模板", "Templates"), icon: LayoutTemplate, keywords: ["template", "templates", "package", "turnery", "模板", "分享包"] },
  { to: "/desktop", label: t("桌面版", "Desktop app"), icon: Download, keywords: ["desktop", "download", "mcp", "agent", "下载"] },
]


export function SearchPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  return (
    <CommandPalette open={open} onOpenChange={onOpenChange} placeholder={t("搜索课程、拆解、命令和术语", "Search lessons, teardowns, commands and terms")} label={t("搜索", "Search")}>
      <CommandGroup heading={t("课程", "Lessons")}>
        {ITEMS.map((item) => {
          const Icon = KIND_ICON[item.kind]
          const chapter = chapterOfItem(item.to)
          return (
            <CommandItem
              key={item.to}
              value={`${item.kind} ${item.id} ${item.title}`}
              icon={<Icon />}
              hint={`${KIND_LABEL[item.kind]} · ${chapter?.title ?? ""}`}
              keywords={[item.gist, chapter?.title ?? "", KIND_LABEL[item.kind]]}
              onSelect={() => navigate(item.to)}
            >
              {item.title}
            </CommandItem>
          )
        })}
      </CommandGroup>
      <CommandGroup heading={t("章节", "Chapters")}>
        {CHAPTERS.map((c) => (
          <CommandItem key={c.id} value={`chapter ${c.id} ${c.title}`} icon={<ListTree />} hint={stageOf(c).title} keywords={[stageOf(c).title]} onSelect={() => navigate(c.to)}>
            {c.title}
          </CommandItem>
        ))}
      </CommandGroup>
      <CommandGroup heading={t("建模命令", "Modeling commands")}>
        {OPS.map((op) => (
          <CommandItem
            key={op.id}
            value={`op ${op.id} ${op.name}`}
            icon={<OpIcon op={op.id} />}
            hint={op.name === op.en ? undefined : op.en}
            keywords={[op.en, ...Object.values(op.names).filter((n): n is string => !!n), op.gist]}
            onSelect={() => navigate(`${learnPath.atlas}?op=${op.id}`)}
          >
            {op.name}
          </CommandItem>
        ))}
      </CommandGroup>
      <CommandGroup heading={t("术语", "Terms")}>
        {TERMS.map((term) => (
          <CommandItem
            key={term.id}
            value={`term ${term.id} ${term.name}`}
            icon={<BookA />}
            hint={term.name === term.en ? undefined : term.en}
            keywords={[term.en, term.aka ?? "", term.def]}
            onSelect={() => navigate(`${learnPath.glossary}?tab=concepts#${term.id}`)}
          >
            {term.name}
          </CommandItem>
        ))}
      </CommandGroup>
      <CommandGroup heading={t("页面", "Pages")}>
        {PAGES.map((p) => (
          <CommandItem key={p.to} value={`page ${p.label}`} icon={<p.icon />} keywords={p.keywords} onSelect={() => navigate(p.to)}>
            {p.label}
          </CommandItem>
        ))}
      </CommandGroup>
    </CommandPalette>
  )
}
