// An assembly's dimensions: each part's design dimensions, from its own file, moved to where the part sits.
// A part file's dimensions are worked out when it is compiled (they are plain arithmetic on what the build
// left behind, see dims.ts) and travel with it through the cache; here they are only turned and shifted. A
// part with none (a STEP file, a standard part) gets the three sides of its own box instead.
import { rigidOf } from "./assembly"
import { boxDims, type Dim, type DimGeom } from "./dims"
import { applyR, applyRigid, type Rigid } from "./mates"
import { ownBox } from "./sizes"
import type { Built, Part, Placement } from "./types"

/** A dimension's geometry carried through a placement: points move, directions and offsets only turn. */
export function placeGeom(g: DimGeom, T: Rigid): DimGeom {
  if (g.type === "line") return { type: "line", a: applyRigid(T, g.a), b: applyRigid(T, g.b), offset: applyR(T.R, g.offset) }
  if (g.type === "leader") return { type: "leader", at: applyRigid(T, g.at), dir: applyR(T.R, g.dir) }
  return { type: "circle", center: applyRigid(T, g.center), normal: applyR(T.R, g.normal), r: g.r }
}

/** What a click on this part selects: its name without the piece of its file it is (display.ts says the same). */
export function partWhole(p: Pick<Part, "name" | "trail">): string {
  const piece = p.trail?.at(-1)?.sub
  return piece && p.name.endsWith(`/${piece}`) ? p.name.slice(0, -piece.length - 1) : p.name
}

/** A dimension of a component's file, as it stands in the assembly: placed, read-only, and belonging to `part`. */
function placed(d: Dim, T: Rigid, copy: string, component: string, part: string, base: string): Dim {
  return {
    ...d,
    id: `${copy}/${d.id}`,
    feature: component,
    label: `${base} · ${d.label}`,
    geom: placeGeom(d.geom, T),
    // What the number is called in its own file means nothing among the assembly's parameters.
    source: { type: "literal" },
    editable: false,
    placed: true,
    part,
  }
}

/**
 * The dimensions of one component of an assembly, once for each copy placed. `built.dims` are those of its
 * file: a part file's belong to the file; a sub-assembly's already name the parts they belong to. `copies[i]`:
 * the name of that copy (as in `Part.name`), where it sits, and the parts it made.
 */
export function componentDims(component: string, built: Built, copies: { name: string; placement: Placement; parts: Part[] }[], base: string): Dim[] {
  // Only the design dimensions (a parameter, a factor, a number written down), as in a part's own view.
  const own = (built.dims ?? []).filter((d) => d.source.type !== "derived")
  const nested = own.some((d) => d.part !== undefined)
  return copies.flatMap((c, i) => {
    const T = rigidOf(c.placement)
    const copy = `${component}#${i}`
    if (own.length) {
      // One part in the copy: it is named like the copy. Several: a sub-assembly's parts follow the copy's name.
      return own.map((d) => placed(d, T, copy, component, nested && built.parts.length > 1 ? `${c.name}/${d.part}` : c.name, base))
    }
    // Nothing designed: the three sides of each part's box in its own frame, placed with it.
    return c.parts.flatMap((p) => {
      const whole = partWhole(p)
      return boxDims(ownBox(p), `${copy}:${p.name}`, { part: whole }).map((d) => placed(d, T, copy, component, whole, p.name))
    })
  })
}
