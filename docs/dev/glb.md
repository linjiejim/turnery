# GLB 导出和装配动画

简体中文 · [English](glb.en.md)

`export` 的 `glb` 把零件或装配写成一个二进制 glTF 2.0 文件，给 Blender、three.js 这类软件做动画和渲染。除了模型，里面还有窗口算好的爆炸位移和装配步骤。代码在 [`app/src/studio/glb.ts`](../../app/src/studio/glb.ts)。

```bash
turnery export pen.turnery-asm.json out/pen.glb
```

窗口里是导出 →「导出 GLB…」，MCP 是 `export` 带 `format: "glb"`。

## 文件里有什么

- **节点**：一个零件一个节点，名字和顺序同 STEP，没有层级。零件都在装好的位置；节点原点在零件外框的中心，在 Blender 里旋转时绕着它转。
- **坐标**：glTF 的约定，单位米、Y 朝上。模型里的 (x, y, z) 毫米写成 (x, z, −y) ÷ 1000。Blender 导入时会转回 Z 朝上。
- **网格**：窗口显示的那一份，离真实曲面不超过 0.05 mm，法线取自精确曲面。真实螺纹这类面很多的零件粗一些。
- **材质**：颜色按窗口的规则：零件上设的优先，其次是 STEP 文件给每个面的颜色，都没有时自己的零件是白、标准件是金属银灰、外购件是灰。颜色和质感相同的零件共用一个材质，在 Blender 里改一次全都变。质感 `metal` 是金属度 1，`clear` 是不透明度 0.4。
- **没有的**：动画片段、贴图、参考体（`import` 缺省读进来的那种）、窗口里临时的隐藏和移动。

## 动画用的数据

写在 glTF 的 `extras` 里。Blender 导入时缺省变成物体和场景的自定义属性，three.js 放进 `userData`。位移都是 `[x, y, z]`，相对装好的位置，单位米，用 glTF 的坐标轴，直接和节点的 `translation` 相加。

| 在哪 | 字段 | 意思 |
| --- | --- | --- |
| 节点 | `explode` | 爆炸到 100% 时的位移，同窗口里的爆炸。乘 0–1 就是中间的任意状态。只有一个零件时没有 |
| 节点 | `step` | 装配时间线的第几步装，从 1 开始 |
| 节点 | `enter` | 在那一步从哪里飞进来：从这个位移沿直线回到装好的位置。第 1 步是主体，没有 |
| 节点 | `component` | 放它的 component 的 id |
| 节点 | `hidden` | 在装配里设了 `hidden`。它照样导出，但不在时间线里，没有 `step` |
| 场景 | `steps` | 每一步：`step`、`name`（几个零件共同的名字）、`count`（装几件）、`nodes`（节点序号）。`clear: false` 表示没有一条直线能不碰别的零件装进来，`enter` 是碰得最少的那条 |

`step`、`enter` 和 `steps` 只有装配才有，由装配时间线的同一套规划算出（[`studio.md`](studio.md)「装配时间线」）。

爆炸方向来自贴合（`mates`）。只用 `at` 摆放的零件没有贴合，都从最大那件离它最近的一侧出去，常常挤在同一个方向。想让爆炸图好看，给零件写贴合，或者在 component 上写 `explode`（例如 `"-Y"`）。

## 在 Blender 里用

文件 → 导入 → glTF 2.0，再到脚本工作区运行下面这段：先一步一步装起来，再整个炸开。Blender 会转零件的位置，但不会转自定义属性里的位移，所以脚本里要换一次坐标轴。

```python
import bpy
from mathutils import Vector

STEP, MOVE = 36, 24  # 每一步多少帧，其中多少帧在动

parts = [o for o in bpy.context.scene.objects if "explode" in o and not o.get("hidden")]
home = {o: o.location.copy() for o in parts}  # 刚导入时都在装好的位置

def shift(o, name):  # glTF 的 Y 朝上 → Blender 的 Z 朝上
    x, y, z = o.get(name, (0, 0, 0))
    return Vector((x, -z, y))

def key(o, frame, location):
    o.location = location
    o.keyframe_insert("location", frame=frame)

for o in parts:
    start = 1 + STEP * (o.get("step", 1) - 1)
    key(o, start, home[o] + shift(o, "enter"))
    key(o, start + MOVE, home[o])
    for frame, hide in ((0, start > 1), (start, False)):  # 轮到它之前不出现
        o.hide_viewport = o.hide_render = hide
        o.keyframe_insert("hide_viewport", frame=frame)
        o.keyframe_insert("hide_render", frame=frame)

built = 1 + STEP * max(o.get("step", 1) for o in parts)
for o in parts:
    key(o, built, home[o])
    key(o, built + 2 * MOVE, home[o] + shift(o, "explode"))
bpy.context.scene.frame_end = built + 3 * MOVE
```
