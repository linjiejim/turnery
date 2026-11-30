import type { Idea } from "@/components/play/idea-card"
import { byLocale } from "@/lib/i18n"

/**
 * 思路卡 for the teardowns (by model id): the order the part is built in, how to ask an agent for it,
 * what to check in what comes back (docs/specs/2026-11-30-lesson-playback.md). A teardown without one
 * ends at its last step. The interactive lessons keep theirs in their LessonDef.
 */
export const TEARDOWN_IDEAS: Record<string, Idea> = {
  mug: byLocale<Idea>(
    {
      order: [
        "前视基准面上画杯身的半截面（杯高 96，杯口 Ø84，杯底 Ø72），绕中心线旋转出实心的杯身",
        "先给杯底外边倒 R9，再抽壳：壁厚 3.5，打开顶面。这样内底自然是同心的圆角",
        "杯口内外两条边倒 R1.2",
        "画把手路径（外伸 30、跨度 54）和椭圆截面（半轴 5.5×9），扫掠出把手并合并到杯身",
        "最后倒把手根部 R2：它用的是合并以后才有的交线",
      ],
      prompt:
        "建一个马克杯，Z 朝上：在前视基准面上画杯身半截面，杯高 96，杯口外径 84，杯底外径 72，绕 Z 轴旋转 360°。然后按这个顺序：杯底外边圆角 R9；抽壳，壁厚 3.5，去掉顶面；杯口内外边圆角 R1.2；在前视基准面上画把手路径（外伸 30，上下跨度 54，两端伸进杯壁），截面是半轴 5.5×9 的椭圆，扫掠并和杯身合并；最后在把手和杯身的交线上倒 R2。尺寸都做成参数。",
      check: [
        "剖开量壁厚和杯底厚，是不是 3.5；内底是同心圆角，不是尖角",
        "杯底圆角要明显大于壁厚：两个都是 5 时抽壳会失败，比壁厚小时内角变尖",
        "把手和杯身是一个实体，不是两个叠在一起；根部圆角在合并之后",
        "改壁厚或杯底圆角再重建一次：失败时 agent 有没有说清是哪一步、为什么",
      ],
    },
    {
      order: [
        "Sketch half the body's section on the Front plane (96 tall, Ø84 rim, Ø72 base) and revolve it into a solid body",
        "Fillet the outer base edge R9 first, then shell it: 3.5 walls, top face open. The inside of the base then gets a concentric fillet of its own",
        "Fillet the rim's inner and outer edges R1.2",
        "Sketch the handle's path (30 out, 54 span) and an elliptical section (5.5×9 semi-axes), sweep the handle and merge it into the body",
        "Fillet the handle's roots R2 last: they use the edges that only exist after the merge",
      ],
      prompt:
        "Build a mug, Z up: on the Front plane, sketch half the body's section, 96 tall, 84 outside diameter at the rim, 72 at the base, and revolve it 360° about Z. Then, in this order: fillet the outer base edge R9; shell it with 3.5 walls, removing the top face; fillet the rim's inner and outer edges R1.2; on the Front plane, sketch the handle's path (30 out, 54 top to bottom, both ends reaching into the wall) and sweep an ellipse with 5.5×9 semi-axes along it, merged with the body; finally fillet where the handle meets the body R2. Make every size a parameter.",
      check: [
        "Section it and measure the wall and base: 3.5? Is the inside of the base a concentric fillet, not a sharp corner?",
        "The base fillet must be clearly larger than the wall: at 5 and 5 the shell fails, and below the wall the inside corner goes sharp",
        "Handle and body are one solid, not two overlapping; the root fillet comes after the merge",
        "Change the wall or the base fillet and rebuild: if it fails, does the agent say which step and why?",
      ],
    },
  ),
}
