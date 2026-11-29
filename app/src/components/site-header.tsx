import { NavLink, Link } from "react-router"
import { Menu } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button, IconButton } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { AppearanceMenu } from "@/components/appearance-menu"
import { LanguageMenu } from "@/components/language-menu"
import { GithubMark } from "@/components/github-mark"
import { Brand } from "@/components/brand"
import { useContinue } from "@/lib/progress"
import { REPO_URL } from "@/lib/site"
import { learnPath } from "@/lib/learn-paths"
import { SearchButton } from "@/components/site-search"
import { t } from "@/lib/i18n"

const NAV = [
  // Everything about learning sits under /learn: the contents, teardowns, the atlas and the glossary.
  { to: learnPath.home, label: t("学习", "Learn") },
  { to: "/studio", label: t("工作台", "Workbench") },
  { to: "/desktop", label: t("桌面版", "Desktop app") },
]

/**
 * Browsing pages share this 48px bar, full width so the brand lines up with the learning section's
 * contents. Lessons and teardowns go full screen with their own bar, so the 3D viewport gets the width.
 */
export function SiteHeader() {
  const next = useContinue()
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur-sm">
      <div className="flex h-12 items-center gap-2 px-4">
        <Link to="/" className="mr-4 rounded-sm" aria-label={t("Turnery 首页", "Turnery home")}>
          <Brand />
        </Link>
        <nav className="flex items-center gap-0.5 max-md:hidden">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) =>
                cn(
                  "flex h-(--control-md) items-center rounded-md px-3 text-body text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-accent hover:text-foreground",
                  isActive && "bg-pressed font-medium text-foreground",
                )
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchButton className="mr-1 max-md:mr-0" />
          {REPO_URL && (
            <IconButton label={t("GitHub 源码", "Source on GitHub")} asChild>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                <GithubMark className="size-4" />
              </a>
            </IconButton>
          )}
          <LanguageMenu />
          <AppearanceMenu />
          <Button asChild variant="primary" className="max-sm:hidden">
            <Link to={next.to}>{next.label}</Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton label={t("导航", "Navigation")} className="md:hidden">
                <Menu />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {NAV.map((n) => (
                <DropdownMenuItem key={n.to} asChild>
                  <Link to={n.to}>{n.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
