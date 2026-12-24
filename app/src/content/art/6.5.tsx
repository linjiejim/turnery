import { Arrow, Bar, INK, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { t } from "@/lib/i18n"
import { ACCENT, Block, Chain, Cylinder, Dim, Extrude, Hatch, Shape } from "./parts"
import { arc, circle, flat, iso, poly, rect, trace, type Vertex } from "./parts/iso"
import { deflection, deflectionAt, thicknessFor, type Panel } from "../lessons/stiffness-ribs.beam"

/** An area of solid material, cut through. */
const Cut = ({ d, flip, gap }: { d: string; flip?: boolean; gap?: number }) => (
  <>
    <Shape d={d} shade={0.09} line={false} />
    <Hatch d={d} flip={flip} gap={gap} />
    <Line d={d} tone="ink" />
  </>
)

/** gap-flush: the lesson's cover in its housing, cut through a screw, 9 pixels to a millimeter: the screw stands at 44, the cover's edge at 50, the opening's at 50.5. */
const seam = flat(-232, 310, 9)
/** The tolerances between that edge and the other, end to end, 380 pixels to a millimeter. */
const LINKS = [0.1, 0.08, 0.08, 0.3]
const linkX = (i: number) => 54 + 380 * LINKS.slice(0, i).reduce((a, b) => a + b, 0)

/** stiffness-ribs: a plate, the thicker plate that bends 1 mm, and the plate with three ribs 6 high: 150 between supports, 10 N in the middle. */
const PLATE = { t: 2, n: 0, h: 0, r: 1.2, d: 0, across: false }
const PANELS: Panel[] = [PLATE, { ...PLATE, t: thicknessFor(1) }, { ...PLATE, n: 3, h: 6 }]
/** Its top, or `down` further its underside, from the side and as thick as it is: only what it bends is drawn 4 times as large. */
const bent = (p: Panel, y: number, down: number) => range(41).map((i) => [150 + (i * 154) / 40, Math.round((y + 4 * deflectionAt(p, i * 3.75 - 75) + down) * 100) / 100] as const)

/** seals: an O-ring 3.53 thick in a groove 2.65 deep and 4.7 wide, 19 pixels to a millimeter. Squashed flat it keeps its area. */
const [CORD, DEPTH, GROOVE] = [3.53, 2.65, 4.7]
const SPREAD = (Math.PI * (CORD ** 2 - DEPTH ** 2)) / 4 / DEPTH
const SQUASHED: Vertex[] = [...arc(SPREAD / 2, 0, DEPTH / 2, -90, 90), ...arc(-SPREAD / 2, 0, DEPTH / 2, 90, 270)]
/** The flange with its groove, and the lid `above` it. */
function Gland({ x, above, ring }: { x: number; above: number; ring: Vertex[] }) {
  const on = flat(x, 100, 19)
  const [side, half] = [GROOVE / 2, 3.45]
  const outer = Math.max(...ring.map(([u]) => u))
  return (
    <>
      <Cut d={on([[-half, 0], [-side, 0], [-side, -DEPTH], [side, -DEPTH], [side, 0], [half, 0], [half, -3.35], [-half, -3.35]])} />
      <Cut flip d={on(rect([-half, half], [above, above + 1.7]))} />
      <Shape d={on(ring.map(([u, v, curved]) => [u + side - outer, v, curved]))} color={ACCENT} />
    </>
  )
}

/**
 * living-hinge: a film 0.3 thick and 1.5 long between two walls, 60 pixels to a millimeter, marked off in 8 equal
 * pieces. Folded it is half a ring: the middle keeps its length, the outside is stretched, the inside squeezed.
 */
const [THIN, LONG] = [0.3 * 60, 1.5 * 60]
const MIDDLE = LONG / Math.PI
const FOLD = { x: 218, y: 92 }
const bend = (r: number, from: number, to: number) => arc(0, 0, r, from, to).map(([u, v]) => [FOLD.x + u, FOLD.y - v] as const)
const layer = (r0: number, r1: number) => poly([...bend(r0, -90, 90), ...bend(r1, 90, -90)], true)

/** electronics-layout: the lesson's box from above, 80 × 44, the board see-through, 2.8 pixels to a millimeter. */
const plan = flat(146, 90, 2.8)
const box = (u0: number, u1: number, v: number, r = 0) => plan(rect([u0, u1], [-v, v], r))
/** The opening's half width: half the largest overmold, and 0.35 for the worst case. */
const OPENING = 12.35 / 2 + 0.35

/** disassembly: the lesson's speaker, 120 × 64, pulled apart along the way its screws come out. */
const apart = iso(78, 151, 0.61)
const HOUSING = rect([-60, 60], [0, 64], 12)
const SCREWS = [[-50, 10], [50, 10], [-50, 54], [50, 54]] as const

export default {
  // a gap of 0.5 is what four dimensions leave: their tolerances added up come to 0.56, more than half of it the
  // clearance around the screw
  "gap-flush": (
    <>
      <Cut d={seam([[50.5, 30], [56, 30], [56, 23], [54, 23], [54, 24], [50.5, 24]])} />
      <Cut d={seam([[40, 23], [48, 23], [48, 27], [40, 27]])} />
      <Cut flip d={seam([[31, 27], [42.2, 27], [42.2, 30], [31, 30]]) + seam([[45.8, 27], [50, 27], [50, 30], [45.8, 30]])} />
      <path d={seam(rect([42.2, 45.8], [27, 30]))} fill={ACCENT} />
      <Shape d={seam([[42.5, 24], [44, 23.4], [45.5, 24], [45.5, 30], [47, 30], [47, 31.2], [46, 32.2], [42, 32.2], [41, 31.2], [41, 30], [42.5, 30]])} shade={0.2} />
      <Word x={220} y={26} size={14} middle>
        0.50
      </Word>
      <Bar x={54} y={120} w={190} h={13} r={2} tone="mid" />
      {LINKS.map((link, i) => (
        <Bar key={i} x={linkX(i) + 0.75} y={140} w={380 * link - 1.5} h={13} r={2} tone={i === 3 ? "ink" : "soft"} color={i === 3 ? ACCENT : undefined} />
      ))}
      <Word x={251} y={126.5} size={13} middle start>
        0.50
      </Word>
      <Word x={273} y={146.5} size={13} middle start color={ACCENT}>
        0.56
      </Word>
    </>
  ),

  // the same finger on three panels: 2 thick; 3.6 thick, almost 80% more plastic; 2 thick with ribs, 12% more, and it bends the least
  "stiffness-ribs": PANELS.map((p, i) => {
    const y = 34 + 53 * i
    const section = flat(74, y, 1.45)
    return (
      <g key={i}>
        <path d={section(rect([-40, 40], [-p.t, 0]))} fill={INK} fillOpacity={0.88} />
        {range(p.n).map((rib) => (
          <path key={rib} d={section(rect([36 * rib - 36.6, 36 * rib - 35.4], [-p.t - p.h, -p.t]))} fill={ACCENT} />
        ))}
        <Line d={`M150 ${y}H304`} dash />
        <Shape d={poly([...bent(p, y, 0), ...bent(p, y, 1.03 * (p.t + p.h)).toReversed()], true)} color={p.n ? ACCENT : undefined} shade={p.n ? 0.2 : 0.44} />
        <Arrow x={227} y={y - 17} to={[227, y - 3]} tone="ink" />
        <Word x={237} y={y - 11} size={14} middle start color={p.n ? ACCENT : undefined}>
          {`${deflection(p).toFixed(p.n ? 2 : 1)} mm`}
        </Word>
      </g>
    )
  }),

  // the ring is thicker than its groove is deep: the lid presses it from 3.53 to 2.65, a quarter less, and it spreads
  // sideways into the room left for it
  seals: (
    <>
      <Gland x={88} above={1.9} ring={circle(0, CORD / 2 - DEPTH, CORD / 2)} />
      <Gland x={232} above={0} ring={SQUASHED.map(([u, v, curved]) => [u, v - DEPTH / 2, curved])} />
      <Word x={99} y={117} size={15} middle color={ACCENT}>
        3.53
      </Word>
      <Word x={236} y={125} size={15} middle color={ACCENT}>
        2.65
      </Word>
    </>
  ),

  // the film between a box and its lid, flat as it is molded and folded shut: its outside is stretched by 31%
  "living-hinge": (
    <>
      <Shape d="M18 72H43V146H18ZM133 72H158V146H133Z" />
      <Shape d={`M43 91H133V${91 + THIN / 2}H43Z`} shade={0.09} line={false} />
      <path d={`M43 ${91 + THIN / 2}H133V${91 + THIN}H43Z`} fill={ACCENT} fillOpacity={0.4} />
      <Line d={range(7).map((i) => `M${43 + (LONG * (i + 1)) / 8} 91v${THIN}`).join("")} tone="ink" />
      <Line d={`M43 91H133M43 ${91 + THIN}H133`} tone="ink" width={STROKE.join} />
      <Shape d={`M${FOLD.x - 25} 20H${FOLD.x}V${FOLD.y}H${FOLD.x - 25}ZM${FOLD.x - 25} ${FOLD.y}H${FOLD.x}V164H${FOLD.x - 25}Z`} />
      <Shape d={layer(MIDDLE - THIN / 2, MIDDLE)} shade={0.09} line={false} />
      <path d={layer(MIDDLE, MIDDLE + THIN / 2)} fill={ACCENT} fillOpacity={0.4} />
      <Line d={range(7).map((i) => poly([bend(MIDDLE - THIN / 2, -90 + 22.5 * (i + 1), 0)[0], bend(MIDDLE + THIN / 2, -90 + 22.5 * (i + 1), 0)[0]])).join("")} tone="ink" />
      <Line d={poly(bend(MIDDLE - THIN / 2, -90, 90))} tone="ink" width={STROKE.join} />
      <Line d={poly(bend(MIDDLE + THIN / 2, -90, 90))} color={ACCENT} width={STROKE.subject} />
      <Word x={262} y={FOLD.y} size={15} middle start color={ACCENT}>
        +31%
      </Word>
    </>
  ),

  // from above: no metal within 15 of the antenna, so the battery and the screws keep to the other end; the opening
  // takes the plug's overmold, not just its metal shell
  "electronics-layout": (
    <>
      <Shape d={box(38.5, 50, 12.35 / 2, 2)} />
      <Shape d={plan([[40, OPENING], [40, 22], [-40, 22], [-40, -22], [40, -22], [40, -OPENING], [38.4, -OPENING], [38.4, -20.4], [-38.4, -20.4], [-38.4, 20.4], [38.4, 20.4], [38.4, OPENING]])} />
      <Shape d={box(-37, 37, 19, 1.5)} shade={0.09} />
      <path d={box(-38.4, -16, 20.4)} fill={ACCENT} fillOpacity={0.2} />
      <Line d={plan([[-16, -20.4], [-16, 20.4]], false)} color={ACCENT} width={STROKE.join} />
      <Line d={plan([[-31, -9], [-36, -9], [-36, -6], [-32, -6], [-32, -3], [-36, -3], [-36, 0], [-32, 0], [-32, 3], [-36, 3], [-36, 6], [-32, 6], [-32, 9], [-36, 9]], false)} tone="ink" width={STROKE.join} />
      <Line d={box(-8, 24, 12, 1.5)} tone="ink" dash />
      <Word x={146 + 8 * 2.8} y={90} size={14} middle>
        {t("电池", "Battery")}
      </Word>
      {[[-12, -16], [-12, 16], [32, -16], [32, 16]].map(([u, v]) => (
        <Shape key={`${u}${v}`} d={plan(circle(u, v, 2.6)) + plan(circle(u, v, 1.1))} />
      ))}
      <Shape d={box(30.55, 37.9, 4.47, 0.6)} shade={0.44} />
      <Dim from={[146 - 31 * 2.8, 90]} to={[146 - 16 * 2.8, 90]} by={[0, -0.01]} color={ACCENT} size={14}>
        15
      </Dim>
    </>
  ),

  // four screws of one kind and nothing glued: front and back are the same marked plastic, and the battery lifts out
  disassembly: (
    <>
      {SCREWS.map(([x, z]) => (
        <Cylinder key={`${x}${z}`} at={apart} plane="xz" c={[x, z]} r={3.4} from={262} to={274} />
      ))}
      <Extrude at={apart} plane="xz" outline={HOUSING} from={246} to={210} cuts={[{ outline: rect([-58, 58], [2, 62], 10), to: 244 }]} color={ACCENT} />
      <Chain d={trace(apart, [[0, 14, 32], [0, 244, 32]])} />
      <Block at={apart} x={[-26, 26]} y={[160, 168]} z={[15, 49]} />
      <Block at={apart} x={[-26, 26]} y={[122, 124]} z={[15, 49]} />
      <Cylinder at={apart} plane="xz" c={[0, 32]} r={20} from={86} to={70} />
      <Extrude at={apart} plane="xz" outline={HOUSING} from={14} to={0} cuts={[{ outline: rect([-46, 46], [9, 55], 8) }]} color={ACCENT} />
      <Line d="M78 58L66 90M98 46L146 42" tone="mid" />
      <Word x={76} y={46} size={16} middle color={ACCENT}>
        {">PP<"}
      </Word>
    </>
  ),
} satisfies ChapterArt
