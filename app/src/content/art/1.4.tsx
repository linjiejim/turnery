import { Arrow, Line, Paper, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Extrude, Tree } from "./parts"
import { circle, iso, ray, rect, trace, type P3 } from "./parts/iso"

const imported = iso(216, 98, 1.5)
const [box, lid] = [iso(76, 104, 1.27), iso(244, 90, 1.27)]
/** The box's inner wall, and the lid's lip drawn 0.5 inside it. */
const INNER = rect([-27, 27], [-17, 17])
const LIP = rect([-26.5, 26.5], [-16.5, 16.5])

/** direct-modeling: the lesson's plate, its right side pulled out by 24, the boss with its sides leaning in 20°. */
const plate = iso(140, 104, 1.42)
const [FOOT, TOP] = [14, 14 - 16 * Math.tan((20 * Math.PI) / 180)]

export default {
  // an imported solid is one entry without a history: a hole is moved by its face, 40 apart to 50, not by a dimension
  "1.4.2": (
    <>
      <Paper x={16} y={50} w={92} h={80}>
        <Tree x={28} y={66} rows={[{ w: 48 }, { w: 40, off: true }, { w: 30, off: true }]} />
      </Paper>
      <Block at={imported} x={[-45, 45]} y={[-20, 20]} z={[0, 16]} cuts={[{ outline: circle(-20, 0, 7) }, { outline: circle(30, 0, 7), color: ACCENT }]} />
      <Line d={trace(imported, circle(20, 0, 7).slice(15, 45).map(([x, y]): P3 => [x, y, 16]))} tone="mid" dash />
      <Line d={trace(imported, circle(30, 0, 7).map(([x, y]): P3 => [x, y, 16]), true)} color={ACCENT} width={STROKE.subject} />
      <Arrow {...ray(imported, [6, 0, 16], [21, 0, 16])} color={ACCENT} />
    </>
  ),

  // drawn in one space: the lid's lip (the lid lies on its back) is sketched from the box's inner wall
  "1.4.3": (
    <>
      <Block at={box} x={[-30, 30]} y={[-20, 20]} z={[0, 24]} cuts={[{ outline: INNER, to: 3 }]} />
      <Line d={trace(box, INNER.map(([x, y]): P3 => [x, y, 24]), true)} color={ACCENT} width={STROKE.subject} />
      <Block at={lid} x={[-30, 30]} y={[-20, 20]} z={[0, 4]} />
      <Extrude at={lid} plane="xy" outline={LIP} from={4} to={10} cuts={[{ outline: rect([-23.5, 23.5], [-13.5, 13.5]), to: 4 }]} color={ACCENT} />
      <Arrow x={145} y={90} w={30} color={ACCENT} />
    </>
  ),

  // one face taken by hand and pulled: the faces beside it grow along
  "direct-modeling": (
    <>
      <Extrude at={plate} plane="xy" outline={rect([-40, 64], [-25, 25])} from={0} to={10} cuts={[{ outline: circle(22, 0, 6) }]} side={{ start: 1, color: ACCENT }} />
      <Line d={trace(plate, [[40, 25, 10], [40, -25, 10], [40, -25, 0]])} tone="mid" dash />
      <Extrude at={plate} plane="xy" outline={rect([-20 - FOOT, -20 + FOOT], [-FOOT, FOOT])} end={rect([-20 - TOP, -20 + TOP], [-TOP, TOP])} from={10} to={26} />
      <Arrow {...ray(plate, [66, 0, 5], [88, 0, 5])} color={ACCENT} width={STROKE.subject} />
    </>
  ),
} satisfies ChapterArt
