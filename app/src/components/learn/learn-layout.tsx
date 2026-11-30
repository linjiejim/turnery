import * as React from "react"
import { Link, Outlet, useMatch } from "react-router"
import { PanelLeft } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { NavDrawer } from "@/components/ui/nav-drawer"
import { LearnNav } from "@/components/learn/learn-nav"
import { useTocPlace } from "@/components/learn/place"
import { learnPath } from "@/lib/learn-paths"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

/** The optional account in the contents' corner (src/auth/): only in a build with an account center. */
const Account = import.meta.env.VITE_ACCOUNT_BASE ? React.lazy(() => import("@/auth/account").then((m) => ({ default: m.AccountCorner }))) : null
const accountFooter = Account ? (
  <React.Suspense fallback={null}>
    <Account />
  </React.Suspense>
) : undefined

/** Below this (Tailwind's lg) the contents fold into a drawer: a 720 card beside 240 of contents needs the room. */
const WIDE = "(min-width: 1024px)"
const CONTENTS = t("目录", "Contents")

/** From this width a lesson or teardown opens with the contents beside it (the 3D view keeps ~820 px). */
const ROOMY = "(min-width: 1440px)"
const CONTENTS_KEY = "turnery:lesson-contents"

/** What a lesson or teardown page asks of the section around it: its contents column and drawer. */
type LearnShell = { contentsOpen: boolean; setContentsOpen: (open: boolean) => void; openDrawer: () => void }
const LearnShellCtx = React.createContext<LearnShell | null>(null)

/**
 * The learning section's pages: the contents on the left under the site's top bar, the page beside
 * them. Below 1024 the contents become a drawer opened from a bar under the top bar, which also says
 * where you are. Lessons and teardowns stay in the section too (docs/specs/2026-11-30-lesson-playback.md
 * → 布局), filling the height under the top bar; there the contents column can be folded away (the
 * choice is remembered; it starts open from 1440 wide), and their own bar opens the drawer on phones
 * (ContentsToggle).
 */
export function LearnLayout() {
  const place = useTocPlace()
  const path = place.path
  const [drawer, setDrawer] = useClosedOnNavigation(path)
  const lesson = useMatch(learnPath.lesson(":id"))
  const teardown = useMatch(learnPath.teardown(":id"))
  const immersive = Boolean(lesson || teardown)
  const [contentsOpen, setOpen] = React.useState(() => {
    try {
      const v = localStorage.getItem(CONTENTS_KEY)
      if (v) return v === "open"
    } catch {
      /* private mode */
    }
    return typeof window === "undefined" || window.matchMedia(ROOMY).matches
  })
  const shell = React.useMemo<LearnShell>(
    () => ({
      contentsOpen,
      setContentsOpen: (open) => {
        setOpen(open)
        try {
          localStorage.setItem(CONTENTS_KEY, open ? "open" : "closed")
        } catch {
          /* private mode: for this page */
        }
      },
      openDrawer: () => setDrawer(true),
    }),
    [contentsOpen, setDrawer],
  )
  // The drawer is hidden at lg+, but a still-open modal would keep blocking the page.
  React.useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => mq.matches && setDrawer(false)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [setDrawer])
  return (
    <div className={cn("group/learn flex", immersive && "h-[calc(100dvh-3rem)] overflow-hidden")} data-contents={immersive ? (contentsOpen ? "open" : "closed") : undefined}>
      {(!immersive || contentsOpen) && (
        <aside className="sticky top-12 flex h-[calc(100dvh-3rem)] w-60 shrink-0 flex-col border-r bg-sunken max-lg:hidden">
          <nav aria-label={CONTENTS} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 pb-8">
            <LearnNav />
          </nav>
          {accountFooter && <div className="shrink-0 border-t p-2">{accountFooter}</div>}
        </aside>
      )}
      <div className="min-w-0 flex-1">
        <div className={cn("sticky top-12 z-30 flex h-10 items-center gap-1 border-b bg-background/95 px-2 backdrop-blur-sm lg:hidden", immersive && "hidden")}>
          <Button variant="ghost" size="sm" onClick={() => setDrawer(true)} className="shrink-0 text-muted-foreground">
            <PanelLeft />
            {CONTENTS}
          </Button>
          {place.stage && (
            <span className="min-w-0 truncate text-small text-faint-foreground">
              {place.stage.title}
              {place.chapter && path !== place.chapter.to && (
                <>
                  <span className="mx-1.5">/</span>
                  <Link to={place.chapter.to} className="text-muted-foreground hover:text-foreground">
                    {place.chapter.title}
                  </Link>
                </>
              )}
            </span>
          )}
        </div>
        <LearnShellCtx.Provider value={shell}>
          <Outlet />
        </LearnShellCtx.Provider>
      </div>
      <NavDrawer open={drawer} onOpenChange={setDrawer} title={CONTENTS} header={<DrawerHead />} footer={accountFooter} className="lg:hidden">
        <LearnNav onNavigate={() => setDrawer(false)} />
      </NavDrawer>
    </div>
  )
}

/** A drawer's open state that closes when the page changes (back, forward, a link in the page). */
function useClosedOnNavigation(path: string) {
  const [state, setState] = React.useState({ open: false, path })
  if (state.path !== path) setState({ open: false, path })
  const setOpen = React.useCallback((open: boolean) => setState((s) => ({ ...s, open })), [])
  return [state.path === path && state.open, setOpen] as const
}

function DrawerHead() {
  return (
    <Link to={learnPath.home} className="flex items-center gap-2 rounded-sm px-1 text-body font-semibold">
      {t("学习", "Learn")}
      <span className="font-sans text-small font-normal text-faint-foreground">Turnery</span>
    </Link>
  )
}

/**
 * The contents from a lesson's or teardown's own bar: from 1024 wide it folds the contents column away
 * or brings it back; narrower, it opens the drawer.
 */
export function ContentsToggle() {
  const shell = React.useContext(LearnShellCtx)
  if (!shell) return null
  return (
    <>
      <IconButton
        label={shell.contentsOpen ? t("收起目录", "Hide contents") : t("展开目录", "Show contents")}
        aria-pressed={shell.contentsOpen}
        className="max-lg:hidden"
        onClick={() => shell.setContentsOpen(!shell.contentsOpen)}
      >
        <PanelLeft />
      </IconButton>
      <IconButton label={CONTENTS} className="lg:hidden" onClick={shell.openDrawer}>
        <PanelLeft />
      </IconButton>
    </>
  )
}
