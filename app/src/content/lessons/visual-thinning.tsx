import { Eye, ScanLine } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { BODY, ROOM_MIN, ThinScene, barelyThinner, darkBand, eyeLevel, lowRoom, seamOff, type PresetId, type ThinState, type TopKind, type ViewId } from "./visual-thinning.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.1.1 「视觉减薄」: the eye point → what changes the outline → a tucked lower shell → the top edge →
 * a dark lower shell → the parting line → the trade-off with the room inside.
 *
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step puts its change on the
 * router and the eye-point reading follows. What goes wrong is drawn over the scene: judging from eye
 * level, a change that leaves the outline as it was, a dark base on a light desk, a parting line off
 * the crease, and a shape that keeps under 90% of the room.
 */

const VIEW_LABEL: Record<ViewId, string> = {
  desk: t("坐在桌前", "Seated at a desk"),
  counter: t("站在台面前", "Standing at a counter"),
  level: t("平视", "Eye level"),
}

/** The eye-point switch's options: shorter in English, where three long ones don't fit the panel. */
const VIEW_OPTION: Record<ViewId, string> = {
  desk: t("坐在桌前", "Seated"),
  counter: t("站在台面前", "Standing"),
  level: t("平视", "Eye level"),
}

const PRESET_LABEL: Record<PresetId, string> = {
  plain: t("原样", "As is"),
  tuck: t("下壳内收", "Tuck the base"),
  curve: t("下壳弧形", "Curve the base under"),
  chamfer: t("下边倒角", "Chamfer the bottom"),
  dark: t("下壳深色", "Darker base"),
  split: t("分型线下移", "Lower parting line"),
  round: t("顶边大圆角", "Large top round"),
}

const mm = (v: number) => v.toFixed(1)
const thinner = (s: ThinState) => Math.round((1 - s.sil / s.base) * 100)

function Measures({ s, lit, volume }: { s: ThinState; lit?: boolean; volume?: boolean }) {
  const pct = thinner(s)
  return (
    <div className="mt-3 flex flex-wrap gap-y-1">
      <Readout label={t("看起来", "Looks")} value={mm(s.sil)} unit="mm" tone="primary" />
      <Readout label={t("比原样", "vs as is")} value={pct > 0 ? `−${pct}%` : pct < 0 ? `+${-pct}%` : "0%"} tone={pct >= 25 ? "success" : undefined} />
      {lit && <Readout label={t("亮面", "Bright band")} value={mm(s.lit)} unit="mm" />}
      {volume && <Readout label={t("内部空间", "Inside volume")} value={Math.round(s.volume)} unit="%" tone={lowRoom(s) ? "warning" : "success"} />}
    </div>
  )
}

function ViewSwitch({ s, c }: { s: ThinState; c: ThinScene }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("视点", "Eye point")}</span>
      <Segmented
        size="sm"
        aria-label={t("视点", "Eye point")}
        value={s.view}
        onValueChange={(v: ViewId) => c.setView(v)}
        options={(["desk", "counter", "level"] as ViewId[]).map((v) => ({ value: v, label: VIEW_OPTION[v] }))}
      />
    </div>
  )
}

function PresetGrid({ s, c }: { s: ThinState; c: ThinScene }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-1.5">
      {(Object.keys(PRESET_LABEL) as PresetId[]).map((p) => (
        <Button key={p} size="sm" variant={s.preset === p ? "primary" : "secondary"} className={cn("justify-start", p === "plain" && "col-span-2")} onClick={() => c.setPreset(p)}>
          {PRESET_LABEL[p]}
        </Button>
      ))}
    </div>
  )
}

function TopSwitch({ s, c, className = "mt-2" }: { s: ThinState; c: ThinScene; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="text-small font-medium">{t("顶边", "Top edge")}</span>
      <Segmented
        size="sm"
        aria-label={t("顶边", "Top edge")}
        value={s.topKind}
        onValueChange={(k: TopKind) => c.setShape({ topKind: k })}
        options={[
          { value: "round", label: t("圆角", "Round") },
          { value: "chamfer", label: t("45° 倒角", "45° chamfer") },
        ]}
      />
    </div>
  )
}

function TopSlider({ s, c }: { s: ThinState; c: ThinScene }) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={s.topKind === "round" ? t("顶边圆角半径", "Top round radius") : t("顶边倒角距离", "Top chamfer size")}
      value={Math.round(s.top)}
      min={1}
      max={12}
      onChange={(v) => c.setShape({ top: v })}
    />
  )
}

function ShellColour({ s, c }: { s: ThinState; c: ThinScene }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("下壳", "Lower shell")}</span>
      <Segmented
        size="sm"
        aria-label={t("下壳颜色", "Lower shell colour")}
        value={s.dark ? "dark" : "light"}
        onValueChange={(v) => c.setShape({ dark: v === "dark" })}
        options={[
          { value: "light", label: t("同色", "Same colour") },
          { value: "dark", label: t("深色", "Dark") },
        ]}
      />
    </div>
  )
}

/** The tuck and where it starts: steps 3 and 7. */
function TuckSliders({ s, c }: { s: ThinState; c: ThinScene }) {
  return (
    <>
      <ParamSlider className="mt-2 px-0" label={t("下壳内收", "Lower shell tuck")} value={Math.round(s.tuck)} min={0} max={20} onChange={(v) => c.setShape({ tuck: v })} />
      <ParamSlider
        className="px-0"
        label={t("转折高度", "Crease height")}
        value={Math.round(s.split)}
        min={4}
        max={24}
        onChange={(v) => c.setShape({ split: v })}
        hint={t("下壳从这里开始往里收，分型线也在这里。", "The lower shell tucks in from here down; the parting line is here too.")}
      />
    </>
  )
}

function RoomWarning({ s }: { s: ThinState }) {
  return lowRoom(s) ? (
    <Hint tone="warning">
      {t(
        `内部空间只剩 ${Math.round(s.volume)}%。收得多、转折又高，削掉的是下壳里的一整圈。要藏住靠的是陡，不是收得多：转折放到 9 mm，收 14 mm 就够陡了。`,
        `Only ${Math.round(s.volume)}% of the room is left. A big tuck that starts high shaves a whole ring off the lower shell. Hiding it takes steepness, not size: with the crease at 9 mm, a 14 mm tuck is steep enough.`,
      )}
    </Hint>
  ) : null
}

const STEPS: StepDef<ThinState, ThinScene>[] = [
  {
    title: t("从用户的眼睛看", "From the user's eye"),
    label: t("视点", "Eye point"),
    say: t(
      "这台路由器实际高 36 mm。渲染图常用平视，正好把侧面放到最大。用户坐在桌前往下看，侧面被压扁，看起来只有约 29 mm。判断厚薄，要从用户的眼睛看。",
      "This router is really 36 mm tall. Renders are often shot at eye level, which shows the side at its largest. Seated at a desk, the user looks down on it: the side is squashed and looks only about 29 mm. Judge thickness from the user's eye.",
    ),
    // 「渲染图常用平视」 at about 18%: eye level; 「用户坐在桌前」 at about 42%: back to the seated eye.
    show: ({ c, at }) => {
      at(0.18, () => c.demoView("level"))
      at(0.42, () => c.demoView("desk"))
    },
    params: ({ s, c }) => {
      const level = eyeLevel(s)
      return (
        <>
          <ViewSwitch s={s} c={c} />
          <div className="mt-3 flex flex-wrap gap-y-1">
            <Readout label={t("侧面看起来", "Side looks")} value={mm(s.sil)} unit="mm" tone="primary" />
            <Readout label={t("顶面看起来", "Top looks")} value={mm(s.topSeen)} unit="mm" />
            <Readout label={t("俯角", "Looking down")} value={Math.round(s.look)} unit="°" />
          </div>
          {level !== null && (
            <Hint tone="warning">
              {t(
                `平视时侧面最大，比坐着看厚 ${mm(level)} mm，顶面几乎看不见。用这样的渲染图判断厚薄，会觉得它比用户眼里厚。`,
                `At eye level the side is at its largest, ${mm(level)} mm thicker than seated, and the top all but disappears. Judge thickness from a render like this, and it looks thicker than the user will ever see it.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>人坐在桌前，眼睛比桌面高约 450 mm，离产品前缘约 600 mm（按常见的坐高和桌高估算），往下看约 36°。站在台面前，眼睛更高，俯角约 52°，侧面看起来只剩约 22 mm。</p>
        <p>「看起来的厚度」量的是这一段：从顶面的边，到轮廓的最下沿，在画面里有多高，换算成产品前缘那个距离上的毫米数。</p>
      </>,
      <>
        <p>
          Someone seated at the desk has their eyes about 450 mm above the desktop and about 600 mm in front of the product's front edge (estimated from typical seated eye heights and desk heights), looking down at
          about 36°. Standing at a counter, the eyes are higher, looking down at about 52°, and the side looks only about 22 mm.
        </p>
        <p>“How thick it looks” measures this: from the edge of the top down to the lowest point of the outline, as a height in the picture, converted to millimetres at the distance of the front edge.</p>
      </>,
    ),
    task: { label: t("想自己试：三个视点都看一遍", "If you like: look from all three eye points"), done: (s) => s.seenViews.length >= 3 },
  },
  {
    title: t("哪种改法改了轮廓", "Which changes move the outline"),
    label: t("轮廓", "Outline"),
    say: t(
      "实际高度不变，只改侧面的样子。下壳改深色、分型线下移，轮廓一点没变。下壳向里收 12 mm，轮廓薄了约 7 mm。",
      "The real height stays the same; only the side changes. A dark lower shell or a lower parting line doesn't move the outline at all. Tuck the lower shell in by 12 mm, and the outline loses about 7 mm.",
    ),
    // 「下壳改深色」 at about 26%, 「分型线下移」 at about 40%, 「下壳向里收」 at about 62%.
    show: ({ c, at }) => {
      at(0.26, () => c.demoPreset("dark"))
      at(0.4, () => c.demoPreset("split"))
      at(0.62, () => c.demoPreset("tuck"))
    },
    params: ({ s, c }) => {
      const barely = barelyThinner(s)
      return (
        <>
          <PresetGrid s={s} c={c} />
          <Measures s={s} lit />
          {barely !== null && (
            <Hint tone="warning">
              {s.preset === "round"
                ? t(
                    "大圆角只有上半段读作顶面，下半段还是侧面：轮廓只薄了不到 1 mm。",
                    "On a large round only the upper half reads as top, and the lower half is still side: the outline gets less than 1 mm thinner.",
                  )
                : t(
                    "颜色和分型线不改形状，轮廓的读数就不动，变的只是亮面有多高。",
                    "Colour and the parting line don't change the shape, so the outline reading doesn't move; only the height of the bright band changes.",
                  )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>轮廓由形状决定。颜色和分型线不改形状，只改侧面上哪一段亮。读数里的「亮面」，是侧面上朝着你、又被顶光照到的浅色部分。</p>
        <p>顶边做 R12 大圆角，轮廓也只薄了不到 1 mm，原因在第 4 步。</p>
      </>,
      <>
        <p>The outline is set by the shape. Colour and the parting line don't change the shape; they only change which part of the side is bright. The “bright band” is the part of the side that faces you, catches the overhead light and is in the light colour.</p>
        <p>A large R12 round on the top edge also takes less than 1 mm off the outline; step 4 shows why.</p>
      </>,
    ),
    task: { label: t("想自己试：先猜，再把每种改法都换上去比一比", "If you like: guess first, then put each change on and compare"), done: (s) => s.seenPresets.length >= 4 },
    extra: ({ c }) => (
      <Predict
        question={t("从坐姿视点看，哪一种让轮廓最薄？", "From the seated eye point, which makes the outline thinnest?")}
        options={byLocale(
          ["下壳向里收 12 mm", "下壳改成深色", "分型线降到离桌面 6 mm", "顶边改成 R12 大圆角"],
          ["Tuck the lower shell in by 12 mm", "Make the lower shell dark", "Lower the parting line to 6 mm above the table", "Give the top edge a large R12 round"],
        )}
        answer={0}
        explain={t(
          "收进去的下壳朝下、背着光，从上往下看又被压扁，轮廓少了约 7 mm。深色和分型线根本不改轮廓；R12 圆角只有上半段读作顶面，轮廓只薄了不到 1 mm。",
          "The tucked lower shell faces down, away from the light, and is squashed when seen from above: the outline loses about 7 mm. Colour and the parting line don't change the outline at all; on an R12 round only the upper half reads as top, so the outline gets less than 1 mm thinner.",
        )}
        onReveal={() => c.setPreset("tuck")}
      />
    ),
  },
  {
    title: t("下壳为什么藏进阴影", "Why the lower shell disappears"),
    label: t("下壳内收", "Tuck"),
    say: t(
      "从侧面看视线。下壳向里收，就朝下、背光，又和视线接近平行，被压得很扁。收得比视线还陡，它就整个躲到上壳后面，桌上只剩一道阴影。",
      "Look at the sight lines from the side. Tucked in, the lower shell faces down, away from the light, and runs nearly along the line of sight, so it's squashed flat. Tuck it in more steeply than the sight line, and it hides entirely behind the upper shell, leaving only a strip of shadow on the desk.",
    ),
    // 「下壳向里收」 at about 12%: the tuck grows; 「收得比视线还陡」 at about 56%: the crease comes down until it hides.
    show: ({ c, at }) => {
      at(0.12, () => c.shapeTo({ tuck: 14 }, 1100))
      at(0.56, () => c.shapeTo({ split: 9 }, 1100))
    },
    params: ({ s, c }) => (
      <>
        <TuckSliders s={s} c={c} />
        <div className="mt-2 flex flex-wrap gap-y-1">
          <Readout label={t("下壳倾角", "Lower shell lean")} value={Math.round(s.tuckAngle)} unit="°" tone={s.hidden ? "success" : undefined} />
          <Readout label={t("看不见的门槛", "Hidden beyond")} value={Math.round(90 - s.look)} unit="°" />
        </div>
        <Measures s={s} volume />
        <RoomWarning s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>坐姿视点的俯角约 36°。下壳和竖直方向的夹角超过 90° − 36° = 54°，就完全看不见了：轮廓的下沿变成转折处，产品像是浮在桌上。</p>
        <p>夹角只看内收和转折高度的比。转折放低，收得不多也够陡，空间几乎不少；转折放高，要收很多才藏得住，空间掉得快。</p>
        <p>收底让底面变小，并不会更稳；它的作用是视觉上的。</p>
      </>,
      <>
        <p>
          From the seated eye point you look down at about 36°. Once the lower shell leans more than 90° − 36° = 54° from vertical, it can't be seen at all: the bottom of the outline becomes the crease, and the
          product seems to float above the desk.
        </p>
        <p>The lean depends only on the ratio of the tuck to the crease height. Start the tuck low, and a small tuck is already steep enough, at almost no cost in room; start it high, and it takes a big tuck to hide, and the room drops fast.</p>
        <p>A tucked base makes the footprint smaller, which doesn't make it any steadier; its job is visual.</p>
      </>,
    ),
    task: {
      label: t("想自己试：转折高度调到 14 mm，下壳要收多少才藏得住？", "If you like: set the crease to 14 mm. How far must the lower shell tuck in to hide?"),
      done: (s) => s.hidden && Math.round(s.split) >= 14,
    },
    extra: ({ s, c }) => (
      <Button size="sm" variant="secondary" className="mt-3" onClick={() => c.setSide(!s.side)}>
        {s.side ? <Eye /> : <ScanLine />}
        {s.side ? t("回到用户视角", "Back to the user's eye") : t("看侧面", "View from the side")}
      </Button>
    ),
  },
  {
    title: t("顶边：圆角还是倒角", "The top edge: round or chamfer"),
    label: t("顶边倒角", "Top edge"),
    say: t(
      "顶边做圆角，只有上半段像顶面。做到 10 mm，轮廓也只薄了不到 1 mm。换成 45° 倒角，整条朝上迎着灯，算作顶面，轮廓一下薄了 8 mm。",
      "On a rounded top edge, only the upper half looks like top. Even at 10 mm, the outline gets less than 1 mm thinner. A 45° chamfer faces up into the light along its whole width, reads as top, and takes 8 mm off the outline.",
    ),
    // 「顶边做圆角」 right away: the round grows; 「换成 45° 倒角」 at about 48%.
    show: ({ c, at }) => {
      at(0.06, () => c.shapeTo({ top: 10 }, 1200))
      at(0.48, () => c.demo({ topKind: "chamfer" }))
    },
    params: ({ s, c }) => {
      const barely = barelyThinner(s)
      return (
        <>
          <TopSwitch s={s} c={c} />
          <TopSlider s={s} c={c} />
          <Measures s={s} volume />
          {barely !== null && (
            <Hint tone="warning">
              {t(
                `圆角做到 ${Math.round(s.top)} mm，轮廓只薄了 ${mm(barely)} mm：比 45° 陡的下半段还是侧面。顶面和内部空间却都少了一圈。`,
                `A ${Math.round(s.top)} mm round takes only ${mm(barely)} mm off the outline: its lower half, steeper than 45°, is still side. Yet the top and the room inside both lose a ring.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>这里把比 45° 平的面算作顶面：它们朝上、迎着灯，比侧面亮得多。45° 倒角整条都算顶面，侧面直接从倒角下沿开始。圆角从竖直慢慢转到水平，下半段还是侧面；它的作用更多是把顶光反射成一条柔和的亮边。</p>
        <p>代价也量得出来：顶边越大，顶面能用的平面和内部空间越少。</p>
      </>,
      <>
        <p>
          Here, faces flatter than 45° count as top: they face up into the light and are much brighter than the side. A 45° chamfer counts as top along its whole width, so the side starts right at its lower edge. A
          round turns gradually from vertical to horizontal, and its lower half is still side; what it mostly does is reflect the overhead light as a soft bright edge.
        </p>
        <p>The cost is measurable too: the bigger the top edge, the less flat top you can use and the less room inside.</p>
      </>,
    ),
    task: { label: t("想自己试：圆角和倒角都试到 8 mm 以上", "If you like: try both a round and a chamfer of 8 mm or more"), done: (s) => s.tops === 3 },
    terms: ["fillet", "chamfer"],
  },
  {
    title: t("深色下壳：看桌面", "A dark lower shell: it depends on the desk"),
    label: t("深色下壳", "Dark base"),
    say: t(
      "下壳改成深色，轮廓一点没变，变的只是亮面。放在浅色桌上，它是一条看得见的深色带；放在深色桌上，才和阴影连成一片。",
      "Make the lower shell dark, and the outline doesn't move at all; only the bright band changes. On a light desk it's a dark stripe you can see; only on a dark desk does it merge with the shadow.",
    ),
    // 「下壳改成深色」 right away; 「放在深色桌上」 at about 66%.
    show: ({ c, at }) => {
      at(0.06, () => c.demo({ dark: true }))
      at(0.66, () => c.demo({ darkTable: true }))
    },
    params: ({ s, c }) => (
      <>
        <ShellColour s={s} c={c} />
        <div className="mt-3 flex items-center gap-3">
          <span className="text-small font-medium">{t("桌面", "Desk")}</span>
          <Segmented
            size="sm"
            aria-label={t("桌面颜色", "Desk colour")}
            value={s.darkTable ? "dark" : "light"}
            onValueChange={(v) => c.setDarkTable(v === "dark")}
            options={[
              { value: "light", label: t("浅色", "Light") },
              { value: "dark", label: t("深色", "Dark") },
            ]}
          />
        </div>
        <Measures s={s} lit />
        {darkBand(s) && (
          <Hint tone="warning">
            {t(
              "浅色桌上，深色下壳是一条看得见的深色带，并没有藏起来。这招灵不灵，取决于桌面和灯光。",
              "On a light desk the dark lower shell is a dark stripe you can plainly see; it hasn't hidden at all. Whether the trick works depends on the desk and the light.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <p>轮廓只有改形状才会变。深色下壳是在形状之外，再减掉一段亮面；它要和背景、阴影连成一片才「消失」，而桌面是什么颜色，由用户决定。</p>,
      <p>Only a change of shape moves the outline. A dark lower shell takes some bright band off on top of that; it only “disappears” when it merges with the background and the shadow, and the colour of the desk is the user's choice.</p>,
    ),
    task: {
      label: t("想自己试：下壳改深色，浅色和深色桌面都换一下", "If you like: make the lower shell dark, and switch between a light and a dark desk"),
      done: (s) => s.dark && s.tables === 3,
    },
  },
  {
    title: t("分型线放在转折处", "The parting line goes on the crease"),
    label: t("分型线", "Parting line"),
    say: t(
      "分型线是一条细缝，眼睛会把它当成边。挪到侧面中间，侧面就被切成两条。放在下壳内收的转折处，它和明暗交界合成一条线。",
      "The parting line is a thin gap, and the eye takes it for an edge. Move it to the middle of the side, and the side is cut into two bands. Put it on the crease where the lower shell tucks in, and it merges with the light/shadow boundary into one line.",
    ),
    // 「挪到侧面中间」 at about 30%: up the side; 「放在下壳内收的转折处」 at about 57%: back down.
    show: ({ c, at }) => {
      at(0.3, () => c.shapeTo({ seam: 10 }, 900))
      at(0.57, () => c.shapeTo({ seam: 0 }, 900))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("分型线高出转折处", "Parting line above the crease")} value={Math.round(s.seam)} min={0} max={18} onChange={(v) => c.setShape({ seam: v })} />
        {seamOff(s) && (
          <Hint tone="warning">
            {t(
              "分型线离开了转折处：侧面多了一条边，被切成上下两条；转折处的明暗交界，又是另一条线。挪回转折处，两条合成一条。",
              "The parting line has left the crease: the side gains an edge and is cut into two bands, and the light/shadow boundary at the crease is another line. Move it back onto the crease, and the two become one.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>放在转折处，三样东西合成一条线：上下壳的缝、明暗交界、颜色分界（上下壳不同色时）。</p>
        <p>上下壳不同色时，颜色的分界就在分型线上：分型线离开转折处，侧面就是一深一浅两条带。</p>
      </>,
      <>
        <p>On the crease, three things become one line: the gap between the shells, the light/shadow boundary, and the colour boundary (when the shells differ in colour).</p>
        <p>When the shells differ in colour, the colour changes at the parting line: lift it off the crease, and the side becomes a dark band and a light one.</p>
      </>,
    ),
    extra: ({ s, c }) => (
      <>
        <ShellColour s={s} c={c} />
        <Hint>{t("下壳改深色，再把分型线挪开转折处，看看侧面变成几条。", "Make the lower shell dark, then lift the parting line off the crease: count the bands on the side.")}</Hint>
      </>
    ),
  },
  {
    title: t("组合：看着薄，空间不少", "Combine: looks thin, keeps the room"),
    label: t("取舍", "Trade-off"),
    say: t(
      "真把产品做薄，内部空间按比例减少。下壳收得够陡，顶边再做倒角，看起来薄了四成，空间还留九成六。收得太多、转折放得太高，空间就掉到九成以下。",
      "Actually making the product thinner costs room in proportion. Tuck the lower shell in steeply and chamfer the top edge: it looks 40% thinner and keeps 96% of the room. Tuck too much, or start the tuck too high, and the room drops under 90%.",
    ),
    // 「下壳收得够陡」 at about 22%: the tuck; 「顶边再做倒角」 at about 36%: the top chamfer.
    show: ({ c, at }) => {
      at(0.22, () => c.shapeTo({ tuck: 14, split: 9 }, 1100))
      at(0.36, () => {
        c.demo({ topKind: "chamfer" })
        c.shapeTo({ top: 6 }, 900)
      })
    },
    params: ({ s, c }) => (
      <>
        <TuckSliders s={s} c={c} />
        <Measures s={s} volume />
        <p className="mt-1 text-small text-muted-foreground">
          {byLocale(
            <>
              直接把高度做到看起来一样薄（{mm((BODY.h * s.sil) / s.base)} mm 高），空间只剩 <span className="font-medium tabular text-foreground">{Math.round((s.sil / s.base) * 100)}%</span>。
            </>,
            <>
              Making it actually that thin ({mm((BODY.h * s.sil) / s.base)} mm tall) would leave only <span className="font-medium tabular text-foreground">{Math.round((s.sil / s.base) * 100)}%</span> of the room.
            </>,
          )}
        </p>
        <RoomWarning s={s} />
      </>
    ),
    body: byLocale(
      <p>收边和倒角只削掉边角上的一点体积，却能把轮廓减下来。这一步的目标：看起来比原样薄 25% 以上，内部空间留 {ROOM_MIN}% 以上。</p>,
      <p>Tucks and chamfers only shave a little volume off the edges, yet they take a lot off the outline. The target here: looks at least 25% thinner than as is, while keeping at least {ROOM_MIN}% of the inside volume.</p>,
    ),
    task: {
      label: t("想自己试：顶边改回圆角，只靠下壳做到薄 25%、空间留 90%", "If you like: put the round back on the top edge and reach 25% thinner with 90% of the room from the lower shell alone"),
      done: (s) => s.topKind === "round" && s.sil <= s.base * 0.75 && !lowRoom(s),
    },
    extra: ({ s, c }) => (
      <>
        <TopSwitch s={s} c={c} className="mt-3" />
        <TopSlider s={s} c={c} />
        <ParamSlider className="px-0" label={t("下壳弧形", "Curve the lower shell under")} value={Math.round(s.curve)} min={0} max={12} onChange={(v) => c.setShape({ curve: v })} />
        <ParamSlider className="px-0" label={t("下边倒角", "Bottom chamfer")} value={Math.round(s.chamfer)} min={0} max={8} onChange={(v) => c.setShape({ chamfer: v })} />
      </>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this enclosure, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "外形：上视基准面 XY 上画 240×160、四角 R36 的矩形，关于原点对称，拉伸 36",
      "下壳内收：底边一圈不等距倒角，底面上 14、侧面上 9",
      "顶边：一圈 45° 倒角 6，不用圆角",
      "分型线：在 Z = 9 分成上下壳，正好落在内收的转折处",
      "从用户的视点看：坐着往下约 36°，量看起来多厚、空间留多少",
    ],
    prompt:
      "建一个桌面路由器外壳的外形，先做实心体：在上视基准面（XY，Z 朝上）上画 240×160 的矩形，关于原点对称，四个角倒 R36，向 +Z 拉伸 36。底边一圈做不等距倒角：底面上 14、侧面上 9，让下壳从离桌面 9 的转折处往里收。顶边一圈做 45° 倒角 6。在 Z=9 处把实体分成上下两个壳，分型线正好落在转折处。把长、宽、高、内收、转折高度、顶边倒角做成参数 L、W、H、T、S、C。建完量外形尺寸，再算体积，和不做内收和倒角的同样大小的盒子比一比。",
    check: [
      "看厚薄要从用户的视点：坐在桌前，眼睛约高出桌面 450、离前缘 600，往下约 36°；平视的渲染图会把侧面放到最大",
      "下壳够不够陡：内收 14、转折高 9，和竖直方向约 57°，超过 90° − 36° = 54°，坐着看整个藏住；转折放高了，要收得更多才藏得住",
      "分型线是不是正好在转折处：挪到侧面中间，侧面会被切成两条",
      "体积要算出来和原样比：这一版约 96%；收得太多、转折太高，会掉到 90% 以下",
      "顶边是倒角还是圆角：圆角只有上半段像顶面，显薄的效果小得多",
      "深色下壳和分型线不改轮廓，只改亮面，灵不灵看桌面和灯光；收底是为了显薄，底面变小，放得并不更稳",
    ],
  },
  {
    order: [
      "The form: on the Top plane, XY, a 240×160 rectangle with R36 corners, symmetric about the origin, extruded 36",
      "Tuck the lower shell: an unequal chamfer all round the bottom edge, 14 on the bottom face and 9 up the side",
      "The top edge: a 45° chamfer of 6 all round, not a round",
      "The parting line: split into upper and lower shells at Z = 9, right on the crease of the tuck",
      "Look from the user's eye: seated, about 36° down; measure how thick it looks and how much room it keeps",
    ],
    prompt:
      "Build the outer form of a desktop router enclosure, as a solid for now: on the Top plane (XY, Z up), sketch a 240×160 rectangle symmetric about the origin with R36 corners, and extrude it 36 toward +Z. Put an unequal chamfer all round the bottom edge, 14 on the bottom face and 9 up the side, so the lower shell tucks in from a crease 9 above the desk. Put a 45° chamfer of 6 all round the top edge. Split the solid into upper and lower shells at Z = 9, so the parting line sits right on the crease. Make length, width, height, tuck, crease height and top chamfer parameters L, W, H, T, S and C. When done, measure the overall size, then compute the volume and compare it with a box of the same size without the tuck and chamfers.",
    check: [
      "Judge thickness from the user's eye: seated at a desk, eyes about 450 above it and 600 in front of the front edge, looking down about 36°; an eye-level render shows the side at its largest",
      "Is the lower shell steep enough? A tuck of 14 over a crease of 9 leans about 57° from vertical, past 90° − 36° = 54°, so it hides from a seated eye; start the crease higher and it takes a bigger tuck to hide",
      "Is the parting line right on the crease? Move it to the middle of the side, and the side is cut into two bands",
      "Compute the volume and compare it with the plain box: about 96% here; too big a tuck or too high a crease drops it under 90%",
      "Is the top edge a chamfer or a round? Only the upper half of a round looks like top, so it does far less to thin the look",
      "A dark lower shell and the parting line don't change the outline, only the bright band, and they depend on the desk and the light; a tuck is there to look thinner, and its smaller footprint doesn't make it any steadier",
    ],
  },
)

const lesson: LessonDef<ThinState, ThinScene> = {
  id: "visual-thinning",
  codes: ["6.1.1"],
  title: t("视觉减薄", "Visual thinning"),
  create: (v, emit) => new ThinScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "看起来的厚度取决于视点：从用户眼睛的位置量，不要拿平视渲染图判断",
      "下壳内收、弧形收底、下边倒角让侧面朝下、背光、被压扁，收得够陡就整个藏到上壳后面；顶边倒角读作顶面",
      "深色下壳和分型线不改轮廓，只改亮面，灵不灵取决于桌面和灯光；分型线放在转折处",
    ],
    [
      "How thick a product looks depends on the eye point: measure from where the user's eye is, not from an eye-level render",
      "A tucked, curved-under or chamfered base faces down, away from the light, and is foreshortened; steep enough, it hides behind the upper shell. A top chamfer reads as part of the top",
      "A dark lower shell and the parting line don't change the outline, only the bright band, and how well that works depends on the desk and the light. Put the parting line on the crease",
    ],
  ),
  next: {
    to: "/learn/lesson/fillet-hierarchy",
    label: t("圆角的层级与角落", "Fillet hierarchy and corners"),
    text: t("顶边、竖边、底边的圆角怎么分主次，三条边在角上怎么收。", "How to rank the radii on the top, vertical and bottom edges, and how three of them meet at a corner."),
  },
  overlay: ({ s }) => (
    // Stacked on a phone, where the view cube takes the top right.
    <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-1.5 lg:flex-row lg:gap-2">
      <SceneChip>
        <Eye />
        {VIEW_LABEL[s.view]} · {t("俯角", "looking down")} {Math.round(s.look)}°
      </SceneChip>
      <SceneChip tone="primary">
        {t(`看起来 ${mm(s.sil)} mm · 实际 ${BODY.h} mm`, `Looks ${mm(s.sil)} mm · really ${BODY.h} mm`)}
      </SceneChip>
    </div>
  ),
}

export default lesson
