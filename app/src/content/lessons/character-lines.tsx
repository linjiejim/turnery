import { LocateFixed, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { FADE_TO, HIGH_LIGHT, LineScene, LOW_LIGHT, bothDark, fadeTooShort, offLine, type Kind, type LineState, type Where } from "./character-lines.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 6.1.3 「特征线与高光」: what a character line is → three kinds of crease → the range of light it
 * catches → crease angle and radius → fading → checking it from other views, played step by step
 * (docs/specs/2026-11-30-lesson-playback.md). Turned too far, the scene says so: the lamp or the view
 * outside the range the line catches, a crease too shallow for a high and a low lamp, a fade too short
 * to read as dying away.
 */
type Ctx = StepCtx<LineState, LineScene>

const KIND_LABEL: Record<Kind, string> = {
  hard: t("硬折 G0", "Hard G0"),
  soft: t("软折", "Soft"),
  fade: t("渐消", "Fading"),
}

const WHERE_LABEL: Record<Where, string> = {
  above: t("在上方的面上", "on the face above"),
  on: t("在线上", "on the line"),
  below: t("在下方的面上", "on the face below"),
  gap: t("线上没有高光：明暗交界", "none on the line: a light/shadow edge"),
}

function LightSlider({ s, c }: Ctx) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("灯管高度", "Lamp height")}
      unit="°"
      value={s.light}
      min={-15}
      max={75}
      onChange={(v) => c.setLight(v)}
      hint={t("也可以直接拖视图里的圆点。", "You can also drag the dot in the view.")}
    />
  )
}

function AngleSlider({ s, c, min }: Ctx & { min: number }) {
  return <ParamSlider className="mt-2 px-0" label={t("折角", "Crease angle")} unit="°" value={s.angle} min={min} max={30} step={0.5} onChange={(v) => c.setAngle(v)} />
}

function KindSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("折法", "Crease")}</span>
      <Segmented
        size="sm"
        aria-label={t("折法", "Crease")}
        value={s.kind}
        onValueChange={(k: Kind) => c.setKind(k)}
        options={(["hard", "soft", "fade"] as Kind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
      />
    </div>
  )
}

function WhereReadout({ s }: { s: LineState }) {
  return (
    <div className="mt-2">
      <Readout label={t("高光", "Highlight")} value={WHERE_LABEL[s.where]} tone={s.where === "on" ? "success" : undefined} />
    </div>
  )
}

const near = (s: LineState) => s.markerMoved && s.fadeEnd !== null && Math.abs(s.marker - s.fadeEnd) <= 15

const STEPS: StepDef<LineState, LineScene>[] = [
  {
    title: t("特征线：一道有意的折", "A character line: a deliberate crease"),
    label: t("特征线", "Character line"),
    say: t(
      "特征线，是在大面上有意折出的一道线，比如车门上的腰线。它几乎不占体积，作用是在灯下画出一条亮线。",
      "A character line is a deliberate crease in a large surface, like the waistline along a car door. It takes up almost no volume; its job is to draw a line of light.",
    ),
    // The crease forms as 「有意折出的一道线」 is said.
    show: ({ c, at }) => at(0.18, () => c.angleTo(16, 1600)),
    params: (ctx) => (
      <>
        <AngleSlider {...ctx} min={0} />
        <LightSlider {...ctx} />
        <WhereReadout s={ctx.s} />
        {ctx.s.angle === 0 && (
          <Hint>
            {t(
              "折角为 0，就没有线：高光是大面上一条宽宽的亮带，灯一动它就走。",
              "At 0° there's no line: the highlight is a broad band on the surface that travels as soon as the lamp moves.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>洗衣机前板上的一道折、车身的轮眉，也是特征线。这块板子刷的是深色漆，前面有一根和线平行的长灯管，所以它在面上的反光也是一条线。</p>
        <p>没有折的时候，大面的法向变化很慢，高光是一条宽宽的亮带；折出来以后，法向的变化挤在几毫米里，高光被收到线上。</p>
      </>,
      <>
        <p>The fold across a washing machine's front panel and the wheel-arch line on a car body are character lines too. This panel has a dark paint finish, with a long strip lamp in front of it parallel to the line, so its reflection on the surface is a line as well.</p>
        <p>Without a crease the normal changes slowly over the large surface, and the highlight is a broad band; with the crease, the change of normal is packed into a few millimetres, and the highlight gathers onto the line.</p>
      </>,
    ),
    task: { label: t("可以自己把灯管上下移动 25° 以上，看高光怎么走", "If you like, move the lamp up or down by 25° or more and watch the highlight travel"), done: (s) => s.lightSpan !== null && s.lightSpan[1] - s.lightSpan[0] >= 25 },
  },
  {
    title: t("三种折法", "Three kinds of crease"),
    label: t("折法", "Crease"),
    say: t(
      "折法有三种。硬折是两个面直接相交，线上没有高光，只有一边亮、一边暗。软折带一个小圆角，总有一点把灯反射到眼里，成了一条细亮线。渐消的折角沿线变小，最后消失在面里。",
      "There are three kinds of crease. A hard crease is two faces simply meeting: no highlight on the line, just bright on one side and dark on the other. A soft crease has a small round, so some point on it reflects the lamp into your eye: a thin line of light. On a fading crease the angle shrinks along the line until it disappears into the surface.",
    ),
    // Each kind as it is named.
    show: ({ c, at }) => {
      at(0.1, () => c.showKind("hard"))
      at(0.44, () => c.showKind("soft"))
      at(0.79, () => c.showKind("fade"))
    },
    params: (ctx) => (
      <>
        <KindSwitch {...ctx} />
        <LightSlider {...ctx} />
        <WhereReadout s={ctx.s} />
        {ctx.s.kind === "hard" && (
          <Hint>
            {t(
              "硬折没有过渡的法向，灯不会在线上反射：看到的是一道明暗交界，不是一条亮线。",
              "A hard crease has no normals in between, so the lamp can't reflect on the line: what you see is a light/shadow edge, not a line of light.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>硬折（G0）：法向在线上一下子转过整个折角，中间没有过渡的方向；两侧的面朝向不同，一亮一暗。</p>
        <p>软折：折处是一个小圆角（这里 R6），法向在几毫米里连续转过整个折角，所以总有一点的朝向正好把灯反射到眼里。</p>
        <p>渐消：线上的高光跟着折角变细，到某处离开线，滑到面上或者消失。第 5 步细看。</p>
      </>,
      <>
        <p>Hard (G0): the normal turns through the whole crease angle at once on the line, with no directions in between; the faces on either side point differently, one bright, one dark.</p>
        <p>Soft: the crease is a small round (R6 here), and the normal turns continuously through the whole angle within a few millimetres, so some point always faces just right to reflect the lamp into your eye.</p>
        <p>Fading: the highlight on the line thins with the crease angle, and at some point leaves the line, sliding onto the surface or vanishing. Step 5 looks at it closely.</p>
      </>,
    ),
    task: { label: t("可以自己把三种折法都切一遍，比较线上的高光", "If you like, switch through all three and compare the highlight on the line"), done: (s) => s.seenKinds === 7 },
  },
  {
    title: t("让线吃到光", "Make the line catch the light"),
    label: t("吃光范围", "Light range"),
    say: t(
      "灯从高处往下移，高光先在上面的面上，然后跳到线上。镜面会把角度加倍：法向转过 16°，反射就转过 32°。所以灯在约 32° 的范围里移动，高光都留在线上。",
      "Bring the lamp down from high up: the highlight starts on the face above, then jumps onto the line. A mirror doubles angles: when the normal turns 16°, the reflection turns 32°. So anywhere in a range of about 32°, the highlight stays on the line.",
    ),
    // The lamp comes down; the range is drawn at 「加倍」; then the lamp sweeps through it and the highlight stays.
    show: ({ c, at }) => {
      at(0.04, () => c.lightTo(26, 2600))
      at(0.4, () => c.revealRange())
      at(0.68, () => c.lightTo([2, 18], 2800))
    },
    params: (ctx) => (
      <>
        <LightSlider {...ctx} />
        <div className="mt-2 flex flex-wrap gap-y-1">
          <Readout label={t("高光", "Highlight")} value={WHERE_LABEL[ctx.s.where]} tone={ctx.s.where === "on" ? "success" : undefined} />
          {ctx.s.showRange && <Readout label={t("落在线上", "On the line")} value={`${ctx.s.range[0]}° – ${ctx.s.range[1]}°`} />}
        </div>
        {offLine(ctx.s) && (
          <Hint tone="warning">
            {t(
              "灯超出了线能吃到光的范围：高光落到旁边的面上，线就暗了。",
              "The lamp is outside the range the line catches: the highlight lands on the surface beside it, and the line goes dark.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>镜面反射时入射角等于反射角：法向转 1°，反射方向转 2°。折处的法向连续转过整个折角，所以能反射的灯光方向覆盖约两倍折角的范围，再加上灯管本身的宽度。</p>
        <p>大面上的法向变化很慢，高光对灯的位置很敏感：这块板子上，灯动 1°，大面上的高光要走约 3 mm，折上的高光几乎不动。</p>
      </>,
      <>
        <p>In a mirror the angle of incidence equals the angle of reflection: turn the normal 1° and the reflection turns 2°. The normal on the crease turns continuously through the whole angle, so the lamp directions it can reflect cover about twice the crease angle, plus the width of the lamp itself.</p>
        <p>On the large surfaces the normal changes slowly, so their highlight is sensitive to where the lamp is: on this panel, move the lamp 1° and the highlight on the surface travels about 3 mm, while the one on the crease hardly moves.</p>
      </>,
    ),
    task: {
      label: t("可以把灯拖到范围外，看高光从哪边离开线，再拖回来", "If you like, drag the lamp out of the range, see which way the highlight leaves the line, and bring it back"),
      done: (s) => s.triedOff && s.where === "on",
    },
    extra: ({ c }) => (
      <Predict
        question={t("折角 16°。灯管在多大的角度范围里，高光都会落在线上？", "The crease angle is 16°. Over what range of lamp angles does the highlight stay on the line?")}
        options={byLocale(["约 16°，和折角一样", "约 32°，是折角的两倍", "只有一个角度"], ["About 16°, the same as the crease", "About 32°, twice the crease", "Just one angle"])}
        answer={1}
        explain={t(
          "镜面反射把角度加倍：法向转过 16°，反射方向就转过 32°。所以折线能在很宽的灯光范围里一直亮着，比平缓的大面「稳」得多。",
          "A mirror doubles angles: when the normal turns 16°, the reflected direction turns 32°. So a crease stays lit over a wide range of lamp positions, far more steadily than a gentle surface.",
        )}
        onReveal={() => c.revealRange()}
      />
    ),
  },
  {
    title: t("折角和半径", "Crease angle and radius"),
    label: t("折角半径", "Angle, radius"),
    say: t(
      "现实里灯不止一盏：顶灯在高处，窗外和地面的反光在低处。折角越大，线能吃到的光越宽，高低两盏灯的高光都落到线上；代价是面折得更狠，造型更硬。圆角半径管亮线的宽窄。",
      "Real light is never one lamp: ceiling lights are high, windows and reflections off the floor are low. The bigger the crease angle, the wider the light the line catches, until both lamps' highlights land on it; the price is a harder break and a stiffer look. The radius sets how wide the line of light is.",
    ),
    // The crease opens up as 「折角越大」 is said; the radius grows at the last sentence.
    show: ({ c, at }) => {
      at(0.34, () => c.angleTo(22, 1500))
      at(0.86, () => c.radiusTo(10))
    },
    params: (ctx) => {
      const { s, c } = ctx
      const lit = (s.where === "on" ? 1 : 0) + (s.where2 === "on" ? 1 : 0)
      return (
        <>
          <AngleSlider {...ctx} min={4} />
          <ParamSlider className="px-0" label={t("折处半径", "Crease radius")} value={s.radius} min={1} max={12} step={0.5} onChange={(v) => c.setRadius(v)} />
          <div className="mt-2 flex flex-col gap-1">
            <Readout label={t(`高处的灯（${HIGH_LIGHT}°）`, `High lamp (${HIGH_LIGHT}°)`)} value={WHERE_LABEL[s.where]} tone={s.where === "on" ? "success" : undefined} />
            <Readout label={t(`低处的灯（${LOW_LIGHT}°）`, `Low lamp (${LOW_LIGHT}°)`)} value={WHERE_LABEL[s.where2]} tone={s.where2 === "on" ? "success" : undefined} />
            <Readout label={t("线能吃到光的范围", "The line catches lamps from")} value={`${s.range[0]}° – ${s.range[1]}°`} />
          </div>
          {bothDark(s) ? (
            <Hint tone="warning">
              {t(
                `失败：线能吃到光的范围约是折角的两倍，折角 ${s.angle}° 时，高处 ${HIGH_LIGHT}° 和低处 ${LOW_LIGHT}° 的灯都在范围外，在这两盏灯下，线都是暗的。把折角加大。`,
                `Failed: the line catches light over about twice its crease angle, and at ${s.angle}° both the high lamp at ${HIGH_LIGHT}° and the low one at ${LOW_LIGHT}° are outside it, so the line is dark under both. Make the crease angle bigger.`,
              )}
            </Hint>
          ) : lit === 1 ? (
            <Hint>{t("只有一盏灯落在线上：换到另一种灯光下，这条线是暗的。", "Only one lamp lands on the line: under the other light, the line is dark.")}</Hint>
          ) : s.angle >= 26 ? (
            <Hint>{t("两盏灯都亮了，可面也折得更狠，造型更硬。值不值得，看造型要什么。", "Both lamps light it, but the surface breaks harder and the look gets stiffer. Whether that's worth it depends on the design.")}</Hint>
          ) : null}
        </>
      )
    },
    body: byLocale(
      <>
        <p>折角是一个取舍：大了，线在更多灯光下都亮，面却折得更狠；小了，面更顺，线只在少数灯位下看得见。</p>
        <p>半径越大，亮线越宽越软；太小就接近硬折。冲压钣金的最小折弯半径受材料和模具限制，塑料件可以更锐，具体数值以材料和供应商为准。</p>
      </>,
      <>
        <p>The crease angle is a trade-off: bigger, and the line shows under more lighting but the surface breaks harder; smaller, and the surface is smoother but the line only shows under a few lamp positions.</p>
        <p>
          The bigger the radius, the wider and softer the line of light; too small, and it's close to a hard crease. In stamped sheet metal the smallest bend radius is limited by the material and the tooling, while plastic parts can be
          sharper. Take actual values from the material and the supplier.
        </p>
      </>,
    ),
    task: {
      label: t("可以找一找：两盏灯都落在线上，折角最小要多大", "If you like, find the smallest crease angle that puts both lamps on the line"),
      done: (s) => s.where === "on" && s.where2 === "on" && s.angle <= 20,
    },
  },
  {
    title: t("渐消：高光在哪里离开线", "Fading: where the highlight leaves the line"),
    label: t("渐消", "Fading"),
    say: t(
      "渐消线的折角沿线慢慢减到零，线收进面里。高光比几何先离开：折角小到一定程度，线上就没有一点能把灯反射到眼里。灯一动，离开的位置也跟着动。",
      "On a fading line the crease angle shrinks gradually to zero, and the line dies into the surface. The highlight goes first: once the angle is small enough, no point on the line can reflect the lamp into your eye. Move the lamp, and the point where it leaves moves too.",
    ),
    // The marker finds where the highlight leaves; at the last sentence the lamp moves and the point with it.
    show: ({ c, at }) => {
      at(0.3, () => c.markerToLeave())
      at(0.8, () => c.lightTo(5, 900))
      at(0.9, () => c.markerToLeave(800))
    },
    params: (ctx) => {
      const { s, c } = ctx
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("渐消长度", "Fade length")}
            value={s.fadeLen}
            min={20}
            max={240}
            step={10}
            onChange={(v) => c.setFadeLen(v)}
            hint={t(`线在 ${FADE_TO} mm 处完全消失，渐消从那里往回算。`, `The line is gone at ${FADE_TO} mm; the fade is counted back from there.`)}
          />
          <LightSlider {...ctx} />
          <div className="mt-2">
            <Readout label={t("高光离开线的位置", "Highlight leaves the line at")} value={s.fadeEnd === null ? "—" : `x = ${s.fadeEnd}`} unit={s.fadeEnd === null ? undefined : "mm"} />
          </div>
          {fadeTooShort(s) && (
            <Hint tone="warning">
              {t(
                `失败：折角在 ${s.fadeLen} mm 里就从满到零，线看起来像被截断，没有收进面里。把渐消拉长。`,
                `Failed: the crease goes from full to nothing within ${s.fadeLen} mm, so the line looks cut off instead of dying into the surface. Make the fade longer.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>高光离开的地方，几何上还剩好几度的折角。看渲染判断「线在哪里结束」，看到的是高光离开的点，不是几何的终点；这个点随灯和视角移动，检查渐消线要多换几个灯光位置。</p>
        <p>渐消段的长短也是设计：拉得长，线慢慢收进面里；太短，线像被一刀截断。</p>
      </>,
      <>
        <p>
          Where the highlight leaves, several degrees of crease are still there. Judge from a render where the line ends, and what you see is where the highlight leaves, not where the geometry ends; that point moves with the
          light and the view, so check a fading line under several lamp positions.
        </p>
        <p>How long the fade is, is a design choice too: long, and the line dies gradually into the surface; too short, and it looks cut off.</p>
      </>,
    ),
    task: { label: t("可以换个灯管高度，再把标记拖到高光离开线的地方", "If you like, move the lamp, then drag the marker to where the highlight now leaves the line"), done: near },
    extra: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("标记位置", "Marker position")} value={s.marker} min={-130} max={130} onChange={(v) => c.setMarker(v)} />
        <div className="mt-2">
          <Readout label={t("标记处折角", "Crease angle at the marker")} value={s.angleAtMarker.toFixed(1)} unit="°" />
        </div>
        {near(s) && (
          <Hint>
            {t(
              `高光在这里离开了线，几何上折角却还剩 ${s.angleAtMarker.toFixed(1)}°，线要到 ${FADE_TO} mm 处才完全消失。换一个灯光位置，这个点会跟着移动。`,
              `The highlight leaves the line here, yet ${s.angleAtMarker.toFixed(1)}° of crease is still left: the line only vanishes completely at ${FADE_TO} mm. Move the lamp and this point moves too.`,
            )}
          </Hint>
        )}
      </>
    ),
  },
  {
    title: t("汽车和家电：换着角度看", "Cars and appliances: look from other angles"),
    label: t("视角检查", "Views"),
    say: t(
      "看车的人会走动，视线忽高忽低，灯光也在变。特征线把法向的变化挤在几毫米里，换个角度，线上照样有高光；大面上的高光却跟着视角跑。检查特征线，要多换几个视角和灯光。",
      "People looking at a car move about, their eyes higher and lower, and the light changes. A character line packs the change of normal into a few millimetres, so from another angle it still has its highlight, while highlights on the big surfaces wander with the view. Check a character line from several views and lights.",
    ),
    // From higher, from lower, then back: the line keeps its light, the ceiling lamp's highlight on the face moves.
    show: ({ c, at }) => {
      at(0.3, () => c.eyeTo(24, 1400))
      at(0.56, () => c.eyeTo(2, 1600))
      at(0.86, () => c.resetView())
    },
    params: (ctx) => {
      const { s, c } = ctx
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("俯视角", "View angle")}
            unit="°"
            value={s.eye}
            min={-15}
            max={60}
            onChange={(v) => c.setEye(v)}
            hint={t("正数从上往下看，负数从下往上看。", "Positive looks down from above, negative looks up from below.")}
          />
          <KindSwitch {...ctx} />
          <WhereReadout s={s} />
          {offLine(s) && (
            <Hint tone="warning">
              {t(
                "从这个角度看，线是暗的：一张截图里亮，不代表别的角度也亮。折角越大，看得见亮线的角度范围越宽。",
                "From this angle the line is dark: lit in one screenshot doesn't mean lit from other angles. The bigger the crease angle, the wider the range of views that see the line of light.",
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>能看见线上高光的视角范围，也约是折角的两倍，再加上灯管的宽度：和灯动时是同一个道理。</p>
        <p>车身的腰线、轮眉，家电前板的折边，都是这样用的；渐消让线有起有落，收进面里。</p>
      </>,
      <>
        <p>The range of views that see the highlight on the line is also about twice the crease angle, plus the width of the lamp: the same reason as when the lamp moves.</p>
        <p>That's how waistlines and wheel-arch lines on car bodies, and the folded edges of appliance front panels, are used; fading lets a line begin and end, melting into the surface.</p>
      </>,
    ),
    task: { label: t("可以自己转动视图，看高光是不是还在线上", "If you like, orbit the view and see whether the highlight stays on the line"), done: (s) => s.orbited },
    extra: ({ c }) => (
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => c.resetView()}>
        <LocateFixed />
        {t("回到原视角", "Back to the original view")}
      </Button>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this panel, what to check in what comes back (rewritten from the old quiz). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定线的作用：在哪个面上、要多显眼、人在什么灯光和视角下看它",
      "在右视基准面 YZ 上画截面：上下两段外凸的大弧，在线的位置折出折角（这里 16°）",
      "折处倒小圆角（这里 R6），线上才有一条亮线；尖折只有明暗交界",
      "沿线的方向拉伸成板；要线收进面里，就让折角沿线平滑地减到 0（渐消）",
      "用深色漆和平行的灯管检查：换高、低灯位和几个视角，看高光留不留在线上",
    ],
    prompt:
      "建一块带特征线的试样板，Z 朝上，前面朝 -Y。在右视基准面（YZ）上画截面：上下两段都是半径 350 的外凸圆弧，各长 70，在 z = 90 处相接成一道向外凸的折，接点两侧的法向相差 16°（折角 16°）；截面在接点处比竖直往后仰 15°（上端倒向 +Y）。折处倒 R6 圆角。沿 X 拉伸 260（从 -130 到 130），特征线沿 X 水平。再做渐消：从 x = -30 到 x = 120，折角平滑地减到 0，让线收进面里（用放样或可变截面，不要直接切断）。把折角、圆角半径、渐消起止位置做成参数。建完量出折处的圆角半径，并从高、低两三个视角截图给我（打开斑马纹，或用一根和线平行的灯管照着）。",
    check: [
      "线上有没有一条细亮线：尖折（G0）只给一边亮一边暗的明暗交界；要亮线，折处得有圆角，量一下半径",
      "高、低两个灯位下线是不是都亮：不亮先看折角，线能吃到光的范围约是折角的两倍；把两边的面做平、把线拉长都不管用",
      "渐消线的高光在哪里离开线：离开点比几何终点早，还会跟着灯和视角移动，这不是建模出错",
      "渐消段够不够长：太短，线像被一刀截断，没有收进面里",
      "别凭一张截图下结论：换两三个视角，看高光是不是一直留在线上",
      "折角、半径、渐消起止是不是参数：改一个数，模型能不能重建",
    ],
  },
  {
    order: [
      "First decide what the line is for: which surface it's on, how strong it should be, and under what light and from what views people see it",
      "Sketch the section on the Right plane YZ: two large convex arcs, above and below, meeting at the line with a crease angle (16° here)",
      "Round the crease with a small radius (R6 here) so the line gets a line of light; a sharp crease only gives a light/shadow edge",
      "Extrude it along the line into a panel; for a line that dies into the surface, let the crease angle shrink smoothly to 0 along it (a fade)",
      "Check it with a dark finish and a parallel strip lamp: try high and low lamp positions and several views, and see whether the highlight stays on the line",
    ],
    prompt:
      "Build a test panel with a character line, Z up, front facing -Y. On the Right plane (YZ), sketch the section: two convex arcs of radius 350, each 70 long, one above and one below, meeting at z = 90 in an outward crease whose normals differ by 16° on either side (a 16° crease angle); at the crease the section leans back 15° from vertical (its top toward +Y). Round the crease with R6. Extrude it 260 along X (from -130 to 130), so the line runs level along X. Then fade it: from x = -30 to x = 120, let the crease angle shrink smoothly to 0 so the line dies into the surface (use a loft or a variable section, don't just cut it off). Make the crease angle, the radius and where the fade starts and ends parameters. When you're done, measure the radius at the crease and send me screenshots from two or three views, high and low (with zebra stripes on, or lit by a strip lamp parallel to the line).",
    check: [
      "Is there a thin line of light on the line? A sharp (G0) crease only gives a light/shadow edge; a line of light needs a round at the crease, so measure its radius",
      "Is the line lit under both a high and a low lamp? If not, look at the crease angle first: the line catches light over about twice that angle; flatter surfaces or a longer line won't help",
      "Where does the highlight leave a fading line? Earlier than the geometry ends, and it moves with the light and the view; that's not a modeling error",
      "Is the fade long enough? Too short, and the line looks cut off instead of dying into the surface",
      "Don't decide from one screenshot: look from two or three views and see whether the highlight stays on the line",
      "Are the crease angle, the radius and the fade's ends parameters? Change one: does the model rebuild?",
    ],
  },
)

const lesson: LessonDef<LineState, LineScene> = {
  id: "character-lines",
  codes: ["6.1.3"],
  title: t("特征线与高光", "Character lines and highlights"),
  create: (v, emit) => new LineScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "硬折给明暗交界，小半径的软折给一条细高光线，渐消让线上的高光变细，再离开线",
      "折角决定线能吃到光的范围（约两倍折角），半径决定高光线的宽窄",
      "特征线要在用户真实的视角和灯光下检查：转动灯光和视角，看高光是否留在线上、在哪里离开",
    ],
    [
      "A hard crease gives a light/shadow edge, a soft crease with a small radius a thin line of light, and a fading crease a highlight that thins and then leaves the line",
      "The crease angle sets the range of light the line catches (about twice the angle); the radius sets how wide the line of light is",
      "Check character lines from the user's real viewpoints and lighting: move the light and the view, and see whether the highlight stays on the line and where it leaves",
    ],
  ),
  next: {
    to: "/learn/lesson/proportion-scale",
    label: t("比例、体块与尺度", "Proportion, massing and scale"),
    text: t("从线回到整体：主次体块、视觉重心，以及放到真实尺寸下看。", "From lines back to the whole: primary and secondary masses, the visual centre of mass, and judging at real size."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        {KIND_LABEL[s.kind]}
        {s.kind !== "hard" && ` · R${s.radius}`} · {t(`折角 ${s.angle}°`, `crease ${s.angle}°`)}
      </SceneChip>
      <SceneChip tone="primary">
        <Sun />
        {t("高光", "Highlight")} {WHERE_LABEL[s.where]}
      </SceneChip>
    </div>
  ),
}

export default lesson
