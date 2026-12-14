// The part info dialog's text fields, and which of them the person changed: only those are sent, so a field
// an agent or an editor filled in while the dialog was open is not overwritten by the dialog's old copy.
import type { InfoChange, PartInfo } from "@/studio/info"

export type InfoDraft = { title: string; partNumber: string; material: string; supplier: string; category: string; tags: string; description: string }

/** Tags are typed as a comma-separated line (Chinese comma too). */
export const splitTags = (line: string) => line.split(/[,，]/).map((s) => s.trim()).filter(Boolean)

/** The fields as the dialog shows them when it opens. */
export const draftOf = (info: PartInfo | undefined): InfoDraft => ({
  title: info?.title ?? "",
  partNumber: info?.partNumber ?? "",
  material: info?.material ?? "",
  supplier: info?.supplier ?? "",
  category: info?.category ?? "",
  tags: (info?.tags ?? []).join(", "),
  description: info?.description ?? "",
})

const blank = (v: string) => (v.trim() ? v.trim() : null)

/** What differs between the draft when the dialog opened and now, as a set_info change (null removes a field); empty: nothing was changed. */
export function changedInfo(start: InfoDraft, now: InfoDraft): InfoChange {
  const out: InfoChange = {}
  for (const k of ["title", "partNumber", "material", "supplier", "category", "description"] as const) {
    if (blank(start[k]) !== blank(now[k])) out[k] = blank(now[k])
  }
  const was = splitTags(start.tags)
  const tags = splitTags(now.tags)
  if (JSON.stringify(was) !== JSON.stringify(tags)) out.tags = tags.length ? tags : null
  return out
}
