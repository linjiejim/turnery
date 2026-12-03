# Writing a teardown model

[简体中文](models.md) · English

The geometry on the teardown pages isn't drawn by hand: build123d code in `models/` computes it in the OpenCascade kernel. The baker (`models/turnerybake`) exports the part's state after every feature as GLB, and marks each face as **new** in this step, **modified**, or **unchanged**.

## Setup

```bash
python3 -m venv .venv
.venv/bin/pip install -r models/requirements.txt    # build123d 0.13 (with OCP)
cd app && npm run bake                              # every model
cd models && ../.venv/bin/python -m turnerybake mug      # bake just one
```

The output goes to `app/public/models/<id>/`: `manifest.json` and one `<variant>.glb` per parameter set, plus the overall index `app/public/models/index.json`.

## Part models

Files go in `models/parts/<id>.py`; see `parts/mug.py`. A module defines two things:

```python
MODEL = PartModel(
    id="mug", title="马克杯", subtitle="旋转 · 圆角 · 抽壳 · 扫掠", level="入门",
    teaches=["…"],
    params=[
        Param("H", "杯高", "mm", 96, feature="sk1"),                    # fixed value, read-only on the panel
        Param("t", "壁厚", "mm", 3.5, [2.5, 3.5, 5, 7], feature="shell1"),  # parameter sandbox: every value is baked
    ],
    features=[Feature("sk1", "sketch", "草图1", "杯身半截面", why="…", summary="H{H}", view=(0, -1, 0)), …],
    failures={"shell1": "这一步失败时给学习者看的解释"},
)

def build(p, r):
    # @step sk1
    with BuildSketch(Plane.XZ) as body:
        ...
    r.sketch("sk1", body.sketch, Plane.XZ, size=150, plane_name="前视基准面", dims=[Dim(...)])

    # @step rev1
    cup = revolve(body.sketch, Axis.Z)
    r.solid("rev1", cup)
    ...
```

The models are written in Chinese, so their text is too: here the mug (马克杯), its subtitle (revolve · fillet · shell · sweep) and level (入门, beginner), its height (杯高) and wall thickness (壁厚), the half cross-section sketch of the body (杯身半截面) on the front datum plane (前视基准面), and in `failures` a placeholder for “the explanation learners see when this step fails”.

Rules:

- **Write `# @step <id>` before each feature.** The code between two markers (minus the recording calls that start with `r.` and lines that end in `# hide`) becomes this step's 「代码」 (“Code”) tab on the website, so keep it short and readable on its own.
- **Call `r.solid(id, shape)` (a solid feature) or `r.sketch(id, ...)` (a sketch: the geometry doesn't change; it only draws the sketch, the datum plane and the dimensions) once after each feature**, in the same order as `features`.
- `r.check(id, ok, message)` catches cases where the kernel raises no error but the result is wrong, e.g. the volume barely changes after a shell, or a sweep intersects itself.
- Every combination of `Param.values` is baked. For the parameter sandbox, open just 1–2 parameters with 3–4 values each.
- **Failure is content**: some combinations fail at some feature, and that is kept on purpose. Give that feature a good `failures` explanation. The GLB of a failed combination keeps the steps before the failure.
- `Feature.summary` can be a template (`"R{rb}"`) or a function (`lambda p: f"分度圆 {p['m'] * p['z']:g}"`, where 分度圆 is the pitch circle), for derived dimensions.
- `Feature.view` is the step's key view (the direction from the target to the camera, Z up); `focus` can aim the camera at a detail.

Coordinate convention: Z up, millimeters, origin at the center of the bottom face. The top datum plane is `Plane.XY`, the front datum plane `Plane.XZ`, the right datum plane `Plane.YZ`.

## Assembly models

Files go in `models/assemblies/<id>.py`; see `assemblies/enclosure.py` and `hinge_box.py`. `MODEL = AssemblyModel(...)` lists the parts (name, quantity, material, process, display material, explode offset, assembly order, note), and `build()` returns `{part id: shape in place}`.

- Explode offsets follow the real direction of disassembly, and the assembly order is the reverse of the disassembly order.
- A part can link to its own feature-tree teardown with `model="<part model id>"`.
- A part that keeps a degree of freedom gets a `motion` (rotation about an axis is supported for now), and the page shows a slider for it.

## Narration and English

- Teardowns have narration too: one clip per feature's `why` in a part, and per part's `note` in an assembly. After changing the text and baking again, run `python3 scripts/voice/build.py teardown <id>` in `app/` (and `--lang en teardown <id>` when the English in `teardown-text.ts` changes); `src/tests/unit/voice.test.ts` checks that every clip matches. It needs the maintainer's MiniMax key, which external contributors don't: on pull requests from forks CI only warns, and a maintainer rebuilds it before merging.
- The English pages' text is in `app/src/content/en/teardown-text.ts`: features' titles, whys, summaries, parameter labels and failure explanations, and an assembly's part names and notes. New baked text needs its English there; `src/tests/unit/i18n-teardowns.test.ts` checks it against every baked model.

## How a face's state is decided

`turnerybake/classify.py` decides it geometrically: it projects sample points on each face of this step onto the underlying surfaces of the previous step's faces.

- On the same surface, with the same area and center: unchanged.
- On the same surface, but trimmed or extended: modified.
- Neither: new.

In the kernel spike, this disagreed with OCCT's own operation history on only 1 of 1,694 faces. Note OCCT's semantics: after a shell, the ring of faces at the cup's rim counts as “the modified top face”, and a union creates no new faces.
