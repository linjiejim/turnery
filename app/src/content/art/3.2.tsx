import { Bar, Dot, Gap, Line, Mark, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Chain, Lens } from "./parts"
import { circle, iso, poly } from "./parts/iso"

/** Tolerance zones at Ø20, in micrometers from the nominal size (GB/T 1800.1, ISO 286-1), 2 pixels to a micrometer. */
const SHAFTS = [
  { name: "g6", low: -20, high: -7 },
  { name: "h6", low: -13, high: 0 },
  { name: "k6", low: 2, high: 15 },
  { name: "p6", low: 22, high: 35 },
]
const ZERO = 100

const block = iso(84, 118, 0.98)
/** The zone's axis, and 0.1 across it, 800 times enlarged. */
const [CX, CY, R] = [240, 90, 40]

export default {
  // the hole's zone H7 against four shafts: all below it is clearance, overlapping it transition, all above it interference
  "tolerance-fits": (
    <>
      <Gap x={56} y={ZERO - 42} w={232} h={42} color={ACCENT} />
      <Line d={`M20 ${ZERO}H300`} tone="ink" />
      <Bar x={56} y={ZERO - 42} w={44} h={42} r={2} tone="ink" color={ACCENT} />
      <Word x={78} y={ZERO + 16} size={14} middle color={ACCENT}>
        H7
      </Word>
      <Word x={78} y={ZERO - 52} size={12} middle color={ACCENT}>
        +21
      </Word>
      <Word x={24} y={ZERO - 10} size={12} start middle tone="mid">
        Ø20
      </Word>
      {SHAFTS.map(({ name, low, high }, i) => (
        <g key={name}>
          <Bar x={122 + i * 44} y={ZERO - high * 2} w={30} h={(high - low) * 2} r={2} tone="ink" />
          <Word x={137 + i * 44} y={156} size={14} middle>
            {name}
          </Word>
        </g>
      ))}
    </>
  ),

  // the hole's axis has to stay in a cylinder Ø0.1 across: 0.04 out both ways is inside the ±0.05 square, and outside the circle
  "gdt-basics": (
    <>
      <Block at={block} x={[-40, 40]} y={[-25, 25]} z={[0, 20]} cuts={[{ outline: circle(-10, 0, 7) }]} />
      <Line d="M20 22H150V44H20ZM42 22V44M84 22V44M106 22V44M128 22V44" tone="ink" />
      <Line d={`${poly(circle(31, 33, 4.5).map(([x, y]) => [x, y] as const), true)}M23 33H39M31 25V41`} tone="ink" />
      <Word x={63} y={33} size={13} middle color={ACCENT}>
        Ø0.1
      </Word>
      {["A", "B", "C"].map((name, i) => (
        <Word key={name} x={95 + i * 22} y={33} size={13} middle>
          {name}
        </Word>
      ))}
      <Line d="M75 44V95" tone="mid" />
      <Lens x={CX} y={CY} r={64} spot={block(-4, 3, 20)}>
        <Line d={`M${CX - R} ${CY - R}h${2 * R}v${2 * R}h${-2 * R}Z`} tone="ink" dash />
        <circle cx={CX} cy={CY} r={R} fill={ACCENT} fillOpacity={0.14} stroke={ACCENT} strokeWidth={STROKE.subject} />
        <Chain d={`M${CX - 58} ${CY}H${CX + 58}M${CX} ${CY - 58}V${CY + 58}`} />
        <Line d={`M${CX} ${CY}L${CX + 32} ${CY - 32}`} tone="mid" />
        <Dot x={CX} y={CY} r={2.5} tone="ink" />
        <Mark x={CX + 32} y={CY - 32} r={6} />
      </Lens>
    </>
  ),
} satisfies ChapterArt
