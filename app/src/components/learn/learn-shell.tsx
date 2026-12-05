import * as React from "react"
import { BookA, BookOpen, Download, Layers, LayoutTemplate, PencilRuler, Play, Shapes } from "lucide-react"
import { CourseProvider, Shell, type NavPage, type WideOptions } from "jim-learn/kit/shell"
import { Brand } from "@/components/brand"
import { LearnNav } from "@/components/learn/learn-nav"
import { course } from "@/components/learn/course"
import { learnPath } from "@/lib/learn-paths"
import { useContinue } from "@/lib/progress"
import { openSearch } from "@/lib/search"
import { locale, setLocale, t } from "@/lib/i18n"

/*
 * The learning section, the desktop app's page and the 404 inside jim-learn/kit's shell, the same frame as
 * Ohmwork and Headroom: the sidebar holds 继续学习, the section's
 * pages, 工作台 and 桌面版, then Turnery's own contents; ⌘K is Turnery's search; the language is the
 * router's basename (lib/i18n.ts), so the shell leaves links as they are and switches language Turnery's way.
 * Lessons and teardowns are wide pages: the sidebar folds away (from 1440 it starts open), their own bar has
 * the toggle. The home page stays outside, with a top bar of its own (components/home-header.tsx).
 */

/** Lessons and teardowns: the 3D view gets the width; from 1440 the sidebar starts open beside it. */
const WIDE: WideOptions = { openFrom: 1440, topBar: false }
const FULL_WIDTH = /^\/learn\/(lesson|teardown)\/[^/]+\/?$/
const wide = (path: string) => (FULL_WIDTH.test(path) ? WIDE : false)

/**
 * The reader's choice to show or fold the sidebar beside a lesson used to live in turnery:lesson-contents;
 * the kit keeps it in turnery:wide-sidebar, with the same "open" / "closed". Moved once, before the shell reads it.
 */
const OLD_KEY = "turnery:lesson-contents"
const KEY = `${course.site.storageKey}:wide-sidebar`
try {
  const old = localStorage.getItem(OLD_KEY)
  if (old !== null) {
    if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, old)
    localStorage.removeItem(OLD_KEY)
  }
} catch {
  /* no storage: nothing was remembered */
}

/** The optional account in the sidebar's corner (src/auth/): only in a build with an account center. */
const Account = import.meta.env.VITE_ACCOUNT_BASE ? React.lazy(() => import("@/auth/account").then((m) => ({ default: m.AccountCorner }))) : null
const account = Account ? (
  <React.Suspense fallback={null}>
    <Account />
  </React.Suspense>
) : null

const brand = <Brand />

export function LearnShell() {
  const next = useContinue()
  // The language is fixed for the page's life (lib/i18n.ts), so t() is enough; the kit's locale argument isn't needed.
  const pages = React.useCallback(
    (): NavPage[] => [
      // 开始第一课 / 继续学习 to the next item not done; with everything done it would be 从这里开始 again.
      ...(next.to === learnPath.home ? [] : [{ path: next.to, label: next.label, icon: Play }]),
      { path: learnPath.home, exact: true, label: t("从这里开始", "Start here"), icon: BookOpen },
      { path: learnPath.teardowns, exact: true, label: t("案例拆解", "Teardowns"), icon: Layers },
      { path: learnPath.atlas, label: t("工具图鉴", "Command atlas"), icon: Shapes },
      { path: learnPath.glossary, label: t("术语表", "Glossary"), icon: BookA },
      { path: "/studio", label: t("工作台", "Workbench"), icon: PencilRuler },
      { path: "/templates", label: t("模板", "Templates"), icon: LayoutTemplate },
      { path: "/desktop", label: t("桌面版", "Desktop app"), icon: Download },
    ],
    [next.to, next.label],
  )
  return (
    <CourseProvider course={course}>
      <Shell
        pages={pages}
        home={false}
        sidebar={<LearnNav />}
        brand={brand}
        account={account}
        onSearch={openSearch}
        locale={locale}
        onSwitchLocale={setLocale}
        syncTitle={false}
        wide={wide}
        // Back and forward return to where the reader was: <ScrollRestoration> in App.tsx puts it back.
        scrollOnBack="router"
      />
    </CourseProvider>
  )
}
