import { Arrow, Line, Paper, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Extrude, Tree } from "./parts"
import { circle, iso, ray, rect, trace, type P3 } from "./parts/iso"

const imported = iso(216, 98, 1.5)
const [box, lid] = [iso(76, 104, 1.27), iso(244, 90, 1.27)]
/** The box's inner wall, and the lid's lip drawn 0.5 inside it. */
const INNER = rect([-27, 27], [-17, 17])
const LIP = rect([-26.5, 26.5], [-16.5, 16.5])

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
} satisfies ChapterArt
