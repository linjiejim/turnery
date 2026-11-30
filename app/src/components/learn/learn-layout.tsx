import * as React from "react"
import { Link, Outlet } from "react-router"
import { PanelLeft } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { NavDrawer } from "@/components/ui/nav-drawer"
import { Brand } from "@/components/brand"
import { LearnNav } from "@/components/learn/learn-nav"
import { useTocPlace } from "@/components/learn/place"
import { learnPath } from "@/lib/learn-paths"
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

/**
 * The learning section's pages: the contents on the left under the site's top bar, the page beside
 * them. Below 1024 the contents become a drawer opened from a bar under the top bar, which also says
 * where you are. Lessons and teardowns take the whole screen instead and open the same drawer from
 * their own bar (ContentsButton).
 */
export function LearnLayout() {
  const place = useTocPlace()
  const path = place.path
  const [drawer, setDrawer] = useClosedOnNavigation(path)
  // The drawer is hidden at lg+, but a still-open modal would keep blocking the page.
  React.useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => mq.matches && setDrawer(false)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [setDrawer])
  return (
    <div className="flex">
      <aside className="sticky top-12 flex h-[calc(100dvh-3rem)] w-60 shrink-0 flex-col border-r bg-sunken max-lg:hidden">
        <nav aria-label={CONTENTS} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-2 pb-8">
          <LearnNav />
        </nav>
        {accountFooter && <div className="shrink-0 border-t p-2">{accountFooter}</div>}
      </aside>
      <div className="min-w-0 flex-1">
        <div className="sticky top-12 z-30 flex h-10 items-center gap-1 border-b bg-background/95 px-2 backdrop-blur-sm lg:hidden">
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
        <Outlet />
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

/** The contents from a full-screen page (a lesson, a teardown): a button in its bar that opens the drawer. */
export function ContentsButton() {
  const { path } = useTocPlace()
  const [open, setOpen] = useClosedOnNavigation(path)
  return (
    <>
      <IconButton label={CONTENTS} onClick={() => setOpen(true)}>
        <PanelLeft />
      </IconButton>
      <NavDrawer
        open={open}
        onOpenChange={setOpen}
        title={CONTENTS}
        footer={accountFooter}
        header={
          <Link to="/" className="rounded-sm" aria-label={t("Turnery 首页", "Turnery home")}>
            <Brand />
          </Link>
        }
      >
        <LearnNav onNavigate={() => setOpen(false)} />
      </NavDrawer>
    </>
  )
}
