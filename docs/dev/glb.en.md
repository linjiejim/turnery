# GLB export and assembly animations

[简体中文](glb.md) · English

`export` with `glb` writes a part or an assembly as one binary glTF 2.0 file, for animating and rendering in Blender, three.js and the like. Besides the model it holds the explode and the assembly steps the window worked out. The code is in [`app/src/studio/glb.ts`](../../app/src/studio/glb.ts).

```bash
turnery export pen.turnery-asm.json out/pen.glb
```

In the window it is Export → “Export GLB…”; over MCP, `export` with `format: "glb"`.

## What is in the file

- **Nodes**: one per part, named and ordered as in a STEP, with no hierarchy. Every part is where it sits when put together; a node's origin is the middle of the part's box, so that is what it turns about in Blender.
- **Coordinates**: glTF's convention, metres with Y up. The model's (x, y, z) in millimetres is written as (x, z, −y) ÷ 1000. Blender turns it back to Z up on import.
- **Meshes**: the ones the window shows, within 0.05 mm of the real surface, with normals from the exact surface. Parts with a great many faces, such as real threads, are coarser.
- **Materials**: colors follow the window's rule: what is set on the part, else the STEP file's color for each face, else white for your own parts, metal silver for standard parts and gray for bought-in ones. Parts with the same color and finish share a material, so one change in Blender changes them all. The finish `metal` is metallic 1, `clear` is opacity 0.4.
- **Left out**: animation clips, textures, reference bodies (what `import` reads in by default), and what is hidden or moved only in the window.

## The data for an animation

It is in glTF's `extras`. Blender makes them custom properties of the objects and the scene by default; three.js puts them in `userData`. Displacements are `[x, y, z]` from where the part sits, in metres along glTF's axes: add them to the node's `translation` as they are.

| Where | Field | Meaning |
| --- | --- | --- |
| Node | `explode` | Its displacement at 100 % explode, the same as in the window. Times 0–1, it gives any state in between. Not there when there is only one part |
| Node | `step` | The step of the assembly timeline it goes in at, from 1 |
| Node | `enter` | Where it comes in from in that step: from this displacement, in a straight line to where it sits. Step 1 is the main body and has none |
| Node | `component` | The id of the component that placed it |
| Node | `hidden` | It is set `hidden` in the assembly. It is exported all the same, but isn't in the timeline and has no `step` |
| Scene | `steps` | Each step: `step`, `name` (what its parts' names share), `count` (how many go in) and `nodes` (node indices). `clear: false` means no straight way in misses every other part, and `enter` is the one that runs into the least |

Only assemblies have `step`, `enter` and `steps`; the assembly timeline's own planner works them out ([`studio.md`](studio.md), “装配时间线”).

The way a part explodes comes from its `mates`. Parts placed only with `at` have none, so each leaves through the side of the biggest part it is nearest to, often all the same way. For a clearer exploded view, give the parts mates, or write `explode` on the component (e.g. `"-Y"`).

## In Blender

File → Import → glTF 2.0, then run this in the Scripting workspace: it puts the assembly together step by step, then pulls it apart. Blender turns the parts' positions but not the displacements in custom properties, so the script turns those itself.

```python
import bpy
from mathutils import Vector

STEP, MOVE = 36, 24  # frames per step, and how many of them move

parts = [o for o in bpy.context.scene.objects if "explode" in o and not o.get("hidden")]
home = {o: o.location.copy() for o in parts}  # just imported: where they sit when put together

def shift(o, name):  # glTF's Y up → Blender's Z up
    x, y, z = o.get(name, (0, 0, 0))
    return Vector((x, -z, y))

def key(o, frame, location):
    o.location = location
    o.keyframe_insert("location", frame=frame)

for o in parts:
    start = 1 + STEP * (o.get("step", 1) - 1)
    key(o, start, home[o] + shift(o, "enter"))
    key(o, start + MOVE, home[o])
    for frame, hide in ((0, start > 1), (start, False)):  # not there before its turn
        o.hide_viewport = o.hide_render = hide
        o.keyframe_insert("hide_viewport", frame=frame)
        o.keyframe_insert("hide_render", frame=frame)

built = 1 + STEP * max(o.get("step", 1) for o in parts)
for o in parts:
    key(o, built, home[o])
    key(o, built + 2 * MOVE, home[o] + shift(o, "explode"))
bpy.context.scene.frame_end = built + 3 * MOVE
```
