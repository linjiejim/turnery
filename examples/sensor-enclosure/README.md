# Sensor enclosure

English · [简体中文](README.zh-CN.md)

![Two-piece enclosure](../../docs/media/enclosure.png)

A two-piece, 3D-printable enclosure built by a coding agent through Turnery's MCP tools: 15 tool calls from an empty file to a checked part, and 10 more for a follow-up about the seam. Everything in this folder was written by the agent; nothing was edited by hand.

## The request

The request was written in Chinese, so the feature names, the intents and the wording of the checks in the file are Chinese too. They are translated below.

> Build a sensor enclosure with turnery: 80×50×28, 2 mm walls, R6 corners. Split it into a base and a lid, held by four M3 countersunk screws into heat-set inserts in the base. USB-C opening in the front wall, five vent slots in the lid and "TURNERY" engraved on it. Check the dimensions and take a look when you are done.

The follow-up:

> Don't join the halves with a plain butt joint: make a lip, with clearance at the sides and the top, and a shadow line along the outside.

## What the agent produced

`enclosure.turnery.json` is the whole part: 16 named parameters, 23 features, 6 requirement checks.

| # | Feature | Tool | Why (the `intent` the agent wrote) |
| --- | --- | --- | --- |
| 1 | Solid block (实心外形) | `sketch` + `extrude` | One solid block first, so the two halves line up by construction |
| 2 | Top fillet (顶面圆角) | `fillet` | Round the lid's outer edge |
| 3 | Cavity (挖内腔) | `sketch` + `extrude` (cut) | Leave one wall thickness top and bottom |
| 4 | Screw posts (螺丝柱) | `sketch` + `extrude` (`until: "next"`) | Posts grow until they hit the ceiling, so they follow the height |
| 5 | Base and lid (分成底壳和上盖) | `split` | One cut at `zs`; posts and outline stay aligned |
| 6 | Insert holes (热熔螺母孔) | `hole` (`M3`, `fit: "insert"`) | Standard insert pocket, no table lookup |
| 7 | Countersunk screw holes (沉头螺钉孔) | `hole` (`M3`, `head: "csink"`) | Screw heads sit flush |
| 8 | USB-C opening (USB-C 开口) | `sketch` + `extrude` (cut) | Slot through the front wall |
| 9 | Vent slots ×5 (散热槽) | `extrude` (cut) + `linear_pattern` | Count and spacing stay editable |
| 10 | Lip (止口) | `sketch` + `extrude` (base) | A ring on the base's rim (0.85 wide, 1.5 tall) that goes into a groove in the lid: the halves can't shift, and the seam no longer shows straight through |
| 11 | Groove (止口槽) | `sketch` + `extrude` (cut, lid) | 0.15 at each side, 0.3 above the lip: the outer rims seat, not the lip |
| 12 | Shadow line (阴影线) | `chamfer` ×2 | 0.3 off each outer rim: a V-shaped line that hides a slight mismatch |
| 13 | Label (刻字) | `sketch` (text) + `extrude` (cut) | 0.4 mm deep label |

![The feature tree, step by step](../../docs/media/feature-tree-steps.png)

The checks are stored in the file and re-measured by the kernel on every rebuild:

```
✓ size     80×50×28 overall                     expected 80 × 50 × 28, measured 80 × 50 × 28
✓ inserts  M3 heat-set inserts in the corners   expected 4 × ⌀4, measured 4 × ⌀4
✓ screws   4 M3 countersunk holes in the lid    expected 4 × ⌀3.4, measured 4 × ⌀3.4
✓ seat     lid sits on the base, no gap         expected touching, measured contact (0 mm)
✓ wall     2 mm walls                           expected 2 mm, measured 2 mm
✓ lip      a lip at the seam, not a butt joint  expected base ↔ lid: structured joint, fit clearance ≥ 0.15 mm, axial tip relief;
                                                measured stepped / lip-and-groove, clearance 0.15 mm, relief 0.3 mm
```

`wall` measures the base's side wall: at the seam the lid makes room for the groove and keeps only a 0.85 mm skirt, on purpose. `inspect` (`what: "seams"`) on this seam:

```
✓ Base ↔ Lid: Stepped / lip-and-groove (plane Z=20, full 2D lateral lock, lateral clearance 0.15 mm, top relief 0.3 mm, … outer edge: shadow-line chamfer)
```

![Section through two screw posts: the lip sits in the lid's groove](../../docs/media/enclosure-section.png)

## Try it

Open the file in Turnery (“File → Open…” (文件 → 打开…), or `turnery open examples/sensor-enclosure/enclosure.turnery.json`), then:

- Drag `t` from 2 to 3 in the parameter panel. The cavity, posts, holes and lip follow; the `wall` check turns red because the request said 2. The lip step also flags a thin wall: the lip moved in with the wall and crowds the insert holes in the posts.
- Set `fit` to 0. The `lip` check turns red: no clearance at the sides of the lip, so the printed halves probably won't go together.
- Change `H` to 40. The posts were built "until next", so they grow with the box.
- Click the front wall, leave a note such as "make the USB-C opening a Micro-USB one, 8 wide and 3 high", and tell your agent to read the notes.
- Re-check without a window: `turnery check examples/sensor-enclosure/enclosure.turnery.json --no-app`
- Export: `turnery export examples/sensor-enclosure/enclosure.turnery.json out/enclosure.step` (or `.stl`, which gives one file per part in a zip).
