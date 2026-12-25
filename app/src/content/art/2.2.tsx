import { Dot, Line, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Chain, Shape } from "./parts"
import { circle, flat, rect, type Vertex } from "./parts/iso"
import { centreDistance, gear, gearRing } from "../lessons/mechanisms.part"

/** The lamp from the side: base Ø160 × 20, arm Ø20 up to 388, 45 behind the middle, head 300 long at 412. */
const LAMP: Vertex[][] = [rect([-80, 80], [0, 20], 5), rect([-59, -31], [20, 34]), rect([-55, -35], [34, 388]), rect([-54, -36], [388, 412], 4), rect([-54, -28], [404, 420], 6), rect([-28, 278], [403, 421], 5)]
/** Its center of mass: 7 in front of the middle, 94 up. */
const CENTER: Vertex = [7, 94]
/** Tipped forward about the front edge of the base, `by` degrees. */
const tipped = (points: Vertex[], by: number): Vertex[] => {
  const [c, s] = [Math.cos((by * Math.PI) / 180), Math.sin((by * Math.PI) / 180)]
  return points.map(([x, z, curved]) => [80 + (x - 80) * c + z * s, -(x - 80) * s + z * c, curved])
}

/** mechanisms: the lesson's gears, 18 and 36 teeth of module 2, 2.1 pixels to a millimeter; the large one turned so that a gap meets the small one's tooth. */
const [Z1, Z2] = [18, 36]
const pinion = flat(82, 90, 2.1)
const wheel = flat(82 + centreDistance(Z1, Z2) * 2.1, 90, 2.1)
const half = Math.PI + Math.PI / Z2
const WHEEL = gearRing(Z2).map(([x, y]): Vertex => [x * Math.cos(half) - y * Math.sin(half), x * Math.sin(half) + y * Math.cos(half)])

export default {
  // the head reaches 278 out, but the center of mass stays 7 from the middle: the lamp only goes over when it is tipped 38°
  // and that point passes the edge of the base
  desk_lamp: (
    <>
      <Line d="M16 150H304" tone="mid" />
      {[
        { x: 40, by: 0 },
        { x: 164, by: 38 },
      ].map(({ x, by }) => {
        const view = flat(x, 150, 0.28)
        const [[cx, cz]] = tipped([CENTER], by)
        return (
          <g key={by}>
            {LAMP.map((part, i) => {
              const d = view(tipped(part, by))
              return (
                <g key={i}>
                  <path d={d} className="fill-popover" />
                  <path d={d} className="fill-foreground" fillOpacity={i ? 0.09 : 0.44} />
                  <Line d={d} tone="ink" />
                </g>
              )
            })}
            <Chain d={view([[cx, cz], [cx, 0]], false)} color={ACCENT} />
            <Dot x={x + cx * 0.28} y={150 - cz * 0.28} r={5} color={ACCENT} tone="ink" />
          </g>
        )
      })}
    </>
  ),

  // two gears, one twice the teeth of the other: their pitch circles roll on each other
  mechanisms: (
    <>
      <Shape d={wheel(WHEEL) + wheel(circle(0, 0, 5))} />
      <Shape d={pinion(gearRing(Z1)) + pinion(circle(0, 0, 4))} color={ACCENT} />
      <Line d={wheel(circle(0, 0, gear(Z2).rp)) + pinion(circle(0, 0, gear(Z1).rp))} tone="mid" dash />
      <Line d={pinion([[0, -4], [0, 4]], false) + pinion([[-4, 0], [4, 0]], false) + wheel([[0, -4], [0, 4]], false) + wheel([[-4, 0], [4, 0]], false)} tone="ink" width={STROKE.thin} />
    </>
  ),
} satisfies ChapterArt
