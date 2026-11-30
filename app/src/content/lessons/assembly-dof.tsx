import { TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { AssemblyScene, armYaw, BASE, clash, derive, DOFS, SINK_MIN, type AsmState } from "./assembly-dof.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 2.1.2 · 2.1.3 · 2.1.4 「零件的 6 个自由度与配合」: a free part's 6 degrees of freedom, then concentric,
 * coincident and angle mates taking them away one at a time, a parallel mate too many, and a lock
 * against mates when the base changes.
 *
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step adds its mate and moves the
 * arm along what is left, and each has a failure that is drawn: no part fixed (the base drifts), the arm
 * slid down the axis into the base, the coincident mate the wrong way round (the arm upside down in the
 * base), angle and parallel fighting over one rotation, and a lock left behind when the hole moves.
 */

function Choice<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{label}</span>
      <Segmented size="sm" value={value} onValueChange={onChange} options={options} aria-label={label} />
    </div>
  )
}

function AngleSlider({ s, c }: { s: AsmState; c: AssemblyScene }) {
  return <ParamSlider className="mt-2 px-0" label={t("角度1", "Angle1")} unit="°" value={s.angle} min={0} max={180} step={5} onChange={(v) => c.setAngle(v)} />
}

const STEPS: StepDef<AsmState, AssemblyScene>[] = [
  {
    title: t("自由的零件有 6 个自由度", "A free part has 6 degrees of freedom"),
    label: t("自由度", "DOF"),
    say: t(
      "自由的零件，能沿 X、Y、Z 移动，也能绕这三根轴转动，一共 6 个自由度。装配里要先固定一个零件当参照，这里是底座。一个都不固定，整个装配就能整体飘走。",
      "A free part can move along X, Y and Z, and turn about each of those axes: 6 degrees of freedom. So an assembly fixes one part first as its reference, here the base. Fix none, and the whole assembly can drift away as one.",
    ),
    // 「沿 X、Y、Z 移动」 at about 8%, 「绕这三根轴转动」 at about 26%, 「一个都不固定」 at about 78%: the base lets go, then is fixed again.
    show: ({ c, at }) => {
      at(0.07, () => c.wiggle(["tx", "ty", "tz"]))
      at(0.25, () => c.wiggle(["rx", "ry", "rz"]))
      at(0.77, () => c.setBaseFixed(false))
      at(0.95, () => c.setBaseFixed(true))
    },
    params: ({ s, c }) => (
      <>
        <Choice
          label={t("底座", "Base")}
          value={s.baseFixed ? "fixed" : "free"}
          onChange={(v) => c.setBaseFixed(v === "fixed")}
          options={[
            { value: "fixed", label: t("固定", "Fixed") },
            { value: "free", label: t("不固定", "Not fixed") },
          ]}
        />
        {!s.baseFixed && (
          <Hint tone="warning">
            {t(
              "没有固定的零件：底座自己也有 6 个自由度。配合只管零件之间的关系，就算全加上，整个装配作为一个整体还剩 6 个，可以整体平移、转动，没有参照。",
              "No part is fixed: the base has 6 degrees of freedom of its own. Mates only relate parts to each other, so even with all of them added the assembly as a whole keeps 6: it can move and turn as one, with nothing to refer to.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>3 个移动加 3 个转动，是一个刚体在空间里全部的运动方式。配合做的事，就是一个一个把它们去掉。</p>
        <p>摆臂上每个箭头是一个还在的自由度：直箭头是移动，圆弧箭头是转动。</p>
      </>,
      <>
        <p>Three translations and three rotations are every way a rigid body can move in space. What mates do is take them away, one at a time.</p>
        <p>Each arrow on the arm is a degree of freedom it still has: straight arrows are translations, curved ones rotations.</p>
      </>,
    ),
    task: {
      label: t("想自己试：拖两个不同的箭头，一个移动、一个转动", "If you like: drag two different arrows, one translation and one rotation"),
      done: (s) => s.used.some((d) => d[0] === "t") && s.used.some((d) => d[0] === "r"),
    },
    note: t(
      "SOLIDWORKS 里第一个放进装配体的零件默认「固定」，树里名字前有 (f)；Fusion 叫「固定」（Ground）；Onshape 也叫「固定」（Fix）。",
      "In SOLIDWORKS, the first part you place in an assembly is fixed by default, with (f) in front of its name in the tree. Fusion calls this Ground, and Onshape calls it Fix.",
    ),
    noteTitle: t("各软件", "Across packages"),
  },
  {
    title: t("同心：轴对轴", "Concentric: axis to axis"),
    label: t("同心", "Concentric"),
    say: t(
      "「同心」让销的轴线和孔的轴线重合。摆臂不能横着走，也不能歪，去掉了 4 个自由度；还能沿轴滑、绕轴转。配合不管碰撞，滑过了头，摆臂就穿进底座里。",
      "Concentric puts the pin's axis on the hole's axis. The arm can't shift sideways or tilt, which takes away 4; it can still slide along the axis and turn about it. Mates don't check for collisions: slide too far, and the arm goes into the base.",
    ),
    // 「同心」 at the start; 「沿轴滑、绕轴转」 at about 56%; 「滑过了头」 at about 80%: down into the base and back.
    show: ({ c, at }) => {
      at(0.03, () => c.addConcentric())
      at(0.55, () => c.wiggle(["tz", "rz"], 700))
      at(0.79, () => c.dip())
    },
    params: ({ s, c }) => {
      const sunk = clash(s) === "sunk"
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("摆臂底面高度 Z", "Arm bottom face Z")}
            value={Math.round(s.pos[2])}
            min={SINK_MIN}
            max={60}
            onChange={(v) => c.setHeight(v)}
            hint={t(`底座顶面在 Z = ${BASE.h}。`, `The base's top face is at Z = ${BASE.h}.`)}
          />
          {sunk && (
            <Hint tone="warning">
              {t(
                `干涉：摆臂底面低于底座顶面，两个零件重叠了 ${Math.round(BASE.h - s.pos[2])} mm。同心只要求两条轴线重合，不管零件撞没撞上；下一步的「重合」才把它托在顶面上。`,
                `Interference: the arm's bottom is below the base's top, and the parts overlap by ${Math.round(BASE.h - s.pos[2])} mm. Concentric only asks the two axes to line up, not whether the parts collide; the coincident mate in the next step is what holds it on the top face.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>配合描述的是两个零件之间的几何关系，不是零件的具体位置。</p>
        <p>两条轴线重合，横向的两个移动和两种歪斜就没了；沿轴滑、绕轴转都不改变轴线的位置，所以还在。</p>
        <p>配合也不检查零件撞没撞上：销比孔粗，同心照样加得上。这类问题要看两个零件有没有重叠的体积，也就是检查干涉。</p>
      </>,
      <>
        <p>A mate describes a geometric relationship between two parts, not where a part is.</p>
        <p>With the two axes on one line, the two sideways translations and the two tilts are gone; sliding along the axis and turning about it don't move the axis, so they remain.</p>
        <p>
          Nor do mates check whether parts collide: a pin thicker than its hole takes a concentric mate all the same. To catch that, look for volume the two parts share, which is
          what an interference check does.
        </p>
      </>,
    ),
    task: { label: t("想自己试：沿 Z 拖一下蓝色直箭头", "If you like: drag the straight blue arrow along Z"), done: (s) => s.concentric && s.slid },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("只加一个同心配合，摆臂还剩几个自由度？", "With just one concentric mate, how many degrees of freedom does the arm have left?")}
          options={byLocale(
            ["0 个，已经装好了", "1 个，只能转", "2 个，能沿轴滑，也能绕轴转", "4 个"],
            ["0: it's fully assembled", "1: it can only rotate", "2: it can slide along the axis and rotate about it", "4"],
          )}
          answer={2}
          explain={t(
            "两条轴线重合，就不能横向移动、也不能歪斜，去掉了 4 个；但沿着轴滑动和绕着轴转动都还在。",
            "With the two axes coinciding, the arm can't move sideways and can't tilt, which takes away 4. But sliding along the axis and rotating about it are both still there.",
          )}
          onReveal={() => c.addConcentric()}
        />
        {s.concentric && (
          <Hint>
            {t(
              "剩下的两个箭头就是剩下的自由度。拖蓝色直箭头，摆臂只会沿轴上下滑。",
              "The two arrows left are the degrees of freedom left. Drag the straight blue arrow, and the arm only slides up and down along the axis.",
            )}
          </Hint>
        )}
      </>
    ),
  },
  {
    title: t("重合：面贴面", "Coincident: face to face"),
    label: t("重合", "Coincident"),
    say: t(
      "再加「重合」，摆臂底面贴住底座顶面。沿轴滑动没了，只剩绕销转动，这就是铰链。面贴面有两个朝向，选反了，摆臂就翻过来，压进底座里。",
      "Add coincident: the arm's bottom face sits on the base's top face. Sliding along the axis is gone and only turning about the pin is left: a hinge. Face to face solves two ways round; pick the wrong one, and the arm flips over into the base.",
    ),
    // 「重合」 at the start; 「只剩绕销转动」 at about 38%; 「选反了」 at about 74%: flipped over, then back.
    show: ({ c, at }) => {
      at(0.04, () => c.addCoincident())
      at(0.37, () => c.wiggle(["rz"], 1600, 1.8))
      at(0.73, () => c.flipTo(true))
      at(0.92, () => c.flipTo(false))
    },
    params: ({ s, c }) => (
      <>
        <Choice
          label={t("重合方向", "Alignment")}
          value={s.flipped ? "same" : "facing"}
          onChange={(v) => c.setFlip(v === "same")}
          options={[
            { value: "facing", label: t("面对面", "Face to face") },
            { value: "same", label: t("朝同一边", "Same way") },
          ]}
        />
        <ParamSlider className="mt-2 px-0" label={t("绕销转角", "Turn about the pin")} unit="°" value={Math.round(armYaw(s))} min={-180} max={180} step={5} onChange={(v) => c.setYaw(v)} />
        {clash(s) === "flipped" && (
          <Hint tone="warning">
            {t(
              "方向反了：两个面法向朝同一边，摆臂翻了个面，整块压进底座。这也满足「重合」，配合照样解得出来，不报错；只能看图，或者检查干涉。",
              "Wrong way round: the two faces' normals point the same way, so the arm is turned over and sunk into the base. That satisfies coincident too, so the mate solves without an error; only looking, or an interference check, catches it.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>面贴面本来能去掉 3 个自由度：1 个移动、2 个转动。其中两个转动已经被同心去掉了，重叠的部分不重复计算，所以这次只新去掉沿 Z 的滑动。</p>
        <p>两个平面重合有两种摆法：法向相反，是面对面贴着；法向相同，是朝同一边。哪一种都算「重合」，装好以后要看一眼零件有没有翻过来。</p>
      </>,
      <>
        <p>
          Face to face can take away 3 degrees of freedom: 1 translation and 2 rotations. The concentric mate has already removed those two rotations, and what they share isn't counted
          twice, so the only new one removed is sliding along Z.
        </p>
        <p>
          Two coincident planes can sit two ways: normals opposite, face to face; or normals the same, facing the same way. Both count as coincident, so once it's assembled, check
          that no part has been turned over.
        </p>
      </>,
    ),
    task: {
      label: t("想自己试：拖转动箭头，让摆臂转过 45° 以上", "If you like: drag the rotation arrow to turn the arm through 45° or more"),
      done: (s) => s.coincident && s.turned >= 45,
    },
    extra: ({ s }) =>
      s.coincident ? (
        <Hint>
          {t(
            `怎么拖它都只会绕销转：剩下的运动必须满足所有配合。转过 ${Math.round(s.turned)}°。`,
            `However you drag it, it only turns about the pin: whatever motion is left has to satisfy every mate. Turned through ${Math.round(s.turned)}°.`,
          )}
        </Hint>
      ) : null,
    note: t(
      "Fusion 用「联接」一次给出运动类型：旋转联接（Revolute）就等于这里的同心加重合。Onshape 的配合也按运动类型分，比如 Revolute。SOLIDWORKS 是一个个加基本配合，也有现成的「铰链」配合。",
      "Fusion uses a joint to set the type of motion in one go: a Revolute joint equals the concentric plus coincident here. Onshape's mates are also sorted by type of motion, such as Revolute. SOLIDWORKS adds basic mates one at a time, and it also has a ready-made Hinge mate.",
    ),
    noteTitle: t("各软件", "Across packages"),
  },
  {
    title: t("锁住最后一个自由度", "Locking the last degree of freedom"),
    label: t("角度", "Angle"),
    say: t(
      "要它停在某个角度，再加「角度」配合，摆臂侧面和底座前面成 40°。自由度变成 0，完全定义，箭头都没了。改这个角度，摆臂就跟着转，机构的驱动就是这么改出来的。",
      "To hold it at an angle, add an angle mate: the arm's side face at 40° to the base's front face. The degrees of freedom drop to 0, fully defined, and the arrows are gone. Change that angle and the arm turns with it: that's how a mechanism is driven.",
    ),
    // 「角度」 at about 17%; 「改这个角度」 at about 68%: driven to 95° and back.
    show: ({ c, at }) => {
      at(0.16, () => c.addAngle())
      at(0.67, () => c.angleTo(95))
      at(0.86, () => c.angleTo(40))
    },
    params: ({ s, c }) => <AngleSlider s={s} c={c} />,
    body: byLocale(
      <>
        <p>角度配合管的是绕销转动，也就是铰链剩下的那一个自由度。</p>
        <p>它的数值和尺寸一样可以改。做机构仿真时，让这个数随时间变化，摆臂就动起来了。</p>
        <p>完全定义只说明零件动不了，不说明它定得对，下一步就是反例。</p>
      </>,
      <>
        <p>The angle mate holds the turn about the pin: the one degree of freedom the hinge had left.</p>
        <p>Its value can be changed like a dimension. In a motion simulation, let that number change over time, and the arm moves.</p>
        <p>Fully defined only says the part can't move, not that it's held the right way; the next step is a counterexample.</p>
      </>,
    ),
    task: { label: t("想自己试：改一下角度，看摆臂跟着转", "If you like: change the angle and watch the arm follow"), done: (s) => s.angleMate && s.drove },
  },
  {
    title: t("多一个配合，反而出错", "One mate too many breaks it"),
    label: t("过定义", "Over-defined"),
    say: t(
      "完全定义了还加配合，只会和已有的抢同一个自由度。加一条「平行」，它要 0°，角度配合要 40°，互相冲突，这叫过定义。两个数碰巧一致叫冗余，现在不报错，一改角度就冲突。",
      "Add a mate once it's fully defined, and it only competes with one already there. Add parallel: it wants 0°, the angle mate wants 40°, they conflict, and that's over-defined. When the two happen to agree it's redundant: no error now, but change the angle and they conflict.",
    ),
    // 「平行」 at about 33%; 「碰巧一致」 at about 72%: the angle goes to 0°; 「一改角度」 at about 90%: to 30°.
    show: ({ c, at }) => {
      at(0.32, () => c.setParallel(true))
      at(0.71, () => c.angleTo(0, 700))
      at(0.89, () => c.angleTo(30, 600))
    },
    params: ({ s, c }) => {
      const d = derive(s)
      return (
        <>
          <Choice
            label={t("平行1", "Parallel1")}
            value={s.parallel ? "on" : "off"}
            onChange={(v) => c.setParallel(v === "on")}
            options={[
              { value: "on", label: t("加上", "Added") },
              { value: "off", label: t("删掉", "Deleted") },
            ]}
          />
          <AngleSlider s={s} c={c} />
          {d.conflict && (
            <Hint tone="warning">
              {t(
                `过定义：角度1 要 ${s.angle}°，平行1 要 0°，两者不可能同时满足。虚影是平行配合想要的位置。SOLIDWORKS 会把冲突的配合标红并提示过定义。`,
                `Over-defined: Angle1 wants ${s.angle}° and Parallel1 wants 0°, and both can't be satisfied at once. The ghost shows where the parallel mate wants the arm. SOLIDWORKS marks the conflicting mates in red and reports that the assembly is over-defined.`,
              )}
            </Hint>
          )}
          {d.redundant && (
            <Hint tone="warning">
              {t(
                "现在两个配合碰巧一致，看起来没事，但它们是冗余的：有的软件直接报过定义，有的能解但留下隐患，下次把角度改成 30°，马上冲突。",
                "Right now the two mates happen to agree, so it looks fine, but they're redundant: some packages report over-defined straight away, and others solve it but leave a trap. The next time you change the angle to 30°, they conflict at once.",
              )}
            </Hint>
          )}
          {!s.parallel && (
            <Hint>
              {t(
                "删掉多余的配合，问题就没了：角度随便改，都只有一个配合在管绕销转动。",
                "Delete the extra mate and the problem is gone: change the angle as you like, only one mate holds the turn about the pin.",
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>平行和角度配合管的都是绕销转动。零件已经完全定义，多出来的配合没有自由度可去，只能和已有的配合抢。</p>
        <p>完全定义只是状态，正确定义才是目标（SOLIDWORKS 官方博客）。</p>
      </>,
      <>
        <p>Parallel and the angle mate both hold the turn about the pin. Once the part is fully defined, an extra mate has no degree of freedom left to take, so it competes with one already there.</p>
        <p>Fully defined is only a state; correctly defined is the goal (from the official SOLIDWORKS blog).</p>
      </>,
    ),
    task: { label: t("想自己试：把多余的平行配合删掉，再改角度", "If you like: delete the extra parallel mate, then change the angle"), done: (s) => s.deletedParallel },
    note: t(
      "所以不要因为零件「还能动」就继续堆配合。先想清楚它应该怎么动，用最少的配合表达这个运动。",
      "So don't keep piling on mates just because a part “can still move”. First work out how it should move, then express that motion with as few mates as possible.",
    ),
    noteTitle: t("习惯", "Good habit"),
  },
  {
    title: t("锁定，还是配合", "Lock, or mates"),
    label: t("设计意图", "Design intent"),
    say: t(
      "配合记下的是关系：底座的孔挪了，摆臂就跟着孔走。换成「锁定」，一次去掉全部 6 个，只记住两个零件的相对位置。孔再挪，摆臂留在原地，销就插进了底座。",
      "Mates record relationships: move the base's hole, and the arm follows it. Lock takes away all 6 at once, but only remembers where the two parts sit relative to each other. Move the hole again, and the arm stays put, its pin buried in the base.",
    ),
    // 「孔挪了」 at about 17%; 「换成锁定」 at about 34%; 「孔再挪」 at about 75%.
    show: ({ c, at }) => {
      at(0.16, () => c.holeTo(-8))
      at(0.34, () => c.setLock(true))
      at(0.74, () => c.holeTo(-36))
    },
    params: ({ s, c }) => (
      <>
        <Choice
          label={t("摆臂怎么定住", "How the arm is held")}
          value={s.lock ? "lock" : "mates"}
          onChange={(v) => c.setLock(v === "lock")}
          options={[
            { value: "mates", label: t("三个配合", "Three mates") },
            { value: "lock", label: t("锁定", "Lock") },
          ]}
        />
        <ParamSlider className="mt-2 px-0" label={t("底座 · 孔位 X", "Base · hole X")} value={s.holeX} min={-40} max={0} onChange={(v) => c.setHoleX(v)} />
        {clash(s) === "offHole" && (
          <Hint tone="warning">
            {t(
              "锁定只记住摆臂和底座的相对位置，不知道销应该在孔里。孔挪走了，摆臂还在原地，销插进了底座的实体。换回「三个配合」，摆臂会回到孔上。",
              "A lock only remembers where the arm sits relative to the base; it doesn't know the pin belongs in the hole. The hole has moved, the arm hasn't, and the pin is buried in the base. Switch back to three mates, and the arm goes back to the hole.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>同心引用的是孔的圆柱面，重合引用的是底座顶面。底座一改，这些面跟着变，摆臂就跟着走：配合里存的是设计意图。</p>
        <p>锁定适合暂时钉住、不关心关系的零件；要跟着别的零件走的，用配合。</p>
      </>,
      <>
        <p>Concentric references the hole's cylindrical face, and coincident the base's top face. Change the base, and those faces change with it, and the arm follows: mates carry the design intent.</p>
        <p>A lock suits a part you just want pinned for now, whose relationship you don't care about; anything that should follow another part gets mates.</p>
      </>,
    ),
    task: { label: t("想自己试：锁定时挪一下孔，再换回「三个配合」", "If you like: move the hole while locked, then switch back to three mates"), done: (s) => s.relinked },
    note: t(
      "只想把零件整个钉死、不关心关系时，可以用 SOLIDWORKS 的「锁定」配合或 Fusion 的「刚性」联接，一次去掉全部 6 个。但这样就没有设计意图了：改了底座，它不会跟着走。",
      "When you just want to pin a part down and don't care about the relationship, a SOLIDWORKS Lock mate or a Fusion Rigid joint takes away all 6 at once. But then there's no design intent: change the base, and the part won't follow.",
    ),
    noteTitle: t("锁定", "Lock"),
  },
]

/** 思路卡: the order, how to ask an agent for this hinge, what to check in what comes back (the old quiz's misconceptions included). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先固定一个零件当参照：底座",
      "想清楚摆臂该怎么动：绕销转，停在 40°",
      "同心：销的轴线对孔的轴线，剩沿轴滑和绕轴转",
      "重合：摆臂底面贴底座顶面，面对面；只剩绕销转，就是铰链",
      "角度：摆臂侧面和底座前面成 40°，完全定义；不再加管同一个转动的配合",
      "用配合，不用锁定：底座改了，摆臂才会跟着走",
    ],
    prompt:
      "做一个两个零件的铰链装配，Z 朝上。底座：100 × 70 × 16 的板，底面在 XY 上，关于原点对称；顶面打一个 Ø12 的通孔，圆心在 X = −25、Y = 0。摆臂：宽 16、厚 8 的长条，两端是半圆头，两个圆心相距 70；一端圆心正下方伸出一根 Ø11.2、长 14 的销。装配：底座固定；摆臂用三个配合装上：同心，销的轴线对孔的轴线；重合，摆臂底面贴底座顶面，面对面，摆臂在底座上方；角度，摆臂侧面和底座前面（−Y 那一面）成 40°，做成参数 A。不要用锁定或刚性连接，也不要再加别的配合。装好后告诉我摆臂还剩几个自由度、有没有过定义或冗余，检查两个零件有没有干涉；再把 A 改成 90，确认摆臂跟着转。",
    check: [
      "让它报自由度：只有同心时剩 2 个（沿轴滑、绕轴转），加上重合剩 1 个（铰链），再加角度是 0。别只看截图",
      "配合有没有多：同心 + 重合 + 角度正好。多一个平行之类管同一个转动的配合，数值碰巧一致时不报错，改个角度就过定义",
      "重合的方向：摆臂应该在底座上面。方向反了，摆臂翻过来压进底座，配合不会报错，要看图、查干涉",
      "销和孔：同心只管轴线，不管粗细。销 Ø11.2 比孔 Ø12 小才放得进；销比孔粗，同心也照样加得上",
      "有没有用锁定代替配合：把孔改到 X = −15，摆臂应该跟着孔走；留在原地，就是锁死的",
      "底座是不是固定的：一个零件都不固定，整个装配能整体飘走",
    ],
  },
  {
    order: [
      "Fix one part first as the reference: the base",
      "Work out how the arm should move: turning about the pin, held at 40°",
      "Concentric: the pin's axis on the hole's axis, leaving a slide along it and a turn about it",
      "Coincident: the arm's bottom face on the base's top face, face to face; only the turn is left, a hinge",
      "Angle: the arm's side face at 40° to the base's front face, fully defined; no other mate on the same rotation",
      "Mates, not a lock: only then does the arm follow when the base changes",
    ],
    prompt:
      "Build a two-part hinge assembly, Z up. Base: a 100 × 70 × 16 plate, its bottom face on XY, symmetric about the origin, with an Ø12 through hole in the top centered at X = −25, Y = 0. Arm: a bar 16 wide and 8 thick with round ends whose centers are 70 apart, and a pin Ø11.2 and 14 long straight down from one end's center. Assembly: the base is fixed; the arm goes on with three mates: concentric, the pin's axis on the hole's axis; coincident, the arm's bottom face on the base's top face, face to face, the arm above the base; and angle, the arm's side face at 40° to the base's front face (the −Y side), as a parameter A. No lock or rigid joint, and no other mates. Once it's assembled, tell me how many degrees of freedom the arm has left and whether anything is over-defined or redundant, and check the two parts for interference; then set A to 90 and confirm the arm turns with it.",
    check: [
      "Have it report the degrees of freedom: 2 with concentric alone (slide along the axis, turn about it), 1 with coincident added (a hinge), 0 with the angle. Don't go by a screenshot",
      "Too many mates? Concentric + coincident + angle is exactly enough. An extra one on the same rotation, such as parallel, gives no error while the values agree, and is over-defined once the angle changes",
      "The coincident alignment: the arm should sit on top of the base. The wrong way round, the arm is flipped into the base and the mate reports nothing; look, and check for interference",
      "Pin and hole: concentric only lines up axes, not sizes. The Ø11.2 pin fits the Ø12 hole; a pin thicker than the hole would take the mate all the same",
      "A lock instead of mates? Move the hole to X = −15: the arm should follow it; if it stays put, it's locked",
      "Is the base fixed? With no part fixed, the whole assembly can drift as one",
    ],
  },
)

function DofPanel({ s }: { s: AsmState }) {
  const d = derive(s)
  const k = clash(s)
  const mates = [
    s.lock && { name: t("锁定1", "Lock1"), what: t("摆臂 ↔ 底座，6 个全锁", "arm ↔ base, all 6"), bad: k === "offHole" },
    s.concentric && { name: t("同心1", "Concentric1"), what: t("销轴 ↔ 孔轴", "pin axis ↔ hole axis") },
    s.coincident && {
      name: t("重合1", "Coincident1"),
      what: s.flipped ? t("摆臂底面 ↔ 底座顶面 · 同向", "arm bottom ↔ base top · same way") : t("摆臂底面 ↔ 底座顶面", "arm bottom ↔ base top"),
      bad: k === "flipped",
    },
    s.angleMate && { name: t("角度1", "Angle1"), what: `${s.angle}°`, bad: d.conflict },
    s.parallel && { name: t("平行1", "Parallel1"), what: t("摆臂侧面 ∥ 底座前面", "arm side ∥ base front"), bad: d.conflict, warn: d.redundant },
  ].filter(Boolean) as { name: string; what: string; bad?: boolean; warn?: boolean }[]
  const status = d.conflict ? t("过定义", "Over-defined") : d.free.length === 0 ? t("完全定义", "Fully defined") : t(`自由度 ${d.free.length}`, `${d.free.length} DOF`)
  return (
    <div className="pointer-events-none absolute left-3 top-3 w-60 space-y-2">
      <div className="flex flex-wrap gap-2">
        <SceneChip tone={d.free.length > 0 && !d.conflict ? "primary" : undefined} className={cn("w-fit", d.conflict && "text-destructive")}>
          {d.conflict && <TriangleAlert />}
          {t("摆臂", "Arm")} · {status}
        </SceneChip>
        {k && (
          <SceneChip className="w-fit text-destructive">
            <TriangleAlert />
            {t("与底座干涉", "Interferes with the base")}
          </SceneChip>
        )}
      </div>
      <div className="rounded-lg border bg-popover p-1.5 shadow-popover">
        <div className="grid grid-cols-3 gap-1">
          {DOFS.map((x) => {
            const free = d.free.includes(x.id)
            return (
              <span
                key={x.id}
                className={cn("rounded-sm px-1.5 py-0.5 text-center text-caption", free ? "bg-selected text-foreground" : "text-faint-foreground line-through")}
              >
                {x.name}
              </span>
            )
          })}
        </div>
        <div className="mt-1.5 border-t px-1 pt-1.5 text-caption text-faint-foreground">{t("配合", "Mates")}</div>
        {mates.length === 0 && <div className="px-1 pb-0.5 text-small text-muted-foreground">{t("还没有", "None yet")}</div>}
        {mates.map((m) => (
          <div key={m.name} className={cn("flex items-baseline gap-2 px-1 py-0.5 text-small", m.bad && "text-destructive", m.warn && "text-warning")}>
            <span className="shrink-0 font-medium">{m.name}</span>
            <span className={cn("truncate text-caption", !m.bad && !m.warn && "text-muted-foreground")}>{m.what}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const lesson: LessonDef<AsmState, AssemblyScene> = {
  id: "assembly-dof",
  codes: ["2.1.2", "2.1.3", "2.1.4"],
  title: t("零件的 6 个自由度与配合", "A part's 6 degrees of freedom, and mates"),
  create: (v, emit) => new AssemblyScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "自由的刚体有 6 个自由度：3 个移动、3 个转动；装配里要有一个零件固定",
      "每个配合去掉一些自由度：同心去掉 4 个，面重合去掉 3 个，重叠的部分不重复计算",
      "先想好零件该怎么动，用最少的配合表达它；冗余配合迟早变成过定义",
      "配合只管几何关系，不管碰撞和朝向：装好要看一眼、查干涉；用配合不用锁定，改了底座零件才跟着走",
    ],
    [
      "A free rigid body has 6 degrees of freedom: 3 translations and 3 rotations. An assembly needs one fixed part",
      "Each mate takes away some degrees of freedom: concentric takes 4, a coincident mate between faces takes 3, and what they share isn't counted twice",
      "Decide first how the part should move, and express that with as few mates as possible; redundant mates sooner or later become over-defined",
      "Mates only relate geometry; they don't check collisions or which way round a part is, so look and check for interference. Use mates, not a lock, so parts follow when the base changes",
    ],
  ),
  overlay: ({ s }) => <DofPanel s={s} />,
}

export default lesson
