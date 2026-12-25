import { Bar, Dot, Gap, Line, Mark, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Chain, Lens, Shape } from "./parts"
import { circle, flat, iso, poly, type Vertex } from "./parts/iso"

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

/** 3.2.3: a pin 60 long and 10 thick, bent by 5; every section is in size, but it doesn't fit between lines 11 apart. */
const PINS = [{ x: 82, ok: true }, { x: 238, ok: false }]
const bow = (u: number) => 5 * (1 - (u / 30) ** 2) - 2.5
const AXIS = Array.from({ length: 21 }, (_, i) => -30 + i * 3)
const PIN: Vertex[] = [...AXIS.map((u): Vertex => [u, bow(u) - 5]), ...AXIS.toReversed().map((u): Vertex => [u, bow(u) + 5])]

/** 3.2.4: a surface enlarged, and its mean line; Ra is how far it strays from that line on average. */
const PROFILE = Array.from({ length: 65 }, (_, i) => 9 * Math.sin(i * 0.78) + 5 * Math.sin(i * 1.9 + 1) + 3 * Math.sin(i * 3.1))
const RA = PROFILE.reduce((a, v) => a + Math.abs(v), 0) / PROFILE.length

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

  // one bent pin, two standards: measured section by section it passes, held to a perfect envelope it fails
  "3.2.3": (
    <>
      {PINS.map(({ x, ok }) => {
        const view = flat(x, 78, 2)
        return (
          <g key={x}>
            <Shape d={view(PIN)} />
            {ok ? (
              <Line d={[-20, 0, 20].map((u) => view([[u, bow(u) - 8], [u, bow(u) + 8]], false)).join("")} color={ACCENT} width={STROKE.join} />
            ) : (
              <Line d={view([[-34, 5.5], [34, 5.5]], false) + view([[-34, -5.5], [34, -5.5]], false)} color={ACCENT} width={STROKE.join} dash />
            )}
            <Word x={x} y={28} size={14} middle>
              {ok ? "GB · ISO" : "ASME"}
            </Word>
            <Mark x={x} y={132} ok={ok} r={10} />
          </g>
        )
      })}
    </>
  ),

  // under the symbol, the surface enlarged: Ra is the average distance from the mean line
  "3.2.4": (
    <>
      <Gap x={32} y={122 - RA} w={256} h={RA * 2} color={ACCENT} />
      <Line d="M32 122H288" tone="mid" dash />
      <Line d={poly(PROFILE.map((v, i) => [32 + i * 4, Math.round((122 - v) * 10) / 10] as const))} tone="ink" width={STROKE.join} />
      <Line d="M116 50L128 70L152 28H206M116 50H139.4" color={ACCENT} width={STROKE.subject} />
      <Word x={180} y={44} size={15} middle color={ACCENT}>
        Ra 3.2
      </Word>
      <Line d="M96 71H224" tone="ink" />
    </>
  ),
} satisfies ChapterArt
