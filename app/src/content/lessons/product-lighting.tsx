import { Aperture, Check, Circle, LocateFixed, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  GOOD_FILL,
  GOOD_KEY,
  GOOD_RIM,
  LONG,
  LightingScene,
  RIM_HOT,
  WIDE,
  capDark,
  fillOk,
  fillRatio,
  fillSameSide,
  fillTooStrong,
  frontal,
  keyOk,
  outlineLost,
  rel,
  rimBehind,
  rimHot,
  rimLit,
  rimOk,
  shotDistance,
  tooWide,
  type Backdrop,
  type LightName,
  type LightingState,
} from "./product-lighting.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 6.4.2 「产品摄影的灯光」: key → fill → rim → reflections → focal length → lighting it in order,
 * played step by step (docs/specs/2026-11-30-lesson-playback.md). Turned too far, the scene says so:
 * a key beside the camera or a fill as bright as the key (flat), a dark product on a dark background
 * with no rim (no outline), a rim so strong the edge blows out, the studio turned until the glossy
 * cap mirrors no softbox, a wide lens close up.
 */
type Ctx = StepCtx<LightingState, LightingScene>

const NAME: Record<LightName, string> = { key: t("主光", "Key"), fill: t("辅光", "Fill"), rim: t("轮廓光", "Rim") }

function where(s: LightingState, name: LightName) {
  const r = rel(s[name])
  const side = Math.abs(r) < 3 ? t("正面", "front") : r > 0 ? t("右", "right") : t("左", "left")
  return t(`${side} ${Math.round(Math.abs(r))}° · 高 ${s[name].el}°`, `${side} ${Math.round(Math.abs(r))}° · up ${s[name].el}°`)
}

function Lamp({ s, c, name, ok }: Ctx & { name: LightName; ok?: boolean }) {
  return (
    <div className="mt-3">
      <ParamSlider
        className="px-0"
        label={t(`${NAME[name]}亮度`, `${NAME[name]} brightness`)}
        unit="%"
        value={s[name].i}
        min={0}
        max={100}
        step={5}
        onChange={(v) => c.setIntensity(name, v)}
        hint={
          <span className={ok ? "text-success" : undefined}>
            {where(s, name)}
            {ok ? t(" · 位置合适", " · well placed") : ""}
          </span>
        }
      />
    </div>
  )
}

/** Where a light is, seen from the camera: 0° is the camera's side, positive to its right, ±180° behind the product. */
function Azimuth({ s, c, name }: Ctx & { name: LightName }) {
  return (
    <ParamSlider
      className="mt-3 px-0"
      label={t(`${NAME[name]}方位`, `${NAME[name]} direction`)}
      unit="°"
      value={Math.round(rel(s[name]))}
      min={-180}
      max={180}
      step={5}
      onChange={(v) => c.setDirection(name, { rel: v })}
      hint={t("0° 是相机这边，正数在相机右边，±180° 在产品背后。", "0° is the camera's side, positive to its right, ±180° behind the product.")}
    />
  )
}

function Height({ s, c, name }: Ctx & { name: LightName }) {
  return <ParamSlider className="mt-1 px-0" label={t(`${NAME[name]}高度`, `${NAME[name]} height`)} unit="°" value={s[name].el} min={-4} max={85} onChange={(v) => c.setDirection(name, { el: v })} />
}

function Ratio({ s }: { s: LightingState }) {
  const r = fillRatio(s)
  return (
    <div className="mt-2">
      <Readout label={t("光比 主 : 辅", "Ratio key : fill")} value={Number.isFinite(r) ? `${r.toFixed(1)} : 1` : t("无辅光", "no fill")} tone={r >= 2 && r <= 4.01 ? "success" : "warning"} />
    </div>
  )
}

function Focal({ s, c }: Ctx) {
  return (
    <>
      <ParamSlider
        className="mt-3 px-0"
        label={t("焦距（全画幅等效）", "Focal length (full-frame equiv.)")}
        value={s.focal}
        min={18}
        max={200}
        step={1}
        onChange={(v) => c.setFocal(v)}
      />
      <div className="mt-1">
        <Readout label={t("相机到产品", "Camera to product")} value={(shotDistance(s.focal, s.frame) / 1000).toFixed(2)} unit="m" />
      </div>
    </>
  )
}

function Backdrops({ s, c }: Ctx) {
  return (
    <div className="mt-3 flex items-center gap-3">
      <span className="text-small font-medium">{t("背景", "Background")}</span>
      <Segmented
        size="sm"
        value={s.bg}
        onValueChange={(b: Backdrop) => c.setBackdrop(b)}
        options={[
          { value: "dark", label: t("深色", "Dark") },
          { value: "light", label: t("浅色", "Light") },
        ]}
      />
    </div>
  )
}

function Check4({ s }: { s: LightingState }) {
  const rows: [string, boolean][] = [
    [t("主光在侧上方", "Key above and to one side"), keyOk(s)],
    [t("辅光在另一侧，光比 2:1–4:1", "Fill on the other side, 2:1–4:1"), fillOk(s)],
    [t("轮廓光在后上方，不过曝", "Rim behind and above, not blown out"), rimOk(s)],
    [t("焦距 70 mm 以上", "Focal length 70 mm or more"), s.focal >= 70],
  ]
  return (
    <ul className="mt-4 space-y-1.5 text-small">
      {rows.map(([k, ok]) => (
        <li key={k} className="flex items-center gap-2">
          {ok ? <Check className="size-4 text-success" /> : <Circle className="size-4 text-faint-foreground" />}
          <span className={ok ? "text-foreground" : "text-muted-foreground"}>{k}</span>
        </li>
      ))}
    </ul>
  )
}

const allFour = (s: LightingState) => keyOk(s) && fillOk(s) && rimOk(s) && s.focal >= 70

const STEPS: StepDef<LightingState, LightingScene>[] = [
  {
    title: t("主光：别放在相机旁边", "Key: not beside the camera"),
    label: t("主光", "Key"),
    say: t(
      "现在只有一盏灯，在相机旁边正着打。每个面都差不多亮，影子躲在产品背后，看不出圆柱是圆的。把主光挪到侧上方，一边亮、一边暗，明暗过渡就交代出了形体。",
      "Right now there's one light, shining straight on from beside the camera. Every face is about equally bright and the shadow hides behind the product: you can't tell the cylinder is round. Move the key above and to one side: one side lit, the other falling off, and that gradient shows the form.",
    ),
    // The key leaves the camera as 「把主光挪到侧上方」 is said.
    show: ({ c, at }) => at(0.6, () => c.lampTo("key", GOOD_KEY)),
    params: (ctx) => (
      <>
        <Azimuth {...ctx} name="key" />
        <Height {...ctx} name="key" />
        {frontal(ctx.s) && (
          <Hint tone="warning">
            {t(
              "平光：主光几乎在相机这边，圆柱左右两侧一样亮，影子也躲到了产品背后。没有一边亮、一边暗的过渡，就看不出体积。往侧面挪，再抬高一点。",
              "Flat: the key is almost on the camera's side, so both sides of the cylinder are lit alike and the shadow hides behind the product. With no gradient from lit to dark there's no volume. Move it to the side, and a little higher.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>亮面、过渡、暗面，加上落在地上的影子，一起告诉看的人：这是一个圆柱，有多高。</p>
        <p>虚线框是这节课给主光划的范围：偏离相机方向 25°–80°，高 20°–60°。灯的手柄可以拖，它沿着产品周围的一个球面走，只改方向，不改远近。</p>
      </>,
      <>
        <p>Lit side, gradient, shadow side, and the shadow on the floor together tell the viewer: this is a cylinder, and this is how tall it is.</p>
        <p>
          The dashed zones are this lesson's range for the key: 25°–80° off the camera's direction, 20°–60° up. Drag a light's handle; it slides over a sphere around the product, changing
          direction, not distance.
        </p>
      </>,
    ),
    task: { label: t("可以自己拖动主光的手柄，放进任意一侧的虚线框", "If you like, drag the key's handle into the dashed zone on either side"), done: (s) => s.own.key && keyOk(s) },
    extra: (ctx) => <Lamp {...ctx} name="key" ok={keyOk(ctx.s)} />,
  },
  {
    title: t("辅光：把暗面提起来", "Fill: lift the shadow side"),
    label: t("辅光", "Fill"),
    say: t(
      "主光一侧亮了，另一侧却黑得看不清细节。辅光放在另一边，低一点、弱一点，只把暗面提起来。主光和辅光的亮度比叫光比，常用 2 比 1 到 4 比 1。辅光调到和主光一样亮，画面就又平了。",
      "The key lights one side; the other is too dark to show detail. Put the fill on the other side, lower and weaker, just to lift the shadows. Key against fill is the lighting ratio, usually 2:1 to 4:1. Turn the fill up to match the key, and it's flat again.",
    ),
    // The fill comes in at 「辅光放在另一边」; at the last sentence it is turned up to the key and back.
    show: ({ c, at }) => {
      at(0.22, () => c.lampTo("fill", GOOD_FILL))
      at(0.79, () => c.lampTo("fill", { ...GOOD_FILL, i: GOOD_KEY.i }, 900))
      at(0.95, () => c.lampTo("fill", GOOD_FILL, 600))
    },
    params: (ctx) => {
      const { s } = ctx
      return (
        <>
          <Lamp {...ctx} name="fill" ok={fillOk(s)} />
          <Azimuth {...ctx} name="fill" />
          <Ratio s={s} />
          {fillTooStrong(s) ? (
            <Hint tone="warning">
              {t(
                "失败：辅光和主光差不多亮，两侧一样亮，明暗差没了，画面和正面平光差不多。辅光只用来把暗面提到看得见细节。",
                "Failed: the fill is about as bright as the key. Both sides are lit alike, the difference is gone, and it looks much like flat front light. The fill only lifts the shadows enough to show detail.",
              )}
            </Hint>
          ) : s.fill.i === 0 ? (
            <Hint>{t("没有辅光：暗面黑得看不清细节。", "No fill: the shadow side is too dark to show detail.")}</Hint>
          ) : fillSameSide(s) ? (
            <Hint>{t("辅光和主光在同一侧：亮的一侧更亮，暗面还是黑的。", "The fill is on the key's side: the lit side gets brighter, and the shadow side stays dark.")}</Hint>
          ) : null}
        </>
      )
    },
    body: byLocale(
      <>
        <p>光比大，暗面更暗，画面更有戏剧感；光比小，更柔和，也更平。</p>
        <p>辅光要柔，不投出第二套影子：一个产品下面两套影子，画面就乱了。这里的辅光就不投影子。</p>
      </>,
      <>
        <p>A higher ratio darkens the shadow side for a more dramatic picture; a lower one is softer, and flatter.</p>
        <p>Keep the fill soft so it doesn't cast a second set of shadows: two shadows under one product make the picture messy. The fill here casts none.</p>
      </>,
    ),
    task: {
      label: t("可以自己调出 2:1 到 4:1 的光比，辅光在主光的另一侧", "If you like, set a 2:1 to 4:1 ratio yourself, with the fill on the side opposite the key"),
      done: (s) => s.own.fill && fillOk(s),
    },
    extra: ({ c }) => (
      <Predict
        key="fill"
        question={t("把辅光调到和主光一样亮，会怎样？", "What happens if the fill is as bright as the key?")}
        options={byLocale(["更立体", "又变平了：两边一样亮，明暗没了", "产品会过曝发白"], ["More three-dimensional", "Flat again: both sides equally bright, no light and shade", "The product blows out to white"])}
        answer={1}
        explain={t(
          "形体靠明暗差表现。两边一样亮，明暗差就没了，和正面平光差不多。辅光只用来把暗面提到看得见细节。",
          "Form is shown by the difference between light and shade. Equal on both sides, the difference is gone, much like flat front light. The fill only lifts the shadows enough to show detail.",
        )}
        onReveal={() => c.matchFill()}
      />
    ),
  },
  {
    title: t("轮廓光：和背景分开", "Rim light: part from the background"),
    label: t("轮廓光", "Rim"),
    say: t(
      "深色产品放在深色背景前，暗面的边缘和背景分得不清楚。从暗面一侧的后上方打一盏轮廓光，只照亮边缘一条线，产品就从背景里跳出来。轮廓光太强，边缘就过曝成一片白。",
      "A dark product on a dark background: the edges of the shadow side barely stand apart from it. Aim a rim light from behind and above, on the shadow side, so it lights only a thin line along the edge, and the product jumps out. Too strong, and the edge blows out to white.",
    ),
    // The rim comes on at 「从暗面一侧的后上方打一盏轮廓光」; at the last sentence it is turned too far and back.
    show: ({ c, at }) => {
      at(0.42, () => c.lampTo("rim", GOOD_RIM))
      at(0.82, () => c.lampTo("rim", { ...GOOD_RIM, i: 100 }, 800))
      at(0.95, () => c.lampTo("rim", GOOD_RIM, 600))
    },
    params: (ctx) => {
      const { s } = ctx
      return (
        <>
          <Lamp {...ctx} name="rim" ok={rimOk(s)} />
          <Backdrops {...ctx} />
          {outlineLost(s) ? (
            <Hint tone="warning">
              {t(
                "失败：深色产品暗面的边缘只比深色背景亮一点，对比太弱，轮廓不清楚。加轮廓光，或者换浅色背景。",
                "Failed: the edge of the dark product's shadow side is only a little lighter than the dark background, too little contrast for a clear outline. Add a rim light, or use a light background.",
              )}
            </Hint>
          ) : rimHot(s) ? (
            <Hint tone="warning">
              {t(
                `失败：轮廓光开到 ${RIM_HOT}% 以上，边缘一圈亮成死白，细节没了，还抢了主光的戏。轮廓光只要勾出一条细边。`,
                `Failed: at ${RIM_HOT}% or more the rim burns the edge out to white: the detail is gone, and it upstages the key. A rim only needs to draw a thin line.`,
              )}
            </Hint>
          ) : s.rim.i > 0 && !rimBehind(s) ? (
            <Hint>{t("轮廓光不在产品后上方：它照亮的是正面或侧面，不是边缘。拖到产品背后、高一点。", "The rim isn't behind and above the product: it lights the front or a side, not the edge. Drag it behind, a little high.")}</Hint>
          ) : s.bg === "light" && !rimLit(s) ? (
            <Hint>
              {t(
                "浅色背景被照亮的地方，深色产品的剪影自己就清楚：要的是边缘和背景之间有明暗差，轮廓光只是办法之一。",
                "Where a light background is lit, a dark product's silhouette reads by itself: what matters is a difference in tone between the edge and the background, and a rim light is only one way to get it.",
              )}
            </Hint>
          ) : null}
        </>
      )
    },
    body: byLocale(
      <>
        <p>把产品和背景分开，靠的是边缘和背景之间的明暗差：深色产品在深色背景前，就要一圈亮边；换浅色背景，剪影本身就分开了。</p>
        <p>轮廓光要在产品背后，高一点，别直接照进镜头：灯光直射镜头会起眩光，画面发灰。这里它放在暗面那一侧的后方，照亮的正是和背景分不清的那条边。</p>
      </>,
      <>
        <p>What parts a product from its background is a difference in tone between the edge and the background: a dark product in front of a dark background needs a bright edge; on a light background the silhouette parts by itself.</p>
        <p>Keep the rim behind the product and a little high, not shining into the lens: a light straight into the lens causes flare and greys the picture. Here it sits behind the shadow side, so it lights exactly the edge that was hard to tell from the background.</p>
      </>,
    ),
    task: {
      label: t("可以自己拖动轮廓光：拖到产品前面看它照亮了哪里，再拖回后上方", "If you like, drag the rim light in front of the product to see what it lights, then back behind and above"),
      done: (s) => s.own.rim && rimOk(s),
    },
  },
  {
    title: t("反光就是灯的样子", "A reflection is the shape of a light"),
    label: t("环境反光", "Reflections"),
    say: t(
      "光滑的顶盖和金属圈像镜子，映出的是周围的灯箱。转动整个影棚，高光就跟着移动、变形；转过头，顶盖上就没有高光了。好的产品图里，高光是摆出来的。",
      "The glossy cap and the metal ring work like mirrors: they show the softboxes around them. Turn the whole studio, and the highlights move and change shape; turn it too far, and the cap has none left. In a good product shot, highlights are placed.",
    ),
    // The studio turns at 「转动整个影棚」, past where the cap still mirrors the softbox; it comes back at the last sentence.
    show: ({ c, at }) => {
      at(0.3, () => c.envTo(75, 2200))
      at(0.78, () => c.envTo(0, 1400))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("转动影棚", "Turn the studio")} unit="°" value={s.envRot} min={0} max={360} step={5} onChange={(v) => c.setEnvRot(v)} />
        {capDark(s) && (
          <Hint tone="warning">
            {t(
              "失败：从这里看，顶盖映出的是产品后上方、和相机对称的那个方向，那里现在没有灯箱。光滑的面没映到亮的东西，就只剩一片黑，看不出它是亮面。",
              "Failed: from here the cap mirrors the direction behind and above the product, opposite the camera, and there's no softbox there now. A glossy face that mirrors nothing bright is just black: you can't tell it's glossy.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>镜面反射时，入射角等于反射角。从正前方偏上看水平的顶盖，看到的是产品后上方、和相机对称的那个方向；想在顶盖上留一条高光，灯箱就放在那里。</p>
        <p>好的产品图里，一条干净的长高光顺着形体走；不要的反光用黑卡挡掉。</p>
      </>,
      <>
        <p>
          In a mirror, the angle of incidence equals the angle of reflection. Looking down at the level cap from the front, you see the direction behind and above the product, opposite the
          camera; for a highlight on the cap, that's where the softbox goes.
        </p>
        <p>In a good product shot, one clean, long highlight follows the form, and unwanted reflections are blocked with black cards.</p>
      </>,
    ),
    task: { label: t("可以自己把影棚转 60° 以上，看顶盖和金属圈上的高光怎么走", "If you like, turn the studio by 60° or more and watch the highlights on the cap and the ring"), done: (s) => s.envTurned >= 60 },
  },
  {
    title: t("焦距：产品照为什么用长焦", "Focal length: why product shots use long lenses"),
    label: t("焦距", "Focal length"),
    say: t(
      "换焦距时，相机跟着前后移动，产品在画面里一样大。广角要贴得很近，近处显得大，顶面被拉开；长焦站得远，透视平缓。变形来自距离，所以产品照常用中长焦。",
      "Change the focal length and the camera moves with it, so the product stays the same size. A wide lens has to get close: near parts look bigger and the top opens up. A long lens stands back, and the perspective is gentle. The distortion comes from distance, which is why product shots favor medium-long lenses.",
    ),
    // Wide at 「广角要贴得很近」, long at 「长焦站得远」.
    show: ({ c, at }) => {
      at(0.3, () => c.focalTo(24))
      at(0.6, () => c.focalTo(LONG, 1800))
    },
    params: (ctx) => (
      <>
        <Focal {...ctx} />
        {tooWide(ctx.s) && (
          <Hint tone="warning">
            {t(
              `失败：${WIDE} mm 以下要贴得很近，产品前后到相机的距离差得多，近大远小被夸大：顶面被拉开，比例失真。换中长焦，站远一点。`,
              `Failed: at ${WIDE} mm or wider the camera has to get very close, so the front and back of the product are at very different distances, and near-large-far-small is exaggerated: the top opens up and the proportions distort. Use a medium-long lens and stand back.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>变形其实来自距离，不是镜头本身：站在同一个位置，换长焦只是把画面裁小。全画幅 85 mm 以上在产品照里很常见。</p>
        <p>渲染里的虚拟相机也一样：贴得太近、视角太广，产品的比例就被夸大。</p>
      </>,
      <>
        <p>The distortion really comes from the distance, not from the lens itself: from the same spot, a longer lens only crops the picture. 85 mm and up on full frame is common for product shots.</p>
        <p>A virtual camera in a render is no different: too close and too wide, and the product's proportions are exaggerated.</p>
      </>,
    ),
    task: { label: t("可以自己试一次 28 mm 以下，再试一次 85 mm 以上", "If you like, try 28 mm or wider, then 85 mm or longer"), done: (s) => s.triedWide && s.triedLong },
    extra: ({ c }) => (
      <Predict
        key="lens"
        question={t("从 24 mm 换到 135 mm，产品保持一样大，会怎样？", "Going from 24 mm to 135 mm with the product kept the same size. What changes?")}
        options={byLocale(["看起来完全一样", "透视变平：顶面变扁，背景收窄", "产品更扭曲"], ["Nothing at all", "The perspective flattens: the top looks shallower and less background shows", "The product looks more distorted"])}
        answer={1}
        explain={t(
          "产品一样大，但相机从二十几厘米退到一米多。离得远，前后部分到相机的距离差得少，近大远小就弱了；视角窄，背景也只剩一小块。",
          "The product stays the same size, but the camera backs off from under a foot to over a meter. From far away the front and back are at nearly the same distance, so near-large-far-small fades; the narrow view also leaves only a small patch of background.",
        )}
        onReveal={() => c.dollyZoom(24, 135)}
      />
    ),
  },
  {
    title: t("按顺序布一次光", "Light it in order"),
    label: t("布光顺序", "Order"),
    say: t(
      "灯光回到了起点。按顺序来：先定主光，再补辅光，然后加轮廓光，最后换一个长一点的焦距。每加一盏灯，先想清楚它要解决什么：形体、暗面，还是轮廓。",
      "The lights are back where they started. Work in order: place the key, add the fill, then the rim, and finally switch to a longer lens. Before adding each light, be clear what it is for: the form, the shadow side, or the outline.",
    ),
    // One light per clause of the second sentence, then the lens.
    show: ({ c, at }) => {
      at(0.17, () => c.lampTo("key", GOOD_KEY, 1000))
      at(0.25, () => c.lampTo("fill", GOOD_FILL, 1000))
      at(0.33, () => c.lampTo("rim", GOOD_RIM, 1000))
      at(0.43, () => c.focalTo(LONG, 1400))
    },
    body: byLocale(
      <p>一盏一盏加，每加一盏看一眼变化；一下子全打开，就分不清哪个问题是哪盏灯造成的。检查时也可以单独关掉一盏，看它管的那件事是不是没了。</p>,
      <p>Add the lights one at a time and look at what each one changes; switch them all on at once and you can't tell which light causes which problem. To check, switch one off and see whether the thing it's for goes away.</p>,
    ),
    task: { label: t("可以点「从头再来」，自己按顺序布一次，四项都打勾", "If you like, press “Start over” and light it yourself in order until all four are ticked"), done: (s) => s.restarted && allFour(s) },
    extra: (ctx) => (
      <>
        <Button size="sm" className="mt-3" onClick={() => ctx.c.restart()}>
          <RotateCcw />
          {t("从头再来", "Start over")}
        </Button>
        <Check4 s={ctx.s} />
        <Lamp {...ctx} name="key" ok={keyOk(ctx.s)} />
        <Lamp {...ctx} name="fill" ok={fillOk(ctx.s)} />
        <Ratio s={ctx.s} />
        <Lamp {...ctx} name="rim" ok={rimOk(ctx.s)} />
        <Focal {...ctx} />
      </>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this shot, what to check in what comes back (rewritten from the old quiz). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先摆好产品和背景：深色产品配深色无缝背景纸，看清哪些面是光滑的亮面",
      "主光放在相机一侧的侧上方，交代形体",
      "辅光放在另一侧，低一点、弱一点，光比 2:1 到 4:1",
      "轮廓光从后上方勾出边缘，把产品和背景分开",
      "摆环境里的灯箱，让顶盖上的高光落在想要的位置",
      "最后换中长焦（全画幅 85 mm 左右），站远拍",
    ],
    prompt:
      "建一个小音箱，再给它布光出一张产品图。Z 朝上，相机在 -Y 一侧看向产品。在前视基准面（XZ）上画半个截面，绕 Z 轴旋转一周：机身直径 72，直身高 72，底边倒 R3；肩部用一段椭圆弧收到直径 48（水平半轴 12、竖直半轴 16），顶在 z = 88。顶上放一圈金属环（外径 49、内径 44、高 2）和一块微微拱起的顶盖（直径 44，拱高 1.4）。材质：机身深灰哑光织物，环是金属，顶盖是高光塑料。背景用深色无缝背景纸。布光，方位角从相机方向量起，向右为正：相机在正前方、高 13°，焦距按全画幅 85 mm 等效，产品高度占画面不到一半；主光在右 50°、高 38°；辅光在左 50°、高 15°，亮度是主光的三分之一（光比 3:1），不投影子；轮廓光在暗面一侧的产品后方，左 125°、高 20°，只照亮边缘一条线；产品后上方放一块宽灯箱，让顶盖上映出一条高光。把灯的方向、亮度和焦距做成参数。出图后列出每盏灯的方向、亮度和光比，再给我一张只开主光的图对比。",
    check: [
      "有没有形体：亮面、过渡、暗面都在；只有一个亮面、像剪纸，是主光离相机太近",
      "光比在不在 2:1 到 4:1：让它报出主光、辅光的亮度算一下；辅光和主光差不多亮，画面又会变平",
      "暗面的边缘和背景分不分得开：深色产品在深色背景前要加轮廓光，或者换浅一点的背景；边缘亮成死白，是轮廓光太强",
      "顶盖、金属圈上的高光落在哪：是不是一条干净的形状、在想要的位置；亮面上没映到灯箱，就只剩一片黑",
      "比例有没有被夸大：顶面拉开、近处变大，是相机贴得太近；换中长焦站远拍",
      "灯的方向、亮度和焦距是不是参数：改一个数，能不能重新出图",
    ],
  },
  {
    order: [
      "Set up the product and the background first: a dark product on a dark seamless paper; note which faces are glossy",
      "Put the key above and to one side of the camera to show the form",
      "Put the fill on the other side, lower and weaker, at a 2:1 to 4:1 ratio",
      "Add a rim from behind and above to draw the edge and part the product from the background",
      "Place the softboxes in the environment so the highlight on the cap lands where you want it",
      "Finally switch to a medium-long lens (about 85 mm full-frame) and stand back",
    ],
    prompt:
      "Build a small speaker, then light it for a product shot. Z up, the camera on the -Y side looking at the product. On the Front plane (XZ), sketch half the section and revolve it a full turn about Z: a body 72 in diameter with a straight side 72 tall and an R3 round at the bottom edge; a shoulder that closes in to a diameter of 48 along an elliptical arc (12 across, 16 up), with its top at z = 88. On top, a metal ring (49 outside, 44 inside, 2 tall) and a slightly domed cap (44 across, rising 1.4). Materials: the body a dark grey matte fabric, the ring metal, the cap glossy plastic. Use a dark seamless paper background. Lighting, with azimuths measured from the camera's direction, positive to its right: the camera straight in front, 13° up, an 85 mm full-frame-equivalent focal length, the product under half the frame's height; the key at right 50°, up 38°; the fill at left 50°, up 15°, a third as bright as the key (a 3:1 ratio), casting no shadow; the rim behind the product on the shadow side, at left 125°, up 20°, lighting only a thin line along the edge; a wide softbox behind and above the product so the cap mirrors a highlight. Make the lights' directions and brightness and the focal length parameters. When it's rendered, list each light's direction and brightness and the ratio, and send me a key-only render to compare.",
    check: [
      "Is there form? Lit side, gradient and shadow side all there; a single lit face like a paper cut-out means the key is too close to the camera",
      "Is the ratio within 2:1 to 4:1? Have it report the key's and the fill's brightness and work it out; a fill about as bright as the key flattens it again",
      "Do the shadow-side edges part from the background? A dark product on a dark background needs a rim, or a lighter background; an edge burnt out to white means the rim is too strong",
      "Where do the highlights on the cap and the ring land? A clean shape in the place you want; a glossy face that mirrors no softbox is just black",
      "Are the proportions exaggerated? A top that opens up and near parts that swell mean the camera is too close; use a medium-long lens and stand back",
      "Are the lights' directions and brightness and the focal length parameters? Change one: can it render again?",
    ],
  },
)

const lesson: LessonDef<LightingState, LightingScene> = {
  id: "product-lighting",
  codes: ["6.4.2"],
  title: t("产品摄影的灯光", "Lighting a product shot"),
  create: (v, emit) => new LightingScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "主光放在侧上方定形体，辅光在另一侧把暗面提起来，光比常用 2:1 到 4:1",
      "轮廓光从后上方把产品和背景分开；光滑面上的高光是灯的倒影，要摆",
      "产品照用中长焦站远拍：透视变形来自距离，不是焦距本身",
    ],
    [
      "The key goes above and to one side to show the form; the fill lifts the shadow side from the other side, typically at 2:1 to 4:1",
      "A rim light from behind and above separates the product from the background; highlights on glossy faces are reflections of lights and need placing",
      "Shoot products from further back with a medium-long lens: perspective distortion comes from distance, not from the focal length itself",
    ],
  ),
  next: {
    to: "/learn/lesson/materials-finishes",
    label: t("材质与表面处理", "Materials and finishes"),
    text: t("同一盏灯，在高光、哑光、拉丝和咬花上各是什么样。", "The same light on gloss, matte, brushed metal and texture."),
  },
  overlay: ({ s, c }) => (
    // Clear of the view cube and the triad at the top right; on a phone only the lens and the way back to the camera (the lights are in the panel below).
    <div className="pointer-events-none absolute left-3 right-36 top-3 flex flex-wrap gap-2">
      <SceneChip>
        <Aperture />
        {s.focal} mm · {(shotDistance(s.focal, s.frame) / 1000).toFixed(2)} m
      </SceneChip>
      {(["key", "fill", "rim"] as LightName[]).map((n) => {
        const ok = n === "key" ? keyOk(s) : n === "fill" ? fillOk(s) : rimOk(s)
        return (
          <SceneChip key={n} tone={ok ? "primary" : undefined} className="max-sm:hidden">
            {ok ? <Check /> : <Circle />}
            {NAME[n]} {s[n].i}%
          </SceneChip>
        )
      })}
      <button type="button" className="pointer-events-auto" onClick={() => c.shot(true)} title={t("回到机位", "Back to the camera position")}>
        <SceneChip>
          <LocateFixed />
        </SceneChip>
      </button>
    </div>
  ),
}

export default lesson
