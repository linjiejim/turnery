import { defineCourse, type ChapterArt, type SiteConfig } from "jim-learn/kit/shell"
import { REPO_URL, SITE_URL } from "@/lib/site"

/**
 * Turnery as jim-learn/kit sees it: only what the shell around the learning section reads (the name, the
 * repository and author in the sidebar's corner, the storage prefix for `turnery:wide-sidebar`, the
 * published languages for its 中文 / EN switch), and the drawings on the chapter pages' cards. The catalogue, the lesson pages, the titles and the sign-in
 * stay Turnery's own (components/learn/, lib/page-meta.ts, src/auth/), so no curriculum, seo, content or
 * account center is given here, and the kit's own account store stays off.
 *
 * Imported only by the learning section's layout (learn-shell.tsx), so the home page doesn't download the kit.
 */
const SITE = {
  name: "Turnery",
  origin: SITE_URL,
  title: "Turnery · 工业建模互动课",
  description: "讲概念、不绑定软件的 3D 工业建模互动课。",
  en: { title: "Turnery", description: "A hands-on course in mechanical CAD." },
  image: "/og.png",
  storageKey: "turnery",
  accountApp: "turnery",
  repo: REPO_URL,
  author: { name: "Jim Lin", url: "https://jimlin.me" },
  // The brand slot shows Turnery's own mark (components/brand.tsx); this stroke is only the kit's fallback.
  mark: "M6 6h12M12 6v12",
  devPort: 5173,
  published: { en: true },
} satisfies SiteConfig

export const course = defineCourse({
  site: SITE,
  art: import.meta.glob<{ default: ChapterArt }>("/src/content/art/*.tsx"),
})
