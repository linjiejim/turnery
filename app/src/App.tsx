import type * as React from "react"
import { createBrowserRouter, Navigate, Outlet, RouterProvider, ScrollRestoration, useLocation } from "react-router"
import { SiteHeader } from "@/components/site-header"
import { SiteSearch } from "@/components/site-search"
import { NavigationProgress } from "@/components/navigation-progress"
import { installPrefetch } from "@/lib/prefetch"
import { HomePage } from "@/routes/home"
import { syncDocumentTitle } from "@/lib/document-title"
import { routerBase } from "@/lib/i18n"
import { learnPath, movedPath } from "@/lib/learn-paths"

/** Pages other than home load on demand: each brings only its own code. */
const lazy =
  <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  async () => ({ Component: (await load())[name] })

function SiteLayout() {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <Outlet />
      <ScrollRestoration />
      <SiteSearch />
    </div>
  )
}

/**
 * An address from before the learning section (lib/learn-paths.ts): on to where it lives now, with its
 * query and hash. The build writes these addresses a copy of the new page with a canonical link to it.
 */
function Moved() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={(movedPath(pathname) ?? learnPath.home) + search + hash} replace />
}

const routes = [
  {
    element: <SiteLayout />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/desktop", lazy: lazy(() => import("@/routes/desktop"), "DesktopPage") },
      // The learning section: its contents on the left (components/learn/learn-layout.tsx).
      {
        lazy: lazy(() => import("@/components/learn/learn-layout"), "LearnLayout"),
        children: [
          { path: learnPath.home, lazy: lazy(() => import("@/routes/learn"), "LearnPage") },
          { path: learnPath.teardowns, lazy: lazy(() => import("@/routes/teardown"), "TeardownIndex") },
          { path: learnPath.atlas, lazy: lazy(() => import("@/routes/atlas"), "AtlasPage") },
          { path: learnPath.glossary, lazy: lazy(() => import("@/routes/glossary"), "GlossaryPage") },
          { path: learnPath.card(":code"), lazy: lazy(() => import("@/routes/card"), "CardPage") },
          { path: learnPath.chapter(":chapter"), lazy: lazy(() => import("@/routes/chapter"), "ChapterPage") },
          // Lessons and teardowns fill the height under the top bar, beside the contents.
          { path: learnPath.lesson(":id"), lazy: lazy(() => import("@/routes/lesson"), "LessonPage") },
          { path: learnPath.teardown(":id"), lazy: lazy(() => import("@/routes/teardown"), "TeardownPage") },
        ],
      },
      // Addresses from before the learning section, and 「练习」(taken down on 2026-11-06).
      ...["/teardown", "/atlas", "/glossary", "/card/:code", "/practice"].map((path) => ({ path, element: <Moved /> })),
      { path: "*", lazy: lazy(() => import("@/routes/not-found"), "NotFoundPage") },
    ],
  },
  ...["/lesson/:id", "/teardown/:id"].map((path) => ({ path, element: <Moved /> })),
  {
    path: "/studio",
    lazy: lazy(() => {
      // The kernel downloads while the page's code does.
      void import("@/studio/boot").then((b) => b.startKernel())
      return import("@/routes/studio")
    }, "StudioPage"),
  },
] satisfies Parameters<typeof createBrowserRouter>[0]

/**
 * Made on the first render, not when this module loads: a page that is about to move to its /en twin
 * (main.tsx, lib/i18n.ts) never starts a route (the workbench's starts the kernel download).
 */
let router: ReturnType<typeof createBrowserRouter> | null = null
function appRouter() {
  if (router) return router
  // English pages are the same routes under /en (lib/i18n.ts).
  router = createBrowserRouter(routes, { basename: routerBase })
  // Per-route <title>, matching the prerendered HTML (lib/page-meta.ts).
  syncDocumentTitle(router.state.location.pathname)
  router.subscribe((s) => syncDocumentTitle(s.location.pathname))
  // Links start downloading their page's code when pointed at (lib/prefetch.ts).
  installPrefetch()
  return router
}

export function App() {
  const router = appRouter()
  return (
    <>
      <NavigationProgress router={router} />
      <RouterProvider router={router} />
    </>
  )
}
