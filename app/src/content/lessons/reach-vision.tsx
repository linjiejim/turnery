import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  bodyOf,
  freqOk,
  occOk,
  PLACED,
  reachOf,
  ReachVisionScene,
  SCREEN_PROBLEM,
  screenProblem,
  screenView,
  type Person,
  type ReachState,
  type Status,
} from "./reach-vision.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.2.4 「视线与可达范围」: a seated mannequin, the normal line of sight and its comfortable zone, a
 * screen's distance and height, the reach envelopes, reach sized for the small end, sight checked at
 * both ends. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step places things,
 * and placed too far they fail in the scene: a screen past what the eyes can turn to, too near or too
 * far, a control out of reach, a knob only the big man reaches, a screen set for the small woman that
 * has the big man bending his head.
 */

const PERSON_NAME: Record<Person, string> = { f5: t("女性 P5", "Woman P5"), m50: t("男性 P50", "Man P50"), m95: t("男性 P95", "Man P95") }
const STATUS_NAME: Record<Status, string> = { good: t("舒适", "Comfortable"), ok: t("勉强", "Marginal"), bad: t("不行", "Out of range") }
/** Reach reads as a zone: the normal area, the maximum area, or out of reach. */
const REACH_NAME: Record<Status, string> = { good: t("正常区", "Normal area"), ok: t("最大区", "Maximum area"), bad: t("够不着", "Out of reach") }
const STATUS_CLASS: Record<Status, string> = { good: "text-success", ok: "text-warning", bad: "text-destructive" }

function PersonSwitch({ s, c, only }: { s: ReachState; c: ReachVisionScene; only?: Person[] }) {
  const list = only ?? (["f5", "m50", "m95"] as Person[])
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("人体模型", "Mannequin")}</span>
      <Segmented size="sm" aria-label={t("人体模型", "Mannequin")} value={s.person} onValueChange={(p: Person) => c.setPerson(p)} options={list.map((v) => ({ value: v, label: PERSON_NAME[v] }))} />
    </div>
  )
}

/** Below horizontal as a positive "15°", above as "上 5°". */
const angleText = (a: number) => (a <= 0 ? t(`视线下 ${(-a).toFixed(0)}°`, `${(-a).toFixed(0)}° below`) : t(`视线上 ${a.toFixed(0)}°`, `${a.toFixed(0)}° above`))

const screenGood = (p: Person, s: ReachState) => screenView(p, s.screen).status === "good"
const mm = (v: number) => Math.round(v)

function Row({ name, st, detail, reach }: { name: string; st: Status; detail: string; reach?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-small">
      <span>{name}</span>
      <span className="text-right">
        <span className="font-mono text-caption tabular text-muted-foreground">{detail}</span> <span className={cn("font-medium", STATUS_CLASS[st])}>{(reach ? REACH_NAME : STATUS_NAME)[st]}</span>
      </span>
    </div>
  )
}

/** The viewport's readout: the mannequin's sizes, the screen's angle and distance, the controls' reach, or both ends side by side. */
function Panel({ s }: { s: ReachState }) {
  const b = bodyOf(s.person)
  const v = screenView(s.person, s.screen)
  if (s.step === 0)
    return (
      <div className="w-72 space-y-1 rounded-lg border bg-popover p-3 text-small shadow-popover">
        <div className="mb-1 font-medium">
          {PERSON_NAME[s.person]} · {t("坐姿", "seated")}
        </div>
        {[
          [t("眼高（离地）", "Eye height (from floor)"), b.eye[1]],
          [t("肩高（离地）", "Shoulder height (from floor)"), b.shoulder[1]],
          [t("前臂加手长", "Forearm–hand length"), b.normal],
          [t("手臂长（肩到指尖）", "Arm length (shoulder to fingertip)"), b.max],
        ].map(([k, val]) => (
          <div key={k as string} className="flex justify-between gap-3">
            <span className="text-muted-foreground">{k}</span>
            <span className="font-mono tabular">{(val as number).toFixed(0)} mm</span>
          </div>
        ))}
        <div className="pt-1 text-caption text-muted-foreground">{t("ANSUR II · 座面按腘窝高度调好", "ANSUR II · seat set to popliteal height")}</div>
      </div>
    )
  if (s.step === 5)
    return (
      <div className="w-80 rounded-lg border bg-popover p-3 shadow-popover">
        <div className="mb-2 text-small font-medium">{t("两头都检查", "Check both ends")}</div>
        <div className="mb-1 text-caption text-muted-foreground">{t("屏幕要舒适，常用按键在正常区，旋钮不超出最大区", "Screen comfortable, frequent control in the normal area, knob within maximum reach")}</div>
        <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-1 text-small">
          <span />
          <span className="text-muted-foreground">{PERSON_NAME.f5}</span>
          <span className="text-muted-foreground">{PERSON_NAME.m95}</span>
          {(
            [
              [t("显示屏", "Screen"), (p: Person) => screenView(p, s.screen).status, STATUS_NAME],
              [t("常用按键", "Frequent control"), (p: Person) => reachOf(p, s.freq).status, REACH_NAME],
              [t("偶尔用的旋钮", "Occasional knob"), (p: Person) => reachOf(p, s.occ).status, REACH_NAME],
            ] as const
          ).map(([name, f, names]) => (
            <div key={name} className="contents">
              <span>{name}</span>
              {(["f5", "m95"] as Person[]).map((p) => (
                <span key={p} className={cn("font-medium", STATUS_CLASS[f(p)])}>
                  {names[f(p)]}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  if (s.step === 3 || s.step === 4) {
    const f = reachOf(s.person, s.freq)
    const o = reachOf(s.person, s.occ)
    return (
      <div className="w-80 space-y-1 rounded-lg border bg-popover p-3 shadow-popover">
        <Row reach name={t("常用按键", "Frequent control")} st={f.status} detail={t(`离肘 ${f.fromElbow.toFixed(0)}`, `${f.fromElbow.toFixed(0)} from elbow`)} />
        <Row reach name={t("偶尔用的旋钮", "Occasional knob")} st={o.status} detail={t(`离肩 ${o.fromShoulder.toFixed(0)}`, `${o.fromShoulder.toFixed(0)} from shoulder`)} />
        <div className="text-caption text-muted-foreground">{t(`正常区 ≤ ${b.normal.toFixed(0)} mm（肘）· 最大区 ≤ ${b.max.toFixed(0)} mm（肩）`, `Normal ≤ ${b.normal.toFixed(0)} mm (elbow) · maximum ≤ ${b.max.toFixed(0)} mm (shoulder)`)}</div>
      </div>
    )
  }
  return (
    <div className="w-80 space-y-1 rounded-lg border bg-popover p-3 shadow-popover">
      <Row name={t("显示屏", "Screen")} st={v.status} detail={`${angleText(v.angle)} · ${v.dist.toFixed(0)} mm`} />
      {s.step === 2 && (
        <div className="text-caption text-muted-foreground">
          {v.topAbove > 0 ? t(`屏幕顶边比眼睛高 ${v.topAbove.toFixed(0)} mm`, `Top of screen ${v.topAbove.toFixed(0)} mm above the eye`) : t("屏幕顶边不高于眼睛", "Top of screen at or below the eye")}
          {" · "}
          <span className={v.osha ? "text-success" : ""}>{v.osha ? t("符合 OSHA 建议", "Meets the OSHA advice") : t("OSHA：15–20°、50–100 cm", "OSHA: 15–20°, 50–100 cm")}</span>
        </div>
      )}
    </div>
  )
}

/** The screen centre's height above the floor. */
function ScreenHeight({ s, c }: { s: ReachState; c: ReachVisionScene }) {
  return <ParamSlider className="px-0" label={t("屏幕中心离地", "Screen center from floor")} value={mm(s.screen[1])} min={400} max={1900} step={5} onChange={(v) => c.setScreenZ(v)} />
}

/** A control's distance forward from the seat back. */
function ControlX({ s, c, item }: { s: ReachState; c: ReachVisionScene; item: "freq" | "occ" }) {
  return (
    <ParamSlider
      className="px-0"
      label={item === "freq" ? t("常用按键离椅背", "Frequent control from seat back") : t("旋钮离椅背", "Knob from seat back")}
      value={mm(s[item][0])}
      min={150}
      max={item === "freq" ? 1300 : 1500}
      step={5}
      onChange={(v) => c.setX(item, v)}
    />
  )
}

const STEPS: StepDef<ReachState, ReachVisionScene>[] = [
  {
    title: t("坐姿人体模型", "A seated mannequin"),
    label: t("人体模型", "Mannequin"),
    say: t(
      "检查布局，先放一个坐姿人体模型。它的眼高、肩高、手臂长，都按百分位取。女性第 5 百分位和男性第 95 百分位，是检查用的两个边界。",
      "To check a layout, start with a seated mannequin. Its eye height, shoulder height and arm length are each taken at a percentile. The 5th-percentile woman and the 95th-percentile man are the two boundaries to check against.",
    ),
    // 「女性第 5 百分位」 comes a little past halfway, 「男性第 95 百分位」 after it.
    show: ({ c, at }) => {
      at(0.58, () => c.setPerson("f5", false))
      at(0.78, () => c.setPerson("m95", false))
    },
    params: ({ s, c }) => {
      const b = bodyOf(s.person)
      return (
        <>
          <PersonSwitch s={s} c={c} />
          {/* The viewport's panel is hidden on a phone: its sizes here instead. */}
          <div className="mt-2 flex flex-wrap gap-y-1 sm:hidden">
            <Readout label={t("眼高", "Eye height")} value={mm(b.eye[1])} unit="mm" />
            <Readout label={t("手臂长", "Arm length")} value={mm(b.max)} unit="mm" />
          </div>
        </>
      )
    },
    body: byLocale(
      <>
        <p>模型的尺寸来自 ANSUR II，美国陆军 2012 年的人体测量：坐姿眼高、肩高、上臂长、前臂加手长和手臂长，座面按腘窝高度调好。前臂加手长和手臂长都量到中指尖。</p>
        <p>每个尺寸都取同一个百分位，这样的人其实不存在，前面「没有平均人」讲过。女性 P5 和男性 P95 模型只是两个检查用的边界。ANSUR II 量的是军人；给中国用户做产品，换成 GB/T 10000-2023 里对应的值。</p>
      </>,
      <>
        <p>
          The mannequin's sizes come from ANSUR II, the U.S. Army's 2012 anthropometric survey: sitting eye height, shoulder height, upper arm, forearm–hand and arm lengths, with the seat set to popliteal
          height. Forearm–hand and arm length are both measured to the middle fingertip.
        </p>
        <p>
          Every dimension is taken at the same percentile, and no real person is like that, as “there is no average person” showed. The P5 woman and P95 man are just two boundaries to check against. ANSUR II
          measured soldiers; for products for Chinese users, use the matching values in GB/T 10000-2023.
        </p>
      </>,
    ),
    task: { label: t("自己切换女性 P5 和男性 P95，比一比眼高和手臂长", "Switch to the P5 woman and the P95 man yourself, and compare eye height and arm length"), done: (s) => s.persons.includes("f5") && s.persons.includes("m95") },
  },
  {
    title: t("视线往下", "Sight goes down"),
    label: t("正常视线", "Sight line"),
    say: t(
      "人放松坐着时，正常视线在水平以下约 15°。只转眼睛不动头，它上下 15° 以内最舒服。屏幕比眼睛高，就得一直抬头，所以把它往下放进绿区。",
      "Sitting relaxed, the normal line of sight is about 15° below horizontal. Moving only the eyes, the 15° either side of it is most comfortable. A screen above the eyes keeps the head tilted back, so move it down into the green zone.",
    ),
    // The zones show as the normal line of sight is named; the screen goes down on 「往下放进绿区」.
    show: ({ c, at }) => {
      at(0.12, () => c.reveal())
      at(0.8, () => c.moveTo("screen", PLACED.sight))
    },
    params: ({ s, c }) => {
      const v = screenView(s.person, s.screen)
      const problem = screenProblem(s.person, s.screen)
      return (
        <div className="mt-2">
          <ScreenHeight s={s} c={c} />
          {v.status === "bad" && (problem === "up" || problem === "down") && (
            <Hint tone="warning">
              {problem === "up"
                ? t(
                    "超出眼动范围：只转眼睛，最多看到正常视线往上 40°。再高就得仰头，脖子一直吃力。",
                    "Past eye rotation: the eyes alone reach at most 40° above the normal line of sight. Any higher and the head has to tip back, straining the neck the whole time.",
                  )
                : t(
                    "超出眼动范围：只转眼睛，最多看到正常视线往下 20°。再低就得低头。",
                    "Past eye rotation: the eyes alone reach at most 20° below the normal line of sight. Any lower and the head has to bend down.",
                  )}
            </Hint>
          )}
          {v.status === "ok" && problem === "high" && (
            <Hint tone="warning">{t("眼睛转得到，但屏幕高过水平视线：看它要一直抬头。", "The eyes can turn to it, but it's above horizontal eye level: looking at it means keeping the head tilted back.")}</Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>
          这些角度出自美军人机标准 MIL-STD-1472G：正常视线在水平以下约 15°；只转眼睛时，正常视线上下 15° 以内最舒服，最多往上 40°、往下 20°，都相对于正常视线。图里绿色的是最舒服的区域，外面一圈浅色的是眼睛转得到的范围。
        </p>
        <p>超出眼动范围不是看不见，而是要动头：往上要仰头，往下要低头。偶尔看一眼无妨，一直盯着的屏幕就要放进最舒服的区域。</p>
      </>,
      <>
        <p>
          These angles come from MIL-STD-1472G, the U.S. military human engineering standard: the normal line of sight is about 15° below horizontal; with the eyes alone, the 15° either side of it is optimum, and
          at most 40° up and 20° down, both measured from the normal line of sight. In the view, green is the optimum zone, and the paler band around it is the range the eyes can turn to.
        </p>
        <p>Past eye rotation doesn't mean out of sight: it means moving the head, tipping it back or bending it down. A quick glance is fine; a screen you watch all the time belongs in the optimum zone.</p>
      </>,
    ),
    task: {
      label: t("自己拖屏幕上的圆点：往上拖到变红，再放回绿区", "Drag the dot on the screen yourself: up until it turns red, then back into the green"),
      done: (s) => s.moved && screenGood("m50", s),
    },
    extra: ({ c }) => (
      <Predict
        question={t("放松坐着时，正常视线朝哪里？", "Sitting relaxed, where does the normal line of sight point?")}
        options={byLocale(["水平向前", "水平以下约 15°", "水平以上约 10°"], ["Level, straight ahead", "About 15° below horizontal", "About 10° above horizontal"])}
        answer={1}
        explain={t(
          "美军人机标准 MIL-STD-1472G 把正常视线定在水平以下约 15°。所以显示屏中心通常放在眼睛以下；放得比眼睛高，要一直抬头。",
          "MIL-STD-1472G, the U.S. military human engineering standard, puts the normal line of sight about 15° below horizontal. That's why a screen's center usually goes below the eyes; above them, you keep your head tilted back.",
        )}
        onReveal={() => c.reveal()}
      />
    ),
  },
  {
    title: t("看得清：距离和高度", "Seeing clearly: distance and height"),
    label: t("视距", "Distance"),
    say: t(
      "屏幕放远了，人会往前探；放近了，又要往后仰。电脑屏幕的建议是：中心在水平视线以下 15° 到 20°，离眼睛 50 到 100 厘米，顶边不高于眼睛。",
      "Put a screen too far away and people crane forward; too close and they lean back. The advice for computer screens: the center 15° to 20° below horizontal eye level, 50 to 100 cm from the eyes, and the top no higher than the eyes.",
    ),
    // Too far on 「放远了」, then into OSHA's band as its numbers are said.
    show: ({ c, at }) => {
      at(0.04, () => c.moveTo("screen", PLACED.far))
      at(0.5, () => c.moveTo("screen", PLACED.osha, 1100))
    },
    params: ({ s, c }) => {
      const v = screenView(s.person, s.screen)
      const problem = screenProblem(s.person, s.screen)
      const dist = mm(v.dist)
      const below = Math.round(-v.angle * 2) / 2
      return (
        <div className="mt-2">
          <ParamSlider className="px-0" label={t("离眼距离", "Distance from the eye")} value={dist} min={300} max={1400} step={10} onChange={(d) => c.setScreenPolar(d, below)} />
          <ParamSlider className="px-0" label={t("低于水平视线", "Below horizontal eye level")} unit="°" value={below} min={-30} max={45} step={0.5} onChange={(a) => c.setScreenPolar(v.dist, a)} />
          {(problem === "near" || problem === "far") && (
            <Hint tone="warning">
              {problem === "near"
                ? t(`离眼睛只有 ${dist} mm，不到 500：太近，人会往后仰。`, `Only ${dist} mm from the eye, under 500: too close, and people lean back.`)
                : t(`离眼睛 ${dist} mm，超过 1000：太远，人会往前探。`, `${dist} mm from the eye, over 1000: too far, and people crane forward.`)}
            </Hint>
          )}
          {problem && problem !== "near" && problem !== "far" && <Hint tone="warning">{SCREEN_PROBLEM[problem]}</Hint>}
          {v.osha && <Hint>{t("符合 OSHA 的建议。字小的屏幕可以再近一些，大屏幕可以再远一些。", "That meets the OSHA advice. A screen with small text can come a little closer, a big one go further.")}</Hint>}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>这几条出自美国 OSHA 的电脑工位指南。它们是指南，不是硬性规定：字小的屏幕要近一些，大屏幕可以远一些。</p>
        <p>
          15–20° 比正常视线的 15° 还低一点，正好落在最舒服的区域里；顶边不高于眼睛，看屏幕最上面一行也不用抬头。图里两条弧是 500 和 1000 mm，弧之间那一窄条就是建议的位置。
        </p>
      </>,
      <>
        <p>These come from OSHA's computer workstations eTool. They're guidelines, not hard rules: a screen with small text wants to be closer, a large one can be further away.</p>
        <p>
          15–20° is a little below the 15° of the normal line of sight, well inside the optimum zone; with the top no higher than the eyes, even the top line needs no looking up. The two arcs in the view are 500
          and 1000 mm, and the narrow band between them is the advised place.
        </p>
      </>,
    ),
    task: {
      label: t("自己调一个位置：视线下 15–20°、离眼 50–100 cm", "Find a spot yourself: 15–20° below, 50–100 cm away"),
      done: (s) => s.moved && screenView("m50", s.screen).osha,
    },
  },
  {
    title: t("够得着：正常区和最大区", "Reach: normal and maximum"),
    label: t("可达范围", "Reach"),
    say: t(
      "这两件控制件，女性第 5 百分位都够不着。上臂下垂、前臂绕肘转出的，是正常作业区；整条手臂伸直绕肩转出的，是最大可达区。常用按键放进正常区，偶尔用的旋钮不超出最大区。",
      "Neither control is within reach of the 5th-percentile woman. The forearm swung about the elbow, upper arm hanging, covers the normal working area; the whole arm, straight, swung about the shoulder, covers the maximum reach. Put the frequent control in the normal area, and keep the occasional knob within the maximum.",
    ),
    // 「常用按键放进正常区」 is about three quarters in, the knob after it.
    show: ({ c, at }) => {
      at(0.72, () => c.moveTo("freq", PLACED.freq))
      at(0.86, () => c.moveTo("occ", PLACED.occ))
    },
    params: ({ s, c }) => {
      const f = reachOf(s.person, s.freq)
      const o = reachOf(s.person, s.occ)
      return (
        <div className="mt-2">
          <ControlX s={s} c={c} item="freq" />
          <ControlX s={s} c={c} item="occ" />
          {f.status === "bad" && (
            <Hint tone="warning">
              {t(
                `常用按键够不着：离她的肩 ${mm(f.fromShoulder)} mm，超过手臂长 ${mm(f.b.max)} mm，得探身或起身。`,
                `The frequent control is out of reach: ${mm(f.fromShoulder)} mm from her shoulder, more than her ${mm(f.b.max)} mm arm, so she has to lean or stand.`,
              )}
            </Hint>
          )}
          {f.status === "ok" && (
            <Hint tone="warning">
              {t(
                `常用按键在最大可达区：够得着，但每次都要抬臂伸直。常用的放进正常区，离肘不超过 ${mm(f.b.normal)} mm。`,
                `The frequent control is in the maximum reach: she gets there, but raises and straightens her arm every time. Frequent controls go in the normal area, within ${mm(f.b.normal)} mm of the elbow.`,
              )}
            </Hint>
          )}
          {o.status === "bad" && (
            <Hint tone="warning">
              {t(`旋钮够不着：离她的肩 ${mm(o.fromShoulder)} mm，超过手臂长 ${mm(o.b.max)} mm。`, `The knob is out of reach: ${mm(o.fromShoulder)} mm from her shoulder, more than her ${mm(o.b.max)} mm arm.`)}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>这两层出自 Farley（1955）。前臂加手长和手臂长都量到中指尖，要握住的东西还得再近一点。常用的放在正常区，不用抬臂伸肩；手臂伸直的最大区留给偶尔用的。</p>
        <p>防误碰不能靠把按键放远：那样连该按的时候也够不着。要靠护罩、按键行程或者二次确认。视图里把范围画成侧面的圆弧，真实的范围是立体的，也随姿势变。</p>
      </>,
      <>
        <p>
          The two layers are Farley's (1955). Forearm–hand and arm lengths are both to the middle fingertip, so anything to be gripped has to be closer still. Frequent controls go in the normal area, with no
          raising and stretching; the straight arm's maximum is for occasional ones.
        </p>
        <p>
          Guard against accidental presses with a cover, the key's travel or a confirmation, not by putting the control far away: then it's out of reach when it's needed too. The view draws the envelopes as
          arcs in side view; real ones are three-dimensional and change with posture.
        </p>
      </>,
    ),
    task: {
      label: t("自己拖控制件上的圆点，找出正常区和最大区的边界，再放回去", "Drag the dots on the controls yourself to find where the normal and maximum areas end, then put them back"),
      done: (s) => s.moved && freqOk("f5", s.freq) && occOk("f5", s.occ),
    },
  },
  {
    title: t("可达按小个子定", "Size reach for the small"),
    label: t("按小个子", "Small end"),
    say: t(
      "可达要按小个子定。旋钮放在男性第 95 百分位刚好够到的地方，女性第 5 百分位就够不着。按她来放，大个子自然也够得着。",
      "Reach is set by small people. Put the knob where the 95th-percentile man just reaches it, and the 5th-percentile woman can't. Place it for her, and the big people reach it too.",
    ),
    show: ({ c, at }) => {
      at(0.18, () => c.moveTo("occ", PLACED.occFar))
      at(0.52, () => c.setPerson("f5", false))
      at(0.74, () => c.moveTo("occ", PLACED.occ))
    },
    params: ({ s, c }) => {
      const small = reachOf("f5", s.occ)
      return (
        <div className="mt-2">
          <PersonSwitch s={s} c={c} />
          <ControlX s={s} c={c} item="occ" />
          {small.status === "bad" && (
            <Hint tone="warning">
              {t(
                `女性 P5 够不着：旋钮离她的肩 ${mm(small.fromShoulder)} mm，超过她的手臂长 ${mm(small.b.max)} mm。大个子够得着不算数，可达按小个子定。`,
                `The P5 woman can't reach it: the knob is ${mm(small.fromShoulder)} mm from her shoulder, more than her ${mm(small.b.max)} mm arm. The big people reaching it doesn't count: reach is sized for the small.`,
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>可达受小个子限制：女性 P5 够得着，大个子也够得着。按男性 P50 放，一半的男性和大多数女性都要伸长胳膊。</p>
        <p>间隙正好反过来，要按大个子定，比如腿下的空间、头顶的净高。所以布局要两头都查，下一步就是视线。</p>
      </>,
      <>
        <p>Reach is limited by small people: if the P5 woman can reach it, so can the big people. Place it for the P50 man, and half of men and most women have to stretch.</p>
        <p>Clearances work the other way round and are sized for big people: the space under a desk, the headroom. So a layout is checked at both ends, and the next step does that for sight.</p>
      </>,
    ),
    task: {
      label: t("把旋钮挪到只有男性 P95 够得着的地方，再切到女性 P5 看看", "Move the knob where only the P95 man reaches it, then switch to the P5 woman"),
      done: (s) => s.moved && s.persons.includes("f5") && s.person === "f5" && reachOf("f5", s.occ).status === "bad" && reachOf("m95", s.occ).status !== "bad",
    },
  },
  {
    title: t("两头都要检查", "Check both ends"),
    label: t("两头检查", "Both ends"),
    say: t(
      "视线要两头都查。两个人各自调好座椅，眼高差了将近 30 厘米。只照顾小个子的屏幕，大个子得低头看。找一个两人都舒服的位置；找不到，就做成可升降的。",
      "Check sight at both ends. Seated in chairs set for each, their eyes are almost 30 cm apart in height. A screen set for the small woman has the big man bending his head. Find a place that suits both; if there isn't one, make it adjustable.",
    ),
    // The big man sits down on 「大个子得低头看」; the screen moves on 「找一个两人都舒服的位置」.
    show: ({ c, at }) => {
      at(0.46, () => c.setPerson("m95", false))
      at(0.66, () => c.moveTo("screen", PLACED.both, 1100))
    },
    params: ({ s, c }) => {
      const failing = (["f5", "m95"] as Person[]).filter((p) => !screenGood(p, s))
      return (
        <div className="mt-2">
          <PersonSwitch s={s} c={c} only={["f5", "m95"]} />
          <ScreenHeight s={s} c={c} />
          {failing.map((p) => {
            const problem = screenProblem(p, s.screen)
            return (
              <Hint key={p} tone="warning">
                {PERSON_NAME[p]}
                {t("：", ": ")}
                {problem ? SCREEN_PROBLEM[problem] : STATUS_NAME[screenView(p, s.screen).status]}
                {t("。", ".")}
              </Hint>
            )
          })}
          {failing.length === 0 && <Hint>{t("两个人看屏幕都舒适。", "The screen is comfortable for both.")}</Hint>}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>布局要对一群人都成立。可达按女性 P5 定，大个子自然也够得到；视线两头都要看，这里眼高差了将近 30 cm，能让两人都舒适的屏幕高度只剩窄窄一段。</p>
        <p>实在找不到一个对两头都成立的位置，就是该做成可调的时候：可升降的显示器支架、可调的座椅。</p>
      </>,
      <>
        <p>
          A layout has to work for a whole range of people. Size reach to the P5 woman and the big people reach it too; but check sight at both ends: here the eyes are almost 30 cm apart in height, and the
          screen heights that suit both are a narrow band.
        </p>
        <p>If there's no single place that works for both ends, that's when to make it adjustable: a height-adjustable monitor arm, an adjustable seat.</p>
      </>,
    ),
    task: {
      label: t("自己调屏幕高度，找出对女性 P5 和男性 P95 都舒适的那一段", "Set the screen height yourself and find the band that suits both the P5 woman and the P95 man"),
      done: (s) => s.moved && screenGood("f5", s) && screenGood("m95", s) && freqOk("f5", s.freq) && occOk("f5", s.occ),
    },
  },
]

/** 思路卡: the order to check a layout in, how to ask an agent for this console, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定用户是谁，选这群人的人体数据；坐姿模型的座面按腘窝高度调好",
      "准备两头：女性第 5 百分位和男性第 95 百分位",
      "从眼睛画水平线和正常视线（水平以下约 15°），标出最舒服的区域（正常视线上下 15°）",
      "放显示屏：中心在水平视线以下 15–20°、离眼 50–100 cm，顶边不高于眼睛",
      "从肘和肩画出正常作业区和最大可达区，按女性第 5 百分位",
      "常用控制件放进正常区，偶尔用的不超出最大区",
      "换男性第 95 百分位再查视线；一个位置照顾不了两头，就做成可调",
    ],
    prompt:
      "做一个坐姿操作台的布局检查模型，在侧视的 XZ 平面里看：Z 朝上，地面是 XY，人朝 +X 坐。放两组人体参照点，座面按各自的腘窝高度调好，高度都从地面量：女性第 5 百分位，眼高 1047、肩高 867，上臂长 283，前臂加手长 401，手臂长 661；男性第 95 百分位，眼高 1330、肩高 1124，上臂长 364，前臂加手长 519，手臂长 850。上臂自然下垂，肘点在肩点正下方一个上臂长处。眼点、肩点的前后位置做成参数，按实际座椅填。操作台上放三件东西：一块宽 530、高 310 的显示屏，正面对着眼睛；一个常用按键；一个偶尔用的旋钮。要求：显示屏中心对两个人都在水平视线以下 0–30°、离眼 500–1000 mm，尽量落在 15–20°，顶边不高于眼睛；常用按键离女性第 5 百分位的肘不超过 401；旋钮离她的肩不超过 661。三件东西的位置都做成参数。建完对两个人分别量视线角、眼睛到屏幕中心的距离、按键到肘和旋钮到肩的距离；一个屏幕位置满足不了两个人，就把支架做成可升降，给出两个人各自的高度。",
    check: [
      "显示屏中心在不在水平视线以下：正常视线在水平以下约 15°，放得比眼睛高，要一直抬头",
      "视线角和距离是不是对两个人分别量的：两头坐好后眼高差将近 30 cm，只查一个人不够",
      "常用按键在不在前臂绕肘的正常作业区：放到手臂伸直才够到的地方不对；防误碰靠护罩、行程或确认，不靠放远",
      "可达用的是不是女性第 5 百分位：按男性第 50 百分位放，一半的人要伸长胳膊",
      "找不到两头都成立的位置时，有没有做成可调（升降支架、可调座椅），而不是只照顾中间的人",
      "人体数据是不是用户那群人的：ANSUR II 是美国陆军的数据，给中国用户换成 GB/T 10000-2023 里对应的值",
    ],
  },
  {
    order: [
      "First decide who the users are and pick that population's body data; seat the mannequin with the seat at popliteal height",
      "Set up both ends: the 5th-percentile woman and the 95th-percentile man",
      "From the eye, draw the horizontal and the normal line of sight (about 15° below), and mark the optimum zone (15° either side of it)",
      "Place the screen: center 15–20° below horizontal eye level, 50–100 cm away, top no higher than the eyes",
      "From the elbow and shoulder, draw the normal working area and the maximum reach, for the 5th-percentile woman",
      "Put frequent controls in the normal area, and keep occasional ones within the maximum",
      "Check sight again with the 95th-percentile man; when one position can't suit both ends, make it adjustable",
    ],
    prompt:
      "Build a layout check for a seated console, seen in side view on the XZ plane: Z up, the floor on XY, the person facing +X. Put in two sets of body reference points, each with the seat at that person's popliteal height, heights measured from the floor: the 5th-percentile woman, eye 1047, shoulder 867, upper arm 283, forearm–hand 401, arm 661; the 95th-percentile man, eye 1330, shoulder 1124, upper arm 364, forearm–hand 519, arm 850. The upper arm hangs naturally, so the elbow point is one upper-arm length straight below the shoulder point. Make the fore–aft positions of the eye and shoulder points parameters, to fill in from the real seat. On the console go three things: a screen 530 wide and 310 tall, facing the eyes; a frequently used button; an occasionally used knob. Requirements: the screen center 0–30° below horizontal eye level and 500–1000 mm from the eye for both people, ideally 15–20° below, with its top no higher than the eyes; the button within 401 of the 5th-percentile woman's elbow; the knob within 661 of her shoulder. Make the positions of all three parameters. When you're done, measure for each person the sight angle, the eye-to-screen-center distance, the button-to-elbow and knob-to-shoulder distances; if no single screen position suits both people, make the stand height-adjustable and give the height for each.",
    check: [
      "Is the screen center below horizontal eye level? The normal line of sight is about 15° below; above the eyes, people keep their heads tilted back",
      "Were the sight angle and distance measured for each person? Seated, the two ends' eyes are almost 30 cm apart in height: one person isn't enough",
      "Is the frequent control in the normal area of the forearm about the elbow? Where only the straight arm reaches is wrong; guard against accidental presses with covers, travel or confirmation, not distance",
      "Was reach checked with the 5th-percentile woman? Placed for the 50th-percentile man, half of people stretch",
      "Where no position works for both ends, was it made adjustable (a height-adjustable arm, an adjustable seat), rather than suiting only the people in the middle?",
      "Is the body data the users' population? ANSUR II is U.S. Army data; for Chinese users, use the matching values in GB/T 10000-2023",
    ],
  },
)

const lesson: LessonDef<ReachState, ReachVisionScene> = {
  id: "reach-vision",
  codes: ["6.2.4"],
  title: t("视线与可达范围", "Sight lines and reach"),
  create: (v, emit) => new ReachVisionScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "正常视线在水平以下约 15°，只转眼睛时上下 15° 以内最舒服；显示屏中心放在视线下 15–20°、50–100 cm",
      "常用控制件放在前臂绕肘的正常作业区，偶尔用的不超出手臂伸直的最大可达区",
      "可达按小个子定，视线两头都检查；一个位置满足不了所有人时，做成可调",
    ],
    [
      "The normal line of sight is about 15° below horizontal, and the 15° either side of it is most comfortable for the eyes alone; put a screen's center 15–20° below, 50–100 cm away",
      "Put frequent controls in the normal area of the forearm swung about the elbow, and keep occasional ones within the straight arm's maximum reach",
      "Size reach to small people and check sight lines at both ends; when no one position suits everyone, make it adjustable",
    ],
  ),
  next: {
    to: "/learn/teardown/toothbrush_handle",
    label: t("电动牙刷手柄拆解", "Electric toothbrush handle teardown"),
    text: t("看握持、按键位置和软胶包胶怎样落到一个真实的手柄上。", "See grip, button placement and a soft-touch overmold come together in a real handle."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex gap-2">
        <SceneChip>{PERSON_NAME[s.person]}</SceneChip>
        <SceneChip>{t("侧视 · 指南值", "Side view · guideline values")}</SceneChip>
      </div>
      {/* On a phone the panel would cover the figure: the sizes and verdicts are beside the sliders there. */}
      <div className="max-sm:hidden">
        <Panel s={s} />
      </div>
    </div>
  ),
}

export default lesson
