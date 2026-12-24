import { Arrow, Axes, Curve, Dot, Line, Mark, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Rods, Shape, Sketch, through } from "./parts"
import { arc, circle, flat, iso, poly, trace, type P3, type Vertex } from "./parts/iso"
import { t } from "@/lib/i18n"
import { ANSUR, atPct, density } from "../lessons/anthropometry.data"
import { domeCurve } from "../lessons/button-feel.dome"

/** Hand breadth, 62 to 107 mm across; how many people have it, up. */
const HANDS = { x: 16, y: 36, w: 288, h: 108 }
const breadth = (mm: number) => HANDS.x + (HANDS.w * (mm - 62)) / 45
const share = (group: "f" | "m") => (mm: number) => density(ANSUR.handBreadth[group], mm) / 0.11
/** Men's hands up to `mm`: the ones a hole that wide lets in. */
const within = (mm: number) => (v: number) => (v <= mm ? share("m")(v) : Number.NaN)

/**
 * A hand 193 long around a bar `d` thick, seen along the bar: from the palm the fingers go over it (77) and the thumb
 * under it (58), both 17 thick, so their tips stop 8.5 past the end of the path.
 */
function Grip({ x, y, d }: { x: number; y: number; d: number }) {
  const on = flat(x, y, 1.45)
  const loop = d / 2 + 8.5
  const reach = (length: number) => (((length - 8.5) / loop) * 180) / Math.PI
  const palm = d / 2 + 13
  return (
    <>
      <Rods
        of={[
          { d: on([...arc(0, 0, palm, 146, 188), [-palm - 7, -34], [-palm - 9, -40]], false), w: 26 * 1.45 },
          { d: on(arc(0, 0, loop, 146, 146 - reach(77)), false), w: 17 * 1.45 },
          { d: on(arc(0, 0, loop, 214, 214 + reach(58)), false), w: 17 * 1.45 },
        ]}
      />
      <Line d={on(arc(0, 0, loop + 7, 146 - reach(77) - 6, 146 - reach(77) + 12), false) + on(arc(0, 0, loop + 7, 214 + reach(58) - 14, 214 + reach(58) + 5), false)} tone="mid" />
      <Shape d={on(circle(0, 0, d / 2))} shade={0.09} color={ACCENT} />
      <Word x={x} y={y} size={16} middle color={ACCENT}>
        {`Ø${d}`}
      </Word>
    </>
  )
}

/** The model's six sections from the foot up: height, half width, half thickness. The front, where the button sits, lies on top here. */
const OVALS = [[0, 14.6, 13.4], [38, 15, 13.2], [80, 12.8, 10.4], [122, 12.4, 11.6], [160, 11.4, 10.4], [190, 10, 9.2]]
const brush = iso(72, 49, 1.13)
/** The smooth body the loft puts through them. */
const LOFT = through(OVALS)
/** The side of the body the reader loses sight of it at, left or right. */
const limb = (side: number) =>
  LOFT.map(([z, a, b]): P3 => {
    const t = Math.atan2(b, a)
    return [z, side * a * Math.cos(t), side * b * Math.sin(t)]
  })
const oval = ([, a, b]: number[], from = 0, to = 360) => arc(0, 0, 1, from, to).map(([u, v, curved]): Vertex => [u * a, v * b, curved])
const PAD = [...arc(134.5, 0, 4.5, -90, 90), ...arc(117.5, 0, 4.5, 90, 270)].map(([u, v]): P3 => [u, v, 10.8])

/** One of the sections square on, inside the circle as wide as it is. */
function Section({ of, x, y }: { of: number[]; x: number; y: number }) {
  const on = flat(x, y, 2)
  return (
    <>
      <Line d={on(circle(0, 0, of[1]))} dash />
      <Shape d={on(oval(of))} shade={0.09} color={ACCENT} />
    </>
  )
}

/** The lesson's silicone key, web 0.6 thick at 40°: force over travel, 0 to 1.4 mm across and 190 gf up. */
const KEY = domeCurve({ t: 0.6, angle: 40 })
const PRESS = { x: 24, y: 20, w: 236, h: 136 }
const point = (travel: number, force: number) => [PRESS.x + (PRESS.w * travel) / 1.4, PRESS.y + PRESS.h * (1 - force / 190)] as const
/** Where the drop is measured, clear of the curve. */
const DROP = 284
const [peak, contact] = [point(KEY.S1, KEY.F1), point(KEY.contact, KEY.F2)]

/** A small woman at a console from the side, everything at women's P5: millimeters forward of the seat back and above the floor. */
const seated = flat(82, 262, 0.212)
const P5 = (key: keyof typeof ANSUR) => atPct(ANSUR[key].f, 5)
const SEAT = P5("popliteal")
const SHOULDER = [61, SEAT + P5("shoulderSitting")] as const
const ELBOW = [61, SHOULDER[1] - P5("upperArm")] as const
const EYE = [117, SEAT + P5("eyeSitting")] as const
const [BUTTON, KNOB, FLOOR] = [[420, 660], [640, 715], 480] as const
/** The part of a circle about a joint that is in front of her and above the picture's lower edge. */
const swing = ([u, v]: readonly [number, number], r: number, top: number) => arc(u, v, r, (Math.asin((FLOOR - v) / r) * 180) / Math.PI, top)
const away = (d: number, angle: number): Vertex => [EYE[0] + d * Math.cos((angle * Math.PI) / 180), EYE[1] + d * Math.sin((angle * Math.PI) / 180)]
const at = ([u, v]: Vertex) => [82 + 0.212 * u, 262 - 0.212 * v] as const

export default {
  // men's hands, and women's behind them: a hole for the average hand, 88, stops half of the men; one for P95, 96, lets 95% in
  anthropometry: (
    <>
      <Curve {...HANDS} f={share("f")} from={62} to={107} tone="mid" width={STROKE.join} />
      <Curve {...HANDS} f={within(96)} from={62} to={107} steps={450} color={ACCENT} width={0} area />
      <Curve {...HANDS} f={share("m")} from={62} to={107} tone="ink" />
      <Line d={`M${HANDS.x} ${HANDS.y + HANDS.h}H${HANDS.x + HANDS.w}`} width={STROKE.join} />
      <Line d={`M${breadth(88)} ${HANDS.y + 4}V${HANDS.y + HANDS.h}`} tone="ink" dash />
      <Line d={`M${breadth(96)} ${HANDS.y + 4}V${HANDS.y + HANDS.h}`} color={ACCENT} width={STROKE.subject} />
      <Word x={breadth(77)} y={26} size={14} middle tone="mid">
        {t("女性", "Women")}
      </Word>
      <Word x={breadth(97.5)} y={98} size={14} start>
        {t("男性", "Men")}
      </Word>
      <Word x={breadth(88)} y={26} size={14} middle>
        P50
      </Word>
      <Word x={breadth(96)} y={26} size={14} middle color={ACCENT}>
        P95
      </Word>
      <Word x={breadth(88)} y={159} size={14} middle>
        88
      </Word>
      <Word x={breadth(96)} y={159} size={14} middle color={ACCENT}>
        96
      </Word>
    </>
  ),

  // the same hand around two handles: at Ø38 the fingertips and the thumb just meet, at Ø60 they can't close
  grip: (
    <>
      <Grip x={96} y={74} d={38} />
      <Grip x={236} y={82} d={60} />
      <Mark x={150} y={26} ok />
      <Mark x={296} y={26} />
    </>
  ),

  // the handle's shape is six ovals and the loft through them: nearly round at the foot, flat where the hand holds it, thicker under the button
  toothbrush_handle: (
    <>
      <Shape d={poly([...limb(1), ...oval(LOFT[LOFT.length - 1], 40, -140).map(([y, z]): P3 => [190, y, z]), ...limb(-1).toReversed(), ...oval(LOFT[0], 220, 40).map(([y, z]): P3 => [0, y, z])].map((p) => brush(...p)), true)} />
      {OVALS.map((o) => (
        <Sketch key={o[0]} at={brush} plane="yz" outline={oval(o)} w={o[0]} />
      ))}
      <Line d={trace(brush, PAD, true)} tone="ink" />
      <Line d="M58 107L67 69M233 58L163 87" tone="mid" />
      <Section of={OVALS[0]} x={52} y={136} />
      <Section of={OVALS[2]} x={262} y={48} />
    </>
  ),

  // press the key and the force climbs to 150, then falls to half of that before the contacts meet: that drop is the click
  "button-feel": (
    <>
      <Axes {...PRESS} />
      <Curve {...PRESS} f={(w) => KEY.ret(w) / 190} to={1.4} tone="mid" width={STROKE.thin} steps={280} />
      <Curve {...PRESS} f={(w) => KEY.press(w) / 190} to={1.4} tone="ink" steps={280} />
      <Curve {...PRESS} f={(w) => (w >= KEY.S1 && w <= KEY.contact ? KEY.press(w) / 190 : Number.NaN)} to={1.4} color={ACCENT} width={3.5} steps={280} />
      <Line d={`M${peak[0]} ${peak[1]}H${DROP + 8}M${contact[0]} ${contact[1]}H${DROP + 8}`} color={ACCENT} dash />
      <Arrow x={DROP} y={peak[1]} to={[DROP, contact[1] - 2]} color={ACCENT} />
      <Dot x={peak[0]} y={peak[1]} r={5} tone="ink" color={ACCENT} />
      <Dot x={contact[0]} y={contact[1]} r={5} tone="ink" color={ACCENT} />
      <Word x={peak[0]} y={peak[1] - 15} size={14} middle>
        F1
      </Word>
      <Word x={contact[0]} y={contact[1] + 19} size={14} middle>
        F2
      </Word>
      <Word x={DROP} y={contact[1] + 14} size={14} middle color={ACCENT}>
        {`${Math.round(KEY.snap * 100)}%`}
      </Word>
    </>
  ),

  // what a small woman reaches: the button inside the swing of her forearm (401), the knob within her straight arm (661);
  // her eyes rest on the screen 15° below the horizontal
  "reach-vision": (
    <>
      <path d={seated([[SHOULDER[0], FLOOR], ...swing(SHOULDER, P5("armLength"), 26), [SHOULDER[0], 1157]])} fill={ACCENT} fillOpacity={0.14} />
      <path d={seated([...swing(ELBOW, P5("forearmHand"), 90), [ELBOW[0], FLOOR]])} fill={ACCENT} fillOpacity={0.2} />
      <Line d={seated(swing(SHOULDER, P5("armLength"), 26), false)} color={ACCENT} width={STROKE.subject} />
      <Line d={seated(swing(ELBOW, P5("forearmHand"), 90), false)} color={ACCENT} width={STROKE.subject} />
      <Line d={seated([[EYE[0] + 40, EYE[1]], [EYE[0] + 560, EYE[1]]], false)} dash />
      <Line d={seated([away(50, -15), away(680, -15)], false)} tone="ink" />
      <Rods of={[{ d: seated([[away(700, -15)[0] + 40, away(700, -15)[1] + 150], [away(700, -15)[0] - 40, away(700, -15)[1] - 150]], false), w: 5 }]} shade={0.44} />
      <Rods
        of={[
          { d: seated([[80, FLOOR + 90], [74, 780]], false), w: 37 },
          { d: seated([[74, 780], [70, 1000]], false), w: 17 },
          { d: seated([[66, 1035], [72, 1078]], false), w: 34 },
        ]}
      />
      <Dot x={at(EYE)[0]} y={at(EYE)[1]} r={2.2} tone="ink" />
      <Rods of={[{ d: seated([[61, SHOULDER[1] - 20], ELBOW, [BUTTON[0] - 20, BUTTON[1] - 5]], false), w: 13 }]} />
      <Dot x={at(BUTTON)[0]} y={at(BUTTON)[1]} r={5} tone="ink" color={ACCENT} />
      <Dot x={at(KNOB)[0]} y={at(KNOB)[1]} r={5} tone="ink" color={ACCENT} />
      <Word x={at(away(420, -7))[0]} y={at(away(420, -7))[1]} size={12} middle>
        15°
      </Word>
    </>
  ),
} satisfies ChapterArt
