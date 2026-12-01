import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  comfortDiameter,
  contactArea,
  EDGE,
  GripScene,
  handLength,
  POWER_RANGE,
  PRECISION_RANGE,
  ridgeFingers,
  SHARP,
  sizeFault,
  tooSharp,
  wrapOf,
  type GripKind,
  type GripState,
  type HandSize,
  type Section,
} from "./grip.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.2.2 「握持与把手」: power vs precision grip, handle diameter, hand size, cross-section, rounded corners,
 * finger grooves. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its
 * change, and what goes too far is drawn in the scene: a diameter outside the grip's range, a round handle
 * slipping, corners too sharp, fingers on the ridges between grooves.
 */

const GRIP_NAME: Record<GripKind, string> = { power: t("力量型握持", "Power grip"), precision: t("精确型握持", "Precision grip") }
const HAND_NAME: Record<HandSize, string> = { f5: t("女性 P5", "Woman P5"), m50: t("男性 P50", "Man P50"), m95: t("男性 P95", "Man P95") }
const SECTION_NAME: Record<Section, string> = { round: t("圆形", "Round"), oval: t("椭圆", "Oval"), tri: t("圆角三角", "Rounded triangle") }

function Switch<T extends string>({ label, value, options, onChange, className = "mt-4" }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={`${className} flex items-center gap-3`}>
      <span className="text-small font-medium">{label}</span>
      <Segmented size="sm" aria-label={label} value={value} onValueChange={onChange} options={options} />
    </div>
  )
}

const handOptions = (["f5", "m50", "m95"] as HandSize[]).map((v) => ({ value: v, label: HAND_NAME[v] }))
const gripOptions = (["power", "precision"] as GripKind[]).map((v) => ({ value: v, label: GRIP_NAME[v] }))

function overlapText(s: GripState) {
  const o = wrapOf(s.section, s.diameter, s.hand, s.edge).overlap
  if (o > 4) return t(`拇指压住手指约 ${o.toFixed(0)} mm`, `Thumb over fingers by about ${o.toFixed(0)} mm`)
  if (o >= -4) return t("拇指和手指刚好碰上", "Thumb and fingers just meet")
  return t(`拇指和手指之间差约 ${(-o).toFixed(0)} mm`, `A gap of about ${(-o).toFixed(0)} mm between thumb and fingers`)
}

/** Why the diameter is out of the grip's range (the scene says what it looks like). */
function SizeHint({ s }: { s: GripState }) {
  const fault = sizeFault(s)
  if (!fault) return null
  if (s.grip === "power")
    return (
      <Hint tone="warning">
        {fault === "thick"
          ? t(
              "超出 NIOSH 给力量型握持的 32–51 mm。太粗，手指包不住，只剩指尖在使劲，握力反而下降。",
              "Over the 32–51 mm NIOSH gives for a power grip. Too thick, and the fingers can't wrap it: only the fingertips pull, and grip force drops.",
            )
          : t(
              "低于 NIOSH 给力量型握持的 32–51 mm。太细，手指缩成拳头，力气用不上。",
              "Under the 32–51 mm NIOSH gives for a power grip. Too thin, and the fingers close into a fist: their strength goes nowhere.",
            )}
      </Hint>
    )
  return (
    <Hint tone="warning">
      {fault === "thick"
        ? t(
            "超出 NIOSH 给精确型握持的 6–13 mm。太粗，指尖捏不拢，就成了整只手去握，细活控制不好。",
            "Over the 6–13 mm NIOSH gives for a precision grip. Too thick, and the fingertips can't close on it: the whole hand takes over, and fine control is lost.",
          )
        : t(
            "低于 NIOSH 给精确型握持的 6–13 mm。太细，要捏得很紧才拿得住，手容易累。",
            "Under the 6–13 mm NIOSH gives for a precision grip. Too thin, and it takes a hard pinch to hold: the hand tires.",
          )}
    </Hint>
  )
}

const STEPS: StepDef<GripState, GripScene>[] = [
  {
    title: t("两种握法", "Two kinds of grip"),
    label: t("握法", "Grip"),
    say: t(
      "握东西有两种方式。力量型握持，手掌、四指和拇指一起包住把手，用来使劲；精确型握持，只用指腹捏住细杆，用来控制。握法一定，把手该多粗也就定了。",
      "There are two ways to hold something. A power grip wraps the palm, four fingers and thumb round the handle, for force; a precision grip pinches a thin rod with the finger pads, for control. Once the grip is set, so is how thick the handle should be.",
    ),
    // The contact patches light up as the wrap is named; the precision grip takes over as it's named.
    show: ({ c, at }) => {
      at(0.28, () => c.demo({ contact: true }))
      at(0.5, () => c.demo({ grip: "precision" }))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Switch className="" label={t("握法", "Grip")} value={s.grip} onChange={(g: GripKind) => c.setGrip(g)} options={gripOptions} />
        <ParamSlider
          className="px-0"
          label={t("把手直径", "Handle diameter")}
          value={s.diameter}
          min={4}
          max={60}
          onChange={(v) => c.setDiameter(v)}
          hint={t("换一种握法，再把直径拖到另一种握法的粗细。", "Switch the grip, then drag the diameter to the other grip's size.")}
        />
        <SizeHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>力量型握持用在锤子、锯、锅柄上；精确型握持用在笔、镊子、调细节的小螺丝刀上。</p>
        <p>两种握法要的粗细差好几倍。美国 NIOSH 的手工具选择指南建议：力量型单柄工具的直径 1¼–2 英寸（约 32–51 mm），精确型 ¼–½ 英寸（约 6–13 mm）。</p>
      </>,
      <>
        <p>Power grips are for hammers, saws and pan handles; precision grips for pens, tweezers and small screwdrivers for fine adjustments.</p>
        <p>The two need sizes several times apart. NIOSH's guide to selecting hand tools recommends a diameter of 1¼–2 in (about 32–51 mm) for single-handle power tools, and ¼–½ in (about 6–13 mm) for precision.</p>
      </>,
    ),
    task: { label: t("打开接触面，再切换两种握法，比比手碰到哪里", "Turn on the contact view, then switch between the grips and compare where the hand touches"), done: (s) => s.switchedGrip && s.triedContact },
    extra: ({ s, c }) => (
      <>
        <Switch
          label={t("显示", "Show")}
          value={s.contact ? "contact" : "hand"}
          onChange={(v) => c.setContact(v === "contact")}
          options={[
            { value: "hand", label: t("手", "Hand") },
            { value: "contact", label: t("接触面", "Contact") },
          ]}
        />
        {s.contact && (
          <Hint>
            {s.grip === "power"
              ? t("手掌、四指和拇指都贴在把手上，力分散在一大片皮肤上，能用大力，也不容易压疼。", "Palm, fingers and thumb all bear on the handle. The load spreads over a large area of skin: you can push hard without it hurting.")
              : t("只有三个指腹碰到细杆。接触小、力气小，可指尖最灵敏，控制最细。", "Only three finger pads touch the thin rod. Small contact, little force, but the fingertips are the most sensitive part of the hand, so control is finest.")}
          </Hint>
        )}
      </>
    ),
  },
  {
    title: t("直径：包得住多少", "Diameter: how far the hand wraps"),
    label: t("直径", "Diameter"),
    say: t(
      "力量型握持，把手太粗，手指包不住，只能靠指尖扒着；太细，手指攥成拳，力气用不上。多数人握力最大的直径在 38 mm 左右，这时拇指和手指刚好碰上。",
      "In a power grip, a handle too thick can't be wrapped, and only the fingertips cling on; too thin, and the fingers close into a fist and can't use their strength. Most people grip hardest at about 38 mm, where thumb and fingers just meet.",
    ),
    // It starts too thick; 「太细」 and 「38 mm」 come about a third and three fifths of the way in.
    show: ({ c, at }) => {
      at(0.33, () => c.diameterTo(24))
      at(0.6, () => c.diameterTo(38))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("把手直径", "Handle diameter")} value={s.diameter} min={15} max={70} onChange={(v) => c.setDiameter(v)} />
        <SizeHint s={s} />
      </div>
    ),
    body: byLocale(
      <p>NIOSH 的 32–51 mm 是给一群人的范围。范围之内取多少，看用的人手多大，下一步细说。</p>,
      <p>NIOSH's 32–51 mm is a range for a population. Where to sit inside it depends on how big the users' hands are: the next step.</p>,
    ),
    task: {
      label: t("自己把直径调到拇指和手指刚好碰上，且在 32–51 mm 之间", "Set the diameter yourself so thumb and fingers just meet, within 32–51 mm"),
      done: (s) => s.fitFound,
    },
    extra: ({ c }) => (
      <Predict
        question={t("同一只手，把手越粗，握力越大吗？", "For the same hand, does a thicker handle always give a stronger grip?")}
        options={byLocale(["越粗越大", "中间某个直径最大，太粗太细都下降", "越细越大"], ["The thicker, the stronger", "It peaks at some middle diameter and falls off either side", "The thinner, the stronger"])}
        answer={1}
        explain={t(
          "Edgren 等（2004）在 25–76 mm 的圆柱上测握力，大多数人在 38 mm 左右最大，再粗就一路下降。Kong 和 Lowe（2005）的实验里，30–40 mm 被评为最舒服。",
          "Edgren et al. (2004) measured grip force on cylinders from 25 to 76 mm: most people were strongest at about 38 mm, and force fell steadily on larger handles. In Kong and Lowe (2005), 30–40 mm handles were rated the most comfortable.",
        )}
        onReveal={() => c.setDiameter(38)}
      />
    ),
    note: t(
      "视图里的手是简化模型：手指沿着把手表面贴过去，拇指和手指重叠多少只是示意，不是测量值。",
      "The hand in the view is a simplified model: the fingers follow the handle's surface, and how much thumb and fingers overlap is only illustrative, not measured.",
    ),
    noteTitle: t("关于模型", "About the model"),
  },
  {
    title: t("手大手小", "Big hands, small hands"),
    label: t("手的大小", "Hand size"),
    say: t(
      "合适的直径跟着手变，大约是手长的五分之一。同一根 38 mm 的把手，手小的女性包不住，手大的男性又嫌细。所以指南给的是一个范围。",
      "The right diameter follows the hand: about a fifth of its length. The same 38 mm handle is too thick for a small woman's hand to wrap, and a little thin for a large man's. That is why guides give a range.",
    ),
    show: ({ c, at }) => {
      at(0.42, () => c.demo({ hand: "f5" }))
      at(0.6, () => c.demo({ hand: "m95" }))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Switch className="" label={t("手", "Hand")} value={s.hand} onChange={(h: HandSize) => c.setHand(h)} options={handOptions} />
        <ParamSlider className="px-0" label={t("把手直径", "Handle diameter")} value={s.diameter} min={15} max={70} onChange={(v) => c.setDiameter(v)} />
        <div>
          <Readout label={t("手长", "Hand length")} value={handLength(s.hand).toFixed(0)} unit="mm" />
          <Readout label={t("这只手最舒服约", "Most comfortable ≈")} value={comfortDiameter(s.hand).toFixed(0)} unit="mm" tone="primary" />
        </div>
        <SizeHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>Kong 和 Lowe（2005）的实验里，最舒服的直径约为手长的 19.7%。按 ANSUR II 的手长算，女性 P5 约 32 mm，男性 P95 约 41 mm。</p>
        <p>这只是 24 个人的实验，给的是趋势，不是标准值。工具也常做大小两种，或者用套筒加粗，让一根把手照顾更多的手。</p>
      </>,
      <>
        <p>In Kong and Lowe (2005), the most comfortable diameter was about 19.7% of hand length. With ANSUR II hand lengths, that's about 32 mm for a P5 woman and about 41 mm for a P95 man.</p>
        <p>That was an experiment with 24 people: it shows a trend, not a standard value. Tools also often come in two sizes, or take a sleeve to thicken them, so one handle serves more hands.</p>
      </>,
    ),
    task: { label: t("三种手都试一下，看各自刚好碰上的直径", "Try all three hands, and find where each just meets"), done: (s) => s.hands.length >= 3 },
  },
  {
    title: t("截面：拧得动，摸得出方向", "Section: torque and orientation"),
    label: t("截面", "Section"),
    say: t(
      "圆截面只能靠摩擦传扭矩，手一滑，把手就在手里打转。换成圆角三角形，手指顶住棱，手和把手一起转，同样的握力能拧得更紧。",
      "A round section passes torque by friction alone: if the hand slips, the handle spins in it. Make it a rounded triangle, and the fingers push on the corners, so hand and handle turn together: the same grip turns harder.",
    ),
    // Twist the round one as the slip is named, swap to the triangle, then twist again as 「一起转」 is said.
    show: ({ c, at }) => {
      at(0.12, () => c.twistOnce())
      at(0.45, () => c.demo({ section: "tri" }))
      at(0.6, () => c.twistOnce())
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Switch className="" label={t("截面", "Section")} value={s.section} onChange={(v: Section) => c.setSection(v)} options={(["round", "oval", "tri"] as Section[]).map((v) => ({ value: v, label: SECTION_NAME[v] }))} />
        <p className="text-small text-muted-foreground">{t("换一种截面，它会拧一下给你看。", "Pick a section, and it is twisted for you to see.")}</p>
        {s.lastTwist === "round" && (
          <Hint tone="warning">
            {t("圆把手转过去了，手没跟着动：扭矩全靠握紧产生的摩擦，手上有油、有汗就更打滑。", "The round handle turned and the hand didn't: all the torque comes from friction, from squeezing, and oil or sweat makes it slip more.")}
          </Hint>
        )}
        {s.lastTwist && s.lastTwist !== "round" && <Hint>{t("棱卡住了手，手和把手一起转：同样的握力能传更大的扭矩。", "The corners caught the hand and both turned together: the same grip passes on more torque.")}</Hint>}
      </div>
    ),
    body: byLocale(
      <>
        <p>研究里，三角形截面的把手比圆形的能拧出更大的扭矩（Cochran 和 Riley，1986）。六角形、扁的截面也有棱，拧的时候手指顶住棱，靠形状传力。</p>
        <p>扁的截面还有一个好处：不用看，手一握就知道朝向。刀和锤子的把手常做成椭圆，让手感跟刃口、锤头的方向对上。</p>
      </>,
      <>
        <p>In studies, triangular handles produced more torque than round ones (Cochran and Riley, 1986). Hexagonal and flattened sections have corners too: when you twist, the fingers push against them, and the shape carries the load.</p>
        <p>A flattened section has another benefit: you know which way it faces without looking. Knife and hammer handles are often oval so that the feel lines up with the blade or the head.</p>
      </>,
    ),
    task: { label: t("圆的和不圆的都拧一下，看手跟不跟着转", "Twist a round one and one that isn't, and see whether the hand turns with it"), done: (s) => s.twisted.includes("round") && (s.twisted.includes("oval") || s.twisted.includes("tri")) },
  },
  {
    title: t("棱角倒圆，不留锐边", "Round the corners, no sharp edges"),
    label: t("圆角", "Round edges"),
    say: t(
      "有棱才拧得动，可棱一尖，握紧和拧的时候，压力全挤在几条棱上，硌手。所以棱角都要倒成圆弧，把手上不留锐边。",
      "Corners are what let you turn it, but make them sharp, and gripping and twisting crowd the pressure onto a few edges: it digs in. So round every corner into an arc, and leave no sharp edges on the handle.",
    ),
    show: ({ c, at }) => {
      at(0.18, () => c.edgeTo(1))
      at(0.68, () => c.edgeTo(EDGE))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider
          className="px-0"
          label={t("棱角圆角", "Corner radius")}
          value={s.edge}
          min={0.5}
          max={10}
          step={0.5}
          onChange={(v) => c.setEdge(v)}
          hint={t("圆角三角形截面，周长不变：圆角越大越接近圆，越小棱越尖。", "A rounded triangle with the same perimeter: a bigger radius gets closer to round, a smaller one gives sharper corners.")}
        />
        {tooSharp(s) && (
          <Hint tone="warning">
            {t(
              `圆角小于 ${SHARP} mm，棱几乎是一条线：握紧、拧的时候，压力集中在棱上，硌手。${SHARP} mm 是这节课取的示意分界，不是标准值。`,
              `Under ${SHARP} mm, each corner is almost a line: gripping and twisting concentrate the pressure on it, and it digs in. ${SHARP} mm is this lesson's illustrative line, not a standard value.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>同样的握力，压在越窄的地方，压强越大。棱越尖，手和棱接触的那条带子越窄，所以尖棱硌手、钝棱不硌。NIOSH 的手工具指南也建议选没有锐边的把手。</p>
        <p>圆角也不是越大越好：大到接近圆，又回到上一步那根打滑的圆把手。截面的棱、端面的边，凡是手会碰到的都要倒圆。</p>
      </>,
      <>
        <p>The same grip pressing on a narrower strip means more pressure. The sharper the corner, the narrower the strip where the hand meets it: that is why sharp corners dig in and blunt ones don't. NIOSH's hand tool guide also recommends handles without sharp edges.</p>
        <p>A bigger radius isn't always better either: rounded until it's nearly a circle, it's the slipping round handle of the step before. The section's corners, the end face's edges: round every edge the hand touches.</p>
      </>,
    ),
  },
  {
    title: t("别做指槽", "Skip the finger grooves"),
    label: t("指槽", "Grooves"),
    say: t(
      "把手上做一排指槽，看着贴心，可槽距只能按一种手来定。这根按中等身材男性的手做，换一只小手，手指就压在凸棱上。要防滑，用软胶包覆或表面纹理。",
      "A row of finger grooves looks thoughtful, but their spacing can only suit one hand. This one is spaced for an average man's hand; with a smaller hand, the fingers press on the ridges. For grip, use a soft overmould or a surface texture.",
    ),
    show: ({ c, at }) => {
      at(0.58, () => c.demo({ hand: "f5" }))
      at(0.82, () => c.demo({ grooves: false }))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Switch
          className=""
          label={t("把手", "Handle")}
          value={s.grooves ? "grooves" : "plain"}
          onChange={(v) => c.setGrooves(v === "grooves")}
          options={[
            { value: "plain", label: t("光面", "Plain") },
            { value: "grooves", label: t("指槽", "Finger grooves") },
          ]}
        />
        <Switch className="" label={t("手", "Hand")} value={s.hand} onChange={(h: HandSize) => c.setHand(h)} options={handOptions} />
        {ridgeFingers(s).length > 0 && (
          <Hint tone="warning">
            {t(
              "槽距按男性 P50 的手宽定，约 22 mm 一格。这只手的指距对不上，有手指压在凸棱上，压力集中在一条棱上。",
              "The grooves are spaced for a P50 man's hand breadth, about 22 mm apart. This hand's fingers don't line up: some press on the ridges, and the pressure concentrates on a line.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>指距随手变：ANSUR II 里，女性 P5 和男性 P95 的手宽差 20 多 mm，摊到四根手指上，每根差出近 6 mm。槽距一定，总有人的手指落在凸棱上。NIOSH 的指南明确建议选没有指槽的把手。</p>,
      <p>
        Finger spacing follows the hand: in ANSUR II, a P5 woman's and a P95 man's hand breadths differ by over 20 mm, close to 6 mm per finger. With the spacing fixed, someone's fingers always land on the ridges. NIOSH's guide says plainly to choose handles without finger grooves.
      </p>,
    ),
    task: { label: t("开着指槽换一只小手看看", "With the grooves on, try a smaller hand"), done: (s) => s.grooveMismatch },
  },
]

// ------------------------------------------------------------------ the overlay: a diameter scale

const W = 270
const MAX = 70
const px = (mm: number) => 10 + (Math.min(mm, MAX) / MAX) * (W - 20)

function Scale({ s }: { s: GripState }) {
  const comfort = comfortDiameter(s.hand)
  return (
    <svg width={W} height={70} viewBox={`0 0 ${W} 70`} className="block text-foreground" aria-label={t("直径刻度", "Diameter scale")}>
      {(
        [
          [PRECISION_RANGE, t("精确型", "Precision")],
          [POWER_RANGE, t("力量型", "Power")],
        ] as const
      ).map(([[a, b], name]) => (
        <g key={name} className="text-success">
          <rect x={px(a)} y={18} width={px(b) - px(a)} height={14} rx={2} fill="currentColor" fillOpacity={0.16} stroke="currentColor" strokeOpacity={0.5} />
          <text x={(px(a) + px(b)) / 2} y={13} textAnchor="middle" fill="currentColor" className="text-caption">
            {name}
          </text>
        </g>
      ))}
      <line x1={10} x2={W - 10} y1={32} y2={32} stroke="currentColor" strokeOpacity={0.4} />
      {[0, 10, 20, 30, 40, 50, 60, 70].map((x) => (
        <g key={x} className="text-muted-foreground">
          <line x1={px(x)} x2={px(x)} y1={32} y2={36} stroke="currentColor" />
          <text x={px(x)} y={48} textAnchor="middle" fill="currentColor" className="text-caption tabular">
            {x}
          </text>
        </g>
      ))}
      {s.grip === "power" && s.step >= 2 && (
        <g className="text-primary">
          <path d={`M${px(comfort)},34 l-4,7 h8 z`} fill="currentColor" />
          <text x={px(comfort)} y={64} textAnchor="middle" fill="currentColor" className="text-caption">
            {t("这只手最舒服", "Most comfortable")}
          </text>
        </g>
      )}
      <line x1={px(s.diameter)} x2={px(s.diameter)} y1={14} y2={34} className={sizeFault(s) ? "text-destructive" : "text-foreground"} stroke="currentColor" strokeWidth={2.5} />
    </svg>
  )
}

function Panel({ s }: { s: GripState }) {
  return (
    <div className="w-[17.5rem] rounded-lg border bg-popover p-3 shadow-popover">
      <div className="mb-1 flex items-baseline justify-between text-small">
        <span className="font-medium">{t("把手直径", "Handle diameter")}</span>
        <span className="font-mono text-caption tabular text-muted-foreground">Ø{s.diameter} mm</span>
      </div>
      <Scale s={s} />
      <div className="mt-1 text-caption text-muted-foreground">{t("色带：NIOSH 手工具选择指南", "Bands: NIOSH guide to selecting hand tools")}</div>
      {s.grip === "power" && <div className="mt-2 text-small">{overlapText(s)}</div>}
      {s.contact && (
        <div className="mt-1 text-small text-muted-foreground">
          {t(`接触面积约 ${contactArea(s).toFixed(0)} cm²（模型估算）`, `Contact area about ${contactArea(s).toFixed(0)} cm² (model estimate)`)}
        </div>
      )}
    </div>
  )
}

/** 思路卡: the order, how to ask an agent for this handle, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定握法：要使劲的工具用力量型握持，直径在 32–51 mm 里取",
      "按用的人定直径：约为手长的五分之一，人群混杂取中间值，比如 38 mm",
      "截面做成圆角三角形或椭圆，手指有棱可顶，拧得动、摸得出方向",
      "棱角倒圆，手碰得到的边都不留锐边",
      "表面做光面，不做指槽；要防滑，留出软胶或纹理的区域",
      "握持段比大手的手宽长；直径、圆角、长度都做成参数",
    ],
    prompt:
      "建一根力量型握持的工具把手，轴线沿 X。截面是圆角三角形，一条平边朝上：三条直边各约 27 mm，三个角倒 R6 圆弧，周长约 119 mm，和直径 38 mm 的圆一样。握持段长 120 mm，比 P95 男性的手宽（约 96 mm）长出一截。表面光面，不做指槽；两端端面的边也倒圆，不留锐边。把等效直径 D=38、棱角圆角 R=6、握持长度 L=120 做成参数，直边长度由 D 和 R 算出来。建完量一下截面周长、最小圆角和握持长度。",
    check: [
      "等效直径在不在力量型的 32–51 mm 里：不是按笔的 6–13 mm 做，也不是越粗越好",
      "截面是不是真的不圆：正圆把手拧的时候只靠摩擦，手一滑就打转",
      "最小圆角量出来多少：截面的棱、端面的边，有没有漏掉的锐边",
      "表面是不是光面：没有指槽，槽距只合一种手",
      "直径是按谁的手定的：只照顾大手，手小的人包不住；要么取中间值，要么出大小两种",
      "把 D 改成 34、R 改成 4，截面能不能跟着重建，周长是不是跟着变",
    ],
  },
  {
    order: [
      "Choose the grip first: a tool for force takes a power grip, with a diameter within 32–51 mm",
      "Size it for the users: about a fifth of hand length; for a mixed group, the middle, such as 38 mm",
      "Give it a rounded-triangle or oval section: corners for the fingers to push on, for torque and for orientation",
      "Round the corners: no sharp edge anywhere the hand touches",
      "Keep the surface plain, without finger grooves; for grip, leave areas for a soft overmould or texture",
      "Make the grip longer than a large hand is broad; keep diameter, corner radius and length as parameters",
    ],
    prompt:
      "Build a tool handle for a power grip, its axis along X. The section is a rounded triangle with one flat side up: three straight sides of about 27 mm each, three corners rounded R6, a perimeter of about 119 mm, the same as a 38 mm circle. The grip is 120 mm long, longer than a P95 man's hand breadth (about 96 mm). Plain surface, no finger grooves; round the edges of both end faces too, no sharp edges. Make the equivalent diameter D=38, corner radius R=6 and grip length L=120 parameters, with the straight side length worked out from D and R. Measure the section's perimeter, the smallest radius and the grip length when you're done.",
    check: [
      "Is the equivalent diameter within the power grip's 32–51 mm? Not the 6–13 mm of a pen, and not the thicker the better",
      "Is the section really not round? A round handle turns on friction alone, and spins when the hand slips",
      "What does the smallest radius measure? Any sharp edge left on the corners or the end faces?",
      "Is the surface plain? No finger grooves: their spacing suits only one hand",
      "Whose hand is the diameter for? Sized for large hands, small hands can't wrap it: take the middle, or make two sizes",
      "Set D to 34 and R to 4: does the section rebuild, and does the perimeter follow?",
    ],
  },
)

const lesson: LessonDef<GripState, GripScene> = {
  id: "grip",
  codes: ["6.2.2"],
  title: t("握持与把手", "Grip and handles"),
  create: (v, emit) => new GripScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先分清握法：力量型包住把手，约 32–51 mm；精确型用指腹捏，约 6–13 mm",
      "最合适的直径随手的大小变，约为手长的 20%；一根把手要照顾一群手，所以给的是范围",
      "非圆截面帮你拧得动、摸得出方向；棱角倒圆，别做只合一种手的指槽",
    ],
    [
      "Know the grip first: a power grip wraps the handle, about 32–51 mm; a precision grip pinches with the pads, about 6–13 mm",
      "The best diameter changes with hand size, about 20% of hand length; one handle serves many hands, so aim for a range",
      "Non-round sections help with torque and orientation; round the corners, and avoid finger grooves that fit only one hand",
    ],
  ),
  next: {
    to: "/learn/lesson/button-feel",
    label: t("按键手感：力–行程曲线", "Button feel: the force–travel curve"),
    text: t("从握住一个东西，到按下一个按键。", "From holding something to pressing a button."),
  },
  // On a narrow screen the scale panel would cover the hand: the diameter and the wrap go into chips instead.
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex flex-wrap gap-2 max-lg:max-w-60">
        <SceneChip>{GRIP_NAME[s.grip]}</SceneChip>
        <SceneChip>{HAND_NAME[s.hand]}</SceneChip>
        {s.grip === "power" && <SceneChip>{SECTION_NAME[s.section]}</SceneChip>}
        <SceneChip className="lg:hidden">Ø{s.diameter} mm</SceneChip>
        {s.grip === "power" && <SceneChip className="lg:hidden">{overlapText(s)}</SceneChip>}
      </div>
      <div className="max-lg:hidden">
        <Panel s={s} />
      </div>
    </div>
  ),
}

export default lesson
