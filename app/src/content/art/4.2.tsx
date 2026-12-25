import { Bar, Line, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Cylinder, Dim, Hatch, Lens, Shape } from "./parts"
import { arc, circle, flat, iso, rect, type Vertex } from "./parts/iso"

/** The lesson's block, 100 × 60 × 30 with a pocket 18 deep and corners of R6; the cutter, 12 across, standing in the far right corner. */
const block = iso(98, 116, 1.15)
const POCKET = rect([-42, 12], [-21, 21], 6)
/** The same corner from above, 5 pixels to a millimeter, its drawn square corner at zero. */
const corner = flat(272, 62, 5)
const ROUND: Vertex[] = arc(-6, -6, 6, 0, 90)

/** A block cut open, 2.4 pixels to a millimeter: a slot 10 wide and 40 deep, four times its width, which is as far as it goes easily; a hole 5 across and 20 deep; a wall. */
const cut = flat(160, 32, 2.4)
const SECTION: Vertex[] = [[-52, 0], [-30, 0], [-30, -40], [-20, -40], [-20, 0], [9.5, 0], [9.5, -20], [12, -21.5], [14.5, -20], [14.5, 0], [34, 0], [34, -28], [40, -28], [40, 0], [42, 0], [42, -28], [52, -28], [52, -50], [-52, -50]]

export default {
  // the round cutter turns the corner of the pocket and leaves a sliver it can't reach
  "cnc-tool-access": (
    <>
      <Block
        at={block}
        x={[-50, 50]}
        y={[-30, 30]}
        z={[0, 30]}
        cuts={[
          {
            outline: POCKET,
            to: 12,
            inside: (
              <>
                <Cylinder at={block} c={[6, 15]} r={6} from={12} to={42} />
                <Cylinder at={block} c={[6, 15]} r={11} from={42} to={54} />
              </>
            ),
          },
        ]}
      />
      <Cylinder at={block} c={[6, 15]} r={6} from={30} to={42} />
      <Cylinder at={block} c={[6, 15]} r={11} from={42} to={54} />
      <Lens x={250} y={86} r={58} spot={block(12, 21, 30)}>
        <Shape d={corner([[-30, 0], [-6, 0], ...ROUND.toReversed(), [0, -30], [14, -30], [14, 14], [-30, 14]])} shade={0.09} line={false} />
        <Hatch d={corner([[-30, 0], [0, 0], [0, -30], [14, -30], [14, 14], [-30, 14]])} />
        <path d={corner([[0, 0], ...ROUND])} fill={ACCENT} fillOpacity={0.85} />
        <Line d={corner([[-30, 0], [-6, 0], ...ROUND.toReversed(), [0, -30]], false)} tone="ink" width={STROKE.join} />
        <Line d={corner([[-6, 0], [0, 0], [0, -6]], false)} color={ACCENT} width={STROKE.join} />
        <Line d={corner(circle(-6, -6, 6))} tone="ink" />
        <Line d={corner([[-7, -6], [-5, -6]], false) + corner([[-6, -7], [-6, -5]], false)} tone="ink" />
      </Lens>
    </>
  ),

  // cut open: how deep a slot may be is a matter of how wide it is
  "cnc-rules-cost": (
    <>
      <Shape d={cut(SECTION)} shade={0.09} line={false} />
      <Hatch d={cut(SECTION)} />
      <Line d={cut(SECTION)} tone="ink" width={STROKE.join} />
      {[0, 1, 2, 3].map((i) => (
        <Bar key={i} x={160 - 30 * 2.4 + 2} y={32 + i * 24 + 2} w={20} h={20} r={2} color={ACCENT} tone="mid" />
      ))}
      <Dim from={[160 - 30 * 2.4, 32]} to={[160 - 20 * 2.4, 32]} by={[0, -10]} />
    </>
  ),
} satisfies ChapterArt
