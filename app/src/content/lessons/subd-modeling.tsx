import { MoveUp, RotateCcw, Eraser } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { Switch } from "@/components/ui/switch"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { SubdScene, pressFails, type Feet, type SubdState, type Top } from "./subd-modeling.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.5.1 · 5.5.2 「SubD、T-Splines、Fusion 造型推拉；SubD 转 NURBS」: the cage and its limit surface →
 * push-pull a handle out of a block → hard edges on its feet → star points → convert to NURBS. Played
 * step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change, and each one's
 * way of going wrong is drawn: the arch's top pressed through its underside, feet left without support
 * loops or creases, a triangle or n-gon on the arch's top (more star points, in the highlight).
 */
type Ctx = StepCtx<SubdState, SubdScene>

const mm = (v: { x: number; y: number; z: number }) => `${v.x.toFixed(1)} × ${v.y.toFixed(1)} × ${v.z.toFixed(1)}`

function LevelControls({ s, c }: Ctx) {
  const st = c.stats()
  const size = c.sizes()
  return (
    <>
      <ParamSlider className="mt-2 px-0" label={t("细分级别", "Subdivision level")} unit="" value={s.level} min={0} max={3} step={1} onChange={(v) => c.setLevel(v)} />
      <div className="mt-2 rounded-md bg-sunken px-3 py-2">
        <div>
          <Readout label={t("控制笼", "Cage")} value={st.faces} unit={t("个面", "faces")} />
          <Readout label={t("细分后", "Subdivided")} value={s.level === 0 ? st.faces : st.corners * 4 ** (s.level - 1)} unit={t("个面", "faces")} />
        </div>
        <div>
          <Readout label={t("控制笼", "Cage")} value={mm(size.cage)} unit="mm" />
        </div>
        <div>
          <Readout label={t("曲面", "Surface")} value={mm(size.surface)} unit="mm" tone={s.level > 0 ? "primary" : undefined} />
        </div>
      </div>
    </>
  )
}

function PressControls({ s, c }: Ctx) {
  return (
    <>
      <ParamSlider
        className="mt-2 px-0"
        label={t("拱顶下压", "Press the arch's top")}
        value={s.press}
        min={0}
        max={24}
        step={0.5}
        onChange={(v) => c.setPress(v)}
        hint={t("拱顶中间两个面沿法向往下移。拱的控制笼厚 16 mm。", "The arch's two middle top faces move down along their normal. The arch's cage is 16 mm thick.")}
      />
      {s.example && pressFails(s.press) && (
        <Hint tone="warning">
          {t(
            `失败：拱顶往下移了 ${s.press} mm，拱的控制笼只厚 16 mm，顶面压到了底面${s.press > 16 ? "下面" : "上"}。细分跟着控制笼走，曲面也穿过了自己，围不出一个实体，也就转不成 NURBS 实体。少压一点，或者先把拱做厚。`,
            `Failed: the arch's top moved down ${s.press} mm, but the arch's cage is only 16 mm thick: its top ${s.press > 16 ? "has gone below" : "has reached"} its underside. Subdivision follows the cage, so the surface goes through itself too: it no longer encloses a solid and can't become a NURBS solid. Press less, or make the arch thicker first.`,
          )}
        </Hint>
      )}
    </>
  )
}

function FeetControls({ s, c }: Ctx) {
  return (
    <>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("脚底的边", "Feet edges")}</span>
        <Segmented
          size="sm"
          aria-label={t("脚底的边", "Feet edges")}
          value={s.feet}
          onValueChange={(f: Feet) => c.setFeet(f)}
          options={[
            { value: "none", label: t("不加", "Nothing") },
            { value: "support", label: t("支撑边", "Support loops") },
            { value: "crease", label: t("折痕", "Crease") },
          ]}
        />
      </div>
      <ParamSlider
        className="mt-2 px-0"
        label={t("支撑边离边", "Support loop distance")}
        value={s.support}
        min={0.5}
        max={7}
        step={0.5}
        onChange={(v) => c.setSupport(v)}
        hint={t("底面往里收、侧面往上切，离脚底的边各这么远。", "Inset on the bottom and cut on the sides, this far from the feet's edge.")}
      />
      {s.feet === "none" && (
        <Hint tone="warning">
          {t(
            "失败：脚底的边既没有支撑边，也没有折痕。细分把底面的角点和上面的点一起平均，底面成了弧面，边磨成大圆，整只脚离开了原来的底平面。放在平面上会晃，也和别的零件贴不严。",
            "Failed: the feet's edges have neither support loops nor creases. Subdivision averages the bottom's corners with the points above them, so the bottom turns into a curved face with a big round edge, and the whole foot lifts off its old bottom plane. It rocks on a flat surface and won't sit tight against another part.",
          )}
        </Hint>
      )}
    </>
  )
}

function ZebraSwitch({ s, c }: Ctx) {
  return (
    <label className="mt-3 flex items-center gap-2 text-small">
      <Switch checked={s.zebra} onCheckedChange={(v) => c.setZebra(v)} />
      {t("斑马纹", "Zebra stripes")}
    </label>
  )
}

function TopSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("拱顶的面", "Arch's top")}</span>
      <Segmented
        size="sm"
        aria-label={t("拱顶的面", "Arch's top")}
        value={s.top}
        onValueChange={(v: Top) => c.setTop(v)}
        options={[
          { value: "quad", label: t("四边面", "Quads") },
          { value: "tri", label: t("三角面", "Triangles") },
          { value: "ngon", label: t("六边面", "Hexagon") },
        ]}
      />
    </div>
  )
}

function StarControls(ctx: Ctx) {
  const { s, c } = ctx
  const st = c.stats()
  const more = st.starTotal - SubdScene.baseline().starTotal
  return (
    <>
      <TopSwitch {...ctx} />
      <ZebraSwitch {...ctx} />
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("星形点", "Star points")} value={st.starTotal} tone={more > 0 ? "warning" : undefined} />
        {st.stars.map((x) => (
          <Readout key={x.valence} label={t(`${x.valence} 价`, `valence ${x.valence}`)} value={x.count} />
        ))}
      </div>
      {s.top === "tri" && (
        <Hint tone="warning">
          {t(
            `失败：拱顶一个四边面切成了两个三角面，多出 ${more} 个星形点：对角线两端变成 5 价，两个三角面细分后，中心各是一个 3 价点。它们正在拱顶的高光上，斑马纹在那里扭。把它改回四边面；非要有，就挪到底下、拐角这些不显眼的地方。`,
            `Failed: a quad on the arch's top was cut into two triangles, giving ${more} more star points: the diagonal's two ends become valence 5, and once subdivided, each triangle's centre is a valence-3 point. They sit right in the highlight on top, and the zebra stripes twist there. Make it a quad again; if one has to stay, move it underneath or into a corner, out of sight.`,
          )}
        </Hint>
      )}
      {s.top === "ngon" && (
        <Hint tone="warning">
          {t(
            `失败：拱顶两个四边面并成了一个六边面，多出 ${more} 个星形点：删掉的那条边两端变成 3 价，六边面细分后，中心是一个 6 价点。它们正在拱顶的高光上，斑马纹在那里扭。把它切回四边面。`,
            `Failed: two quads on the arch's top were merged into one hexagon, giving ${more} more star points: the removed edge's two ends become valence 3, and once subdivided, the hexagon's centre is a valence-6 point. They sit right in the highlight on top, and the zebra stripes twist there. Cut it back into quads.`,
          )}
        </Hint>
      )}
    </>
  )
}

function NurbsControls(ctx: Ctx) {
  const { s, c } = ctx
  const st = c.stats()
  const base = SubdScene.baseline()
  return (
    <>
      <TopSwitch {...ctx} />
      <ZebraSwitch {...ctx} />
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("NURBS 面片", "NURBS patches")} value={st.patches} />
        <Readout label={t("挨着星形点的", "Touching a star point")} value={st.starPatches} tone="warning" />
        <Readout label={t("星形点", "Star points")} value={st.starTotal} />
      </div>
      {s.top !== "quad" && (
        <Hint tone="warning">
          {t(
            `失败：拱顶上的${s.top === "tri" ? "三角面" : "六边面"}转不成一张四边面片，要分成几块，块块都挨着星形点。挨着星形点的面片从 ${base.starPatches} 张变成 ${st.starPatches} 张，多出来的都在最显眼的拱顶上。它们只能近似，后面的圆角、抽壳也最容易在这里出问题。`,
            `Failed: the ${s.top === "tri" ? "triangles" : "hexagon"} on the arch's top can't become a single four-sided patch; it has to be split into pieces, every one touching a star point. Patches touching a star point go from ${base.starPatches} to ${st.starPatches}, the new ones all on the most visible part, the top. They can only be approximated, and that's where later fillets and shells are most likely to fail.`,
          )}
        </Hint>
      )}
    </>
  )
}

const STEPS: StepDef<SubdState, SubdScene>[] = [
  {
    title: t("控制笼和极限曲面", "The control cage and the limit surface"),
    label: t("控制笼", "Cage"),
    say: t(
      "SubD 从一个粗的多边形网格出发，叫控制笼。每细分一次，一个四边面分成四个，网格越来越密、越来越圆。细分无穷多次，得到光滑的极限曲面，它总在控制笼里面。",
      "SubD starts from a coarse polygon mesh, the control cage. Each subdivision splits every quad into four, and the mesh gets denser and rounder. Subdivided infinitely, it becomes a smooth limit surface, which always lies inside the cage.",
    ),
    // 「每细分一次」 at about 30%, 「越来越密」 and 「越来越圆」 at about half.
    show: ({ c, at }) => {
      at(0.3, () => c.showLevel(1))
      at(0.47, () => c.showLevel(2))
      at(0.56, () => c.showLevel(3))
    },
    params: (ctx) => <LevelControls {...ctx} />,
    body: byLocale(
      <>
        <p>细分按 Catmull–Clark 规则：新点取周围点的加权平均。每个顶点都连着 4 条边的规则区域里，极限曲面就是双三次 B 样条曲面，曲率连续。</p>
        <p>所以 SubD 不精确到尺寸：极限曲面比控制笼小一圈，形状靠推拉控制笼来定。要精确的尺寸、孔和配合，转成 NURBS 以后再做。</p>
      </>,
      <>
        <p>Subdivision follows the Catmull–Clark rules: each new point is a weighted average of its neighbours. In regular regions, where every vertex has four edges, the limit surface is exactly a bicubic B-spline surface, curvature-continuous.</p>
        <p>
          That&apos;s why SubD isn&apos;t dimensionally exact: the limit surface comes out a size smaller than the cage, and you shape it by pushing and pulling the cage. Exact sizes, holes and fits come
          after converting to NURBS.
        </p>
      </>,
    ),
    task: { label: t("想自己试：把细分级别拉回 0，再一级一级加到 3，看面数和尺寸怎么变", "If you like: take the level back to 0, then up a level at a time to 3, and watch the face count and the size"), done: (s) => s.swept },
  },
  {
    title: t("推拉：选面、拉伸、移动", "Push and pull: select, extrude, move"),
    label: t("推拉", "Push-pull"),
    say: t(
      "SubD 不画草图，直接推拉控制笼：顶面往上拉，再往右拉三节，末端往下拉，把手就出来了。把拱顶中间两个面往下移，压出一道凹；压过了底下，曲面就穿过了自己。",
      "SubD has no sketches: you push and pull the cage. Pull the top up, pull it right three times, pull the end down, and there's a handle. Move the arch's two middle top faces down for a dip; push them past the underside and the surface goes through itself.",
    ),
    // 「顶面往上拉」 at about 20%, 「往右拉三节」 about 30%, 「末端往下拉」 about 38%, 「往下移」 about 62%, 「压过了底下」 about 76%.
    show: ({ c, at }) => {
      at(0.2, () => c.pull(0))
      at(0.28, () => c.pull(1))
      at(0.32, () => c.pull(2))
      at(0.36, () => c.pull(3))
      at(0.4, () => c.pull(4))
      at(0.62, () => c.pressTo(8))
      at(0.76, () => c.pressTo(19))
      at(0.93, () => c.pressTo(0))
    },
    params: (ctx) => <PressControls {...ctx} />,
    body: byLocale(
      <>
        <p>推拉有两种：拉伸一个面，它被推出去一节，多出四个侧面；移动一个面，只挪位置，不加面。控制笼才几十个面，形体就出来了，这就是 SubD 快的原因。</p>
        <p>往里推要留意厚度。面移过了对面，控制笼就翻过来穿过自己；极限曲面跟着控制笼走，也一样自相交，围不出实体。</p>
      </>,
      <>
        <p>There are two kinds of push-pull: extrude a face and it is pushed out one segment, adding four side faces; move a face and only its position changes. The cage has only a few dozen faces, yet the form is there. That&apos;s why SubD is fast.</p>
        <p>Pushing inwards, watch the thickness. Move a face past the one opposite and the cage turns over through itself; the limit surface follows the cage, so it crosses itself as well and no longer encloses a solid.</p>
      </>,
    ),
    task: {
      label: t("想自己试：点「重新开始」，在视图里点一个面拉伸两次以上，再拖它上面的圆点移动一次", "If you like: click “Start over”, click a face in the view and extrude at least twice, then drag the dot on a face to move it"),
      done: (s) => s.extrusions >= 2 && s.moved,
    },
    extra: (ctx) => (
      <>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button size="sm" variant="primary" disabled={ctx.s.selected === null} onClick={() => ctx.c.extrudeSelected(10)}>
            <MoveUp />
            {t("拉伸面", "Extrude face")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => ctx.c.resetCage()}>
            <RotateCcw />
            {t("重新开始", "Start over")}
          </Button>
        </div>
        {ctx.s.selected === null && <Hint>{t("先在视图里点一个面。", "Click a face in the view first.")}</Hint>}
      </>
    ),
    note: t(
      "Fusion 在「创建造型」里用 T 样条，「编辑形状」就是推拉，「完成造型」后变成实体；Rhino 从 7 开始有 SubD；Blender 用「表面细分」修改器。几家的细分规则、折痕和转换都不完全一样。",
      "Fusion uses T-Splines in Create Form, where Edit Form is the push-pull and Finish Form turns the body into a solid; Rhino has had SubD since Rhino 7; Blender uses the Subdivision Surface modifier. Their subdivision rules, creases and conversions aren't all the same.",
    ),
    noteTitle: t("各软件", "In each package"),
  },
  {
    title: t("折痕和支撑边：做出硬边", "Creases and support loops: crisp edges"),
    label: t("折痕", "Crease"),
    say: t(
      "细分处处求光滑，连把手的两只脚底也磨圆了，放不平。在边旁边加一圈支撑边，边就收紧，离得越近越硬。要完全利落，就给这圈边加折痕。",
      "Subdivision smooths everything, even the handle's two feet, which no longer sit flat. Add a support loop beside the edge and it tightens; the closer the loop, the crisper the edge. For a truly sharp edge, crease the edges round each foot.",
    ),
    // 「支撑边」 at about 45%, 「离得越近越硬」 at about 60%, 「加折痕」 at the end.
    show: ({ c, at }) => {
      at(0.44, () => c.showFeet("support"))
      at(0.58, () => c.supportTo(1.5))
      at(0.86, () => c.showFeet("crease"))
    },
    params: (ctx) => <FeetControls {...ctx} />,
    body: byLocale(
      <>
        <p>折痕让细分在这条边上按尖锐规则算，不再被平均掉，得到一条无限尖的边，适合分模线、按键的边。支撑边是贴着边再加一圈线：边两侧的面变窄，细分只能在这窄带里转弯，边就收紧，还留一点圆。</p>
        <p>折痕上的点和星形点是两回事：它们是故意做出来的硬边，不算造型上的缺陷。</p>
      </>,
      <>
        <p>
          A crease makes subdivision use sharp rules on that edge instead of averaging it away: an infinitely sharp edge, for parting lines and the edges of buttons. A support loop is one more ring of edges
          right beside the edge: the faces on either side get narrow, subdivision can only turn within that band, and the edge tightens but stays slightly round.
        </p>
        <p>Points on a crease aren&apos;t star points: they are a sharp edge made on purpose, not a flaw in the form.</p>
      </>,
    ),
    task: { label: t("想自己试：点控制笼上的边（细的亮色线），加上或去掉折痕", "If you like: click edges of the cage (the thin bright lines) to add or remove a crease"), done: (s) => s.userCreases >= 1 },
    extra: ({ c }) => (
      <div className="mt-3 flex items-center">
        <Readout label={t("折痕边", "Creased edges")} value={c.stats().creases} />
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => c.clearCreases()}>
          <Eraser />
          {t("清除折痕", "Clear creases")}
        </Button>
      </div>
    ),
    note: t(
      "Fusion 造型里叫「锐化」，Rhino 的 SubD 用 Crease，Blender 叫边线折痕（Edge Crease），可以取 0 到 1 之间的值做半硬的边。以各自帮助为准。",
      "Fusion's Form calls it Crease, Rhino's SubD uses Crease, and Blender has Edge Crease, which can take values between 0 and 1 for semi-sharp edges. Check each package's help for details.",
    ),
    noteTitle: t("各软件", "In each package"),
  },
  {
    title: t("星形点", "Star points"),
    label: t("星形点", "Star points"),
    say: t(
      "顶点连着几条边，叫它的价。4 价是规则点，不是 4 价的叫星形点，就是这些橙点。那里曲率一般不连续，斑马纹会扭一下。三角面、多边面也会生出星形点，别让它们落在高光上。",
      "The number of edges at a vertex is its valence. Valence 4 is regular; any other is a star point, the orange dots. The curvature generally breaks there, and the zebra stripes twist a little. Triangles and n-gons make star points too: keep them out of the highlights.",
    ),
    // 「星形点」「橙点」 at about 35–40%, 「三角面」 at about two thirds.
    show: ({ c, at }) => {
      at(0.36, () => c.showStars())
      at(0.68, () => c.showTop("tri"))
      at(0.95, () => c.showTop("quad"))
    },
    params: (ctx) => <StarControls {...ctx} />,
    body: byLocale(
      <>
        <p>盒子的角是 3 价，拉伸分叉的地方会出现 5 价。星形点处的极限曲面只有 G1：切平面连续，曲率一般不连续。这个把手的星形点在拐角、拱下和脚底，都不在最显眼的拱顶上。</p>
        <p>三角面和多边面细分一次，中心会多出一个 3 价或 n 价的点，同样是星形点。做造型时，星形点放在平缓、不显眼的地方，别放在高光带上，也别放在要倒圆角或分模的地方。</p>
      </>,
      <>
        <p>
          A box corner has valence 3, and where an extrusion branches off you get 5. At a star point the limit surface is only G1: the tangent plane is continuous, but the curvature generally isn&apos;t.
          This handle&apos;s star points are at its corners, under the arch and on its feet, none on the most visible part, the top.
        </p>
        <p>
          Subdivide a triangle or an n-gon once and its centre becomes a vertex of valence 3 or n: another star point. When modelling, put star points in gentle, inconspicuous areas, away from
          highlights and from places that will be filleted or split.
        </p>
      </>,
    ),
    task: { label: t("想自己试：在曲面上点一个星形点", "If you like: click a star point on the surface"), done: (s) => s.foundStar },
  },
  {
    title: t("转成 NURBS，回到工程流程", "Convert to NURBS and hand back to engineering"),
    label: t("转 NURBS", "To NURBS"),
    say: t(
      "抽壳、圆角、拔模和出图，都要 NURBS 实体。转换时，每个控制笼的面变成一张四边面片。规则区域转出来是 G2，挨着星形点的面片只能近似，后面的圆角、抽壳别落在那里。",
      "Shells, fillets, draft and drawings all need a NURBS solid. In the conversion, each face of the cage becomes one four-sided patch. Regular regions come out G2; the patches touching a star point can only be approximated, so keep later fillets and shells off them.",
    ),
    // 「转换时」 at about 30%.
    show: ({ c, at }) => at(0.3, () => c.convert()),
    params: (ctx) => <NurbsControls {...ctx} />,
    body: byLocale(
      <>
        <p>有的工具会把规则的一片区域合成一张大面。挨着星形点的面片通常做到 G1，或用更高阶的面换 G2，代价是可能鼓个小包。转完先看这些面片的斑马纹，再交给工程。</p>
        <p>面片多少本身不是问题，要看的是挨着星形点的那几张在哪、连续性怎样。这个把手的控制笼很粗，26 张面片里有 24 张挨着星形点，规则的只有拱顶两张；控制笼加一圈线，星形点不变，规则的面片就多了。</p>
      </>,
      <>
        <p>
          Some tools merge a regular region into one larger surface. Patches next to a star point usually reach G1, or G2 with higher-degree surfaces, at the risk of small bumps. Check the zebra stripes
          on those patches before handing over.
        </p>
        <p>
          The number of patches isn&apos;t the issue in itself; what matters is where the ones touching a star point are, and how continuous they are. This handle&apos;s cage is very coarse: 24 of
          its 26 patches touch a star point, and only the two on top are regular. Add a loop of edges to the cage and the star points stay the same while the regular patches grow in number.
        </p>
      </>,
    ),
    extra: (ctx) => (
      <Predict
        question={t("转成 NURBS 后，哪里最难做到 G2？", "After conversion to NURBS, where is G2 hardest to achieve?")}
        options={byLocale(
          ["所有面片之间都一样", "星形点周围的那几张面片", "离星形点最远的面片"],
          ["It's the same between all patches", "The patches around the star points", "The patches furthest from the star points"],
        )}
        answer={1}
        explain={t(
          "规则区域的极限曲面本来就是双三次 B 样条，能原样转成 NURBS。星形点周围没有精确的四边 NURBS 表示，只能近似，连续性要打折扣。",
          "In regular regions the limit surface already is a bicubic B-spline, so it converts to NURBS exactly. Around a star point there's no exact four-sided NURBS representation, so it can only be approximated and the continuity suffers.",
        )}
        onReveal={() => ctx.c.convert()}
      />
    ),
    note: t(
      "Rhino 的 ToNURBS 可以把规则区域合成大面（Packed），也可以每个面一张（Unpacked），星形点处的连续性也有 G1、G2 等选项；Fusion「完成造型」后得到实体；Blender 的细分网格多用于渲染和动画，本身不出工程用的 NURBS。",
      "Rhino's ToNURBS can pack regular regions into larger surfaces or make one surface per face, and offers G1, G2 and other options at star points; Fusion's Finish Form gives you a solid; Blender's subdivision meshes are mostly for rendering and animation and don't produce engineering NURBS on their own.",
    ),
    noteTitle: t("各软件怎么转", "How each package converts"),
  },
]

/** 思路卡: the build order, how to ask an agent for this handle, what to check in what comes back (the old quiz's misreadings). */
const IDEA: Idea = byLocale(
  {
    order: [
      "从一个方块控制笼开始，细分看光滑的极限曲面：SubD 只定形，不定精确尺寸",
      "推拉控制笼：顶面上拉，往右拉三节，末端下拉，成一个拱形把手；往里推面，别推过拱的厚度",
      "要硬的边加支撑边或折痕：这里是两只脚底，要平",
      "数星形点、看斑马纹：全用四边面，星形点留在拐角、拱下这些不显眼的地方",
      "转成 NURBS 实体，先查挨着星形点的面片，再做圆角、抽壳和出图",
    ],
    prompt:
      "用 SubD 做一个拱形把手：Z 朝上，两只脚底落在上视基准面（XY）上，长度沿 X，关于 YZ 平面左右对称。控制笼从一个 16 × 16 × 14 mm 的方块开始，中心在 X = −20；顶面向上拉伸 16 mm，再把顶端朝 +X 的侧面拉伸三节，分别 12、12、16 mm；最后把末端的底面向下拉伸 14 mm，落回 XY。拱的控制笼厚 16 mm，以后往里推面，别推过对面的面。控制笼全用四边面，不要三角面和多边面。两只脚底的一圈边加折痕，脚底要平。星形点留在拐角、拱下和脚底，拱顶上不要有。细分 3 级，再转成 NURBS 实体。做完告诉我：控制笼几个面，星形点几个、各在哪，挨着星形点的 NURBS 面片几张；给我看斑马纹，量一下外形尺寸。",
    check: [
      "是不是推拉控制笼做的：几十个四边面定下形体，细分负责光顺，不是画草图拉伸再倒圆角",
      "星形点数一数、看位置：不是 4 价的顶点，加上三角面、多边面的中心，都算；应在拐角、拱下这些平缓不显眼的地方，不在拱顶的高光上",
      "斑马纹转着看：拱顶上条纹平顺；哪里扭了、起褶了，找那里的三角面、多边面或星形点",
      "要硬的边做了没有：脚底有没有折痕或支撑边，放在平面上是不是平的；折痕上的点不是星形点",
      "推拉过的地方有没有穿过自己：拱顶压得超过拱的厚度，控制笼和曲面都会自相交，转不成实体",
      "尺寸要量：极限曲面在控制笼里面，外形比控制笼小一圈；要精确的尺寸、孔和配合，转成 NURBS 以后再做",
      "转成 NURBS 以后：面片数、挨着星形点的面片在哪，看它们的连续性和斑马纹；后面的圆角、抽壳、分模别正好落在那里",
    ],
  },
  {
    order: [
      "Start from a block of a cage and subdivide it to see the smooth limit surface: SubD sets the form, not exact sizes",
      "Push and pull the cage: the top up, three segments to the right, the end down, into an arched handle; pushing a face in, don't go past the arch's thickness",
      "Hold the edges that must be crisp with support loops or creases: here the two feet, which must be flat",
      "Count the star points and look at the zebra stripes: quads only, star points kept at the corners and under the arch, out of sight",
      "Convert to a NURBS solid, check the patches touching star points first, then add fillets, shells and drawings",
    ],
    prompt:
      "Model an arched handle in SubD: Z up, both feet on the Top plane (XY), the length along X, symmetric about the YZ plane. Start the cage from a 16 × 16 × 14 mm block centred at X = −20; extrude its top face up 16 mm, then extrude the +X-facing side face at the top in three segments of 12, 12 and 16 mm; finally extrude the bottom face at the far end down 14 mm, back to XY. The arch's cage is 16 mm thick: if you push a face in later, don't push it past the face opposite. Quads only in the cage: no triangles or n-gons. Crease the edges round both feet so they are flat. Keep the star points at the corners, under the arch and on the feet, none on the arch's top. Subdivide 3 levels, then convert to a NURBS solid. When you're done, tell me how many faces the cage has, how many star points there are and where, and how many NURBS patches touch a star point; show me the zebra stripes and measure the overall size.",
    check: [
      "Was it made by pushing and pulling a cage: a few dozen quads setting the form, subdivision doing the smoothing? Not a sketch extruded and filleted",
      "Count the star points and see where they are: vertices that aren't valence 4, plus the centres of triangles and n-gons. They belong at the corners and under the arch, somewhere gentle and out of sight, not in the highlight on top",
      "Orbit under zebra stripes: smooth stripes over the top. Where they twist or crease, look for a triangle, an n-gon or a star point there",
      "Are the edges that must be crisp held? Do the feet have creases or support loops, and do they sit flat? Points on a crease aren't star points",
      "Has anything pushed through itself? Press the arch's top further than its thickness and the cage and the surface cross themselves, and it won't become a solid",
      "Measure the size: the limit surface lies inside the cage and comes out a size smaller. Exact sizes, holes and fits come after converting to NURBS",
      "After converting to NURBS: how many patches, and where the ones touching a star point are; check their continuity and zebra stripes, and keep later fillets, shells and parting lines off them",
    ],
  },
)

const lesson: LessonDef<SubdState, SubdScene> = {
  id: "subd-modeling",
  codes: ["5.5.1", "5.5.2"],
  title: t("SubD、T-Splines、Fusion 造型推拉；SubD 转 NURBS", "SubD, T-Splines and Fusion Form push-pull; SubD to NURBS"),
  create: (v, emit) => new SubdScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "SubD 推拉粗的控制笼，细分算出光滑的极限曲面，适合快速做有机形体",
      "4 价是规则点；星形点处只有 G1，放在平缓、不显眼的地方；硬边用支撑边或折痕",
      "转 NURBS 时每个笼面变一张面片，星形点周围先检查再交给工程；各软件的做法不同",
    ],
    [
      "SubD pushes and pulls a coarse control cage and subdivision works out a smooth limit surface: quick for organic forms",
      "Valence 4 is regular; star points are only G1, so put them somewhere gentle and out of sight; use support loops or creases for crisp edges",
      "Converting to NURBS turns each cage face into a patch; check the patches around star points before handing over. Packages differ in how they do it",
    ],
  ),
  next: {
    to: "/learn/lesson/shell-split",
    label: t("外观件拆件与结构化", "Splitting a styled shell into parts"),
    text: t("造型转成 NURBS 之后，下一步是把一体的外观拆成能制造的零件。", "Once the form is NURBS, the next step is to split the one-piece exterior into parts that can be made."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>{t(`细分 ${s.level} 级`, `Level ${s.level}`)}</SceneChip>
      {s.zebra && <SceneChip>{t("斑马纹", "Zebra")}</SceneChip>}
      {s.converted && <SceneChip tone="primary">NURBS</SceneChip>}
    </div>
  ),
}

export default lesson
