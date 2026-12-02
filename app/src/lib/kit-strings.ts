/**
 * The kit's own copy (lib/strings.ts, from jim-uiux) in English. lib/strings.ts stays as upstream ships
 * it, Chinese by default with the kit's English table `en` beside it; an English page swaps in this table
 * once at boot, before anything renders (both entry points import this file first). It is the kit's `en`
 * (since jim-uiux 1.10.0), so keys the kit adds arrive in English, with Turnery's own wording on top where
 * the site already said it differently (typographic apostrophes, "About this" for the ⓘ).
 */
import { configureStrings, en, type Strings } from "@/lib/strings"
import { isEn } from "@/lib/i18n"

export const KIT_EN: Strings = {
  ...en,
  moreInfo: "About this",
  discardBody: "If you close now, the changes you just made are lost.",
  selectPlaceholder: "Choose",
  noPermissionBody: "Ask an administrator if you need it.",
  totalCount: (n: number) => `${n} in total`,
  perPage: (n: number) => `${n} per page`,
  uploadTitle: "Upload",
  whatsNew: "What’s new",
  seeWhatsNew: "See what’s new",
  newVersionReady: "A new version is out; reload to use it",
}

if (isEn) configureStrings(KIT_EN)
