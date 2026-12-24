import { Bar, Line, range, Word, type ChapterArt } from "jim-learn/kit/art"
import { t } from "@/lib/i18n"
import { ACCENT, Block, Cylinder, Extrude, Tree } from "./parts"
import { iso, trace, type P3, type Vertex } from "./parts/iso"

const native = iso(62, 124, 1.35)
const step = iso(160, 124, 1.35)
const mesh = iso(258, 124, 1.35)
/** A mesh has no curves: twelve flat sides stand in for the ring. */
const facets = (r: number): Vertex[] => range(12).map((i) => [r * Math.cos(((i + 0.5) * Math.PI) / 6), r * Math.sin(((i + 0.5) * Math.PI) / 6)])
const at = (r: number, i: number, z: number): P3 => [...(facets(r)[i % 12] as [number, number]), z]

const slab = iso(76, 98, 0.98)
/** Mass of 100 × 50 × 20 mm, 100 cm³, by density. */
const MASSES = [
  { name: t("钢", "Steel"), grams: 786 },
  { name: t("铝", "Aluminum"), grams: 270 },
  { name: "PLA", grams: 124 },
  { name: t("水", "Water"), grams: 100 },
]

export default {
  // what each file takes along: the feature tree and the exact solid; the exact solid alone; triangles alone
  "0.3.2": (
    <>
      <Tree x={36} y={22} rows={[{ w: 34, color: ACCENT }, { w: 24, level: 1, color: ACCENT }, { w: 30, color: ACCENT }]} />
      {[134, 232].map((x) => (
        <Tree key={x} x={x} y={22} rows={[{ w: 34, off: true }, { w: 24, level: 1, off: true }, { w: 30, off: true }]} />
      ))}
      <Cylinder at={native} c={[0, 0]} r={22} bore={11} from={0} to={22} />
      <Cylinder at={step} c={[0, 0]} r={22} bore={11} from={0} to={22} />
      <Extrude at={mesh} plane="xy" outline={facets(22)} from={0} to={22} cuts={[{ outline: facets(11) }]} />
      <Line d={range(12).map((i) => trace(mesh, [at(22, i, 22), at(11, i, 22), at(22, i + 1, 22)])).join("") + [7, 8, 9, 10, 11, 0].map((i) => trace(mesh, [at(22, i, 22), at(22, i + 1, 0)])).join("")} tone="mid" />
      {[
        [62, ".sldprt"],
        [160, ".step"],
        [258, ".stl"],
      ].map(([x, name]) => (
        <Word key={name} x={+x} y={161} size={13} mono middle>
          {name}
        </Word>
      ))}
    </>
  ),

  // one block of 100 cm³: its mass is whatever material it is given, and with none set it weighs what water does
  "0.3.3": (
    <>
      <Block at={slab} x={[-50, 50]} y={[-25, 25]} z={[0, 20]} />
      {MASSES.map(({ name, grams }, i) => (
        <g key={name}>
          <Word x={158} y={41 + i * 32} size={12} tone="mid">
            {name}
          </Word>
          <Bar x={158} y={46 + i * 32} w={grams * 0.125} h={9} r={2} tone="ink" color={i === 3 ? ACCENT : undefined} />
          <Word x={158 + grams * 0.125 + 7} y={50.5 + i * 32} size={12} start middle color={i === 3 ? ACCENT : undefined}>
            {`${grams} g`}
          </Word>
        </g>
      ))}
    </>
  ),
} satisfies ChapterArt
