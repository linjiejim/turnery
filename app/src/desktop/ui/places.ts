// Where the start page's projects are: this computer, and each shared space.
import { t } from "@/lib/i18n"
import type { ProjectHere, SpaceHere } from "../core/protocol"

export type PlacedProject = ProjectHere & { space?: SpaceHere }
export type Place = { id: string; name: string; items: PlacedProject[]; space?: SpaceHere }

/** The projects by place, and those opened lately wherever they are. A space's project is only in its space, not on this computer's list too. */
export function placesOf(projects: ProjectHere[], spaces: SpaceHere[]): { places: Place[]; lately: PlacedProject[] } {
  const inSpace = new Map(spaces.flatMap((s) => s.projects.map((p) => [p.root, { ...p, space: s } as PlacedProject] as const)))
  const local = projects.filter((p) => !inSpace.has(p.root))
  return {
    places: [
      ...(local.length ? [{ id: "local", name: t("本机", "This computer"), items: local }] : []),
      ...spaces.map((s) => ({ id: s.id, name: s.name, space: s, items: s.projects.map((p) => ({ ...p, space: s })) })),
    ],
    lately: projects.filter((p) => p.openedAt !== undefined).map((p) => ({ ...p, ...inSpace.get(p.root) })),
  }
}
