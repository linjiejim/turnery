# Renault FT push-along kit

English · [简体中文](README.zh-CN.md)

![Assembled model from the front right, showing the large idler and raised tail](guide/assembled.jpg)

The model measures **178.3 × 81.5 × 99.0 mm** including hardware. Each track comes off the bed as one loop of 30 captive links. Turn either loop by hand or push the model slowly on a flat, grippy mat. The turret rests on a circular seat, turns through 360° and lifts straight off. Its short nose detail is solid, closed and integral to the shell. The tail and hatch are fixed. This display model has no power, payload or firing function.

**Print the [B coupon](print/coupon.3mf) and fit gauges first. Check free rotation and retention before committing to a loop.** The geometry and slicer checks below are digital. There has been no physical test print. First-layer spread, stringing, shrinkage, rolling resistance and wear from repeated assembly still need a shop trial.

## Parts and print orientation

In the [main assembly](renault-ft.turnery-asm.json), +X points forward, +Y to the left and +Z up. All 3MFs are oriented for printing. Dimensions are in millimetres. The kit takes 18 individual parts and two intact loops, excluding test pieces. Repeat each file as indicated.

| Part | Qty | 3MF and size | Bed face and support |
| --- | ---: | --- | --- |
| [Joint coupons](parts/link.turnery.json) | 1 each | [A](print/coupon-a.3mf) · [B default](print/coupon.3mf) · [C](print/coupon-c.3mf), about 39 × 22 × 14 | Three links each, pins upright, no support or brim |
| [Fit gauge](parts/gauge.turnery.json) | 2 | [44 × 42 × 9](print/gauge.3mf) | Flat face down, support off |
| [Complete loop](track.turnery-asm.json) | 2 | [154.4 × 61.9 × 14 each](print/track.3mf) | On its side, pins upright, no support or brim |
| [Left carrier](parts/carrier-left.turnery.json) | 1 | [110.3 × 43.7 × 19.4](print/carrier-left.3mf) | Outside down, posts up, support off |
| [Right carrier](parts/carrier-right.turnery.json) | 1 | [110.3 × 43.7 × 19.4](print/carrier-right.3mf) | Outside down, posts up, support off |
| [Rear sprocket](parts/sprocket.turnery.json) | 2 | [28.3 × 29.3 × 14.6](print/sprocket.3mf) | Flat back down, support off |
| [Front idler](parts/idler.turnery.json) | 2 | [Ø39.63 × 14.6](print/idler.3mf) | Panelled side up, support off |
| [Road wheel](parts/roller.turnery.json) | 10 | [Ø12.5 × 14.6](print/roller.3mf) | Groove up, support off |
| [Hull and tail](parts/hull.turnery.json) | 1 | [165 × 37 × 64.8](print/hull.3mf) | Sole down, support the tail, cross braces and local overhangs. Clear the transverse bores |
| [Turret](parts/turret.turnery.json) | 1 | [54.2 × 38 × 32.1](print/turret.3mf) | Ring down, support the solid projection and shallow underside pocket. Clean both before assembly |

Add **two M3 × 80 mm button head socket screws** (length under the head, ISO 7380-1), **two M3 hex nuts** (ISO 4032, 2.4 thick, 5.5 across flats), a 2 mm hex key and a 5.5 mm socket. The screws clamp the stationary hollow journals across a 75.8 mm stack and project about 1.8 mm past the nuts. Wheels on opposite sides turn independently.

## Test three links before printing a loop

**Print [B](print/coupon.3mf) first.** All three coupons contain links 29, 30 and 01, including a 36° bend and the closing joint. Only the socket wrap changes. The opening stays centred at 162°. Pin diameters are 4.60 at the ends and 6.50 at the waist. Matching bores are 5.60 and 7.50. Keep the 0.50 mm radial clearance for all trials.

![End sections cut from the three coupons, web at 36°, axial stops and sliced dimensions for B](guide/retention.png)

| Three-link coupon | Wrap | End throat W | Waist throat | Web to lip at 36° | Sliced Δ at Z = 2 | Minimum sliced gap, same / adjacent layers |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [A control](print/coupon-a.3mf) | 262° | 4.226 | 5.660 | 0.582 | +0.190 | 0.482 / 0.365 |
| **[B default](print/coupon.3mf)** | **270°** | **3.960** | **5.303** | **0.411** | **+0.445** | **0.476 / 0.363** |
| [C narrow](print/coupon-c.3mf) | 274° | 3.819 | 5.115 | 0.323 | +0.594 | 0.384 / 0.364 |

Solid outlines show full bend, dashed outlines show the straight position. Both throat widths come from 3MF sections. **Δ is the estimated inscribed pin diameter minus the throat width in the extrusion paths.** Measure running clearance separately. The loop uses B for 8° more wrap than A and 0.088 mm more room for the web than C. Label and keep the prints separate for comparison.

1. Use dry, rigid PLA and a clean bed. The [slicing settings](print/slicing.ini) use a 0.4 nozzle, 0.20 layers including the first, 0.45 nominal line width, three classic perimeters, 15% infill, 0.15 elephant foot compensation and 0.025 slice gap closing radius. Keep printer and filament settings identical across trials. Use snug supports at 45° for the hull and turret.
2. Keep each coupon or loop as one object, pins upright. Disable splitting, rearrangement, gap merging, supports and brims. Check for daylight on the first layer, both shoulders and the last layer. Cool the bed, lift evenly and remove strings. Hold adjacent treads and rock gently in the direction of the bend to free each joint. Avoid reverse bends and prying the lips apart.
3. **Check both joints.** Cycle each unloaded from straight to 36° and back ten times. At straight and bent positions, gently twist side to side, nudge the pin axially, then tug along the track and shake lightly. Each pin must stay inside both lips and end stops. Check for whitening or cracks and confirm free rotation again. Reject any binding, jump past a lip or separation.
4. Try C if B moves freely but sheds a pin. Compare A if B catches at full bend. Check first layer, flow and stringing if parts fuse. **Stop at the coupons unless both joints pass motion and retention.** Also stack the two gauges posts up with the upper one rotated 180° in plane. All three bosses should enter and withdraw together.
5. Only then print the loops in two separate jobs. The supplied `track.3mf` uses B. For A or C, change `wrap`, rebuild and export a fresh loop as described below, then recheck its paths. Free each joint including the 30–01 seam.

![Orange pin on link 30 captured in the teal socket on link 01, beside the rear sprocket](guide/mesh.jpg)

### Escape paths

- **Through the opening.** At Z = 2 and 12 mm, the concentric inscribed pin diameter in the 3MF is about 4.599 mm, larger than all three throats. At Z = 7 mm, the waist measures about 6.498 mm and exceeds all three waist throats. This retains rigid, parallel pins. Rounded extrusion corners widen the opening. At Z = 2 mm, the reconstructed B throat spans about 4.132 mm and the pin measures 4.577 mm. With 0.15 mm elephant foot compensation the first layer alone has no positive margin (B Δ = −0.267 mm). Layers 2–70 each have positive Δ. This cannot predict pull-out force.
- **Out of either end.** Each taper rises 0.95 radially over 1.60 axially. The waist overhangs the end bore by 0.45 per side. The theoretical centred axial travel is about 0.842 mm each way. Moving a whole loop within its 0.60 mm per-side guides leaves relative alignment unchanged. Offsetting adjacent links by ±0.60 mm and testing every degree from 0 to 36° gave a minimum 3D mesh gap of about 0.120 mm for each variant. Opposite shifts bring the shoulders into contact before a relative offset of 1.20 mm.
- **Bend and eccentricity.** At 0°, 18° and 36°, with centre offsets of 0 and 0.060 mm, both directions of axial travel gave first mesh contact within 0.734–0.837 mm. At axial shifts of 0 and ±0.60 mm, move the pin centre to the lip line along rays spaced 2° apart within ±50° of the opening bisector. All 459 positions per variant intersected the socket. The rigid tests omit lip flex, delamination and skew from twisting. Check those on the physical coupons.

## Assembly and track replacement

![Exploded view of turret, hull, wheel sets, removable loops, carriers and ties](guide/exploded.jpg)

1. Point each carrier’s shorter arm towards the small rear wheel and its longer arm towards the front. Lay the outside flat with the seven journals up. Slide each wheel onto its journal with the detailed face down. Check that each wheel spins freely.
2. Place the large arc around the front idler with the straight lower run towards the sole. Match the round backs of the joints to the rear pockets. Slide the entire loop axially over the wheels, turning the sprocket a little until the loop settles behind the guides. It should need no stretching. Turn the same print over for the opposite side.
3. Seat the right carrier’s hollow posts on the hull pads. Feed both screws from the right. Support the other wheel set as you align the left carrier with the screws and press it home. A soft pad helps keep the wheels in place when turning the assembly over. Tighten alternately just until the posts seat. Allow 0.30 at each wheel end and 0.60 on either side of the loop. Turn each track separately for one lap.
4. Lower the turret recess over the Ø16 pilot and check a full turn. Carry the model by the hull, keeping the loose turret and the tail free of load.
5. To change a loop, lift off the turret and support both sides. Remove the nuts on the left and pull both ties out to the right. Slide the wheel sets off axially, lay them outside down and lift the loop off the wheels. Alternatively, hold the wheels, withdraw the carrier first and slide the loop off as shown in the exploded view. Reverse the sequence to reassemble.

## Editing in Turnery

Open the assembly with the [shared parameters](kit.params.json), [track subassembly](track.turnery-asm.json) and parts folder in their original relative locations. The share package holds the 11 model files referenced by the kit. The gauge, print files, illustrations and verification scripts are in this directory.

| Parameter | Default | Effect |
| --- | ---: | --- |
| `pitch` | 11.2 | Try 11.3. There are nine links per straight, seven around the front and five around the rear. Each pitch radius is the pitch divided by twice the sine of half the angular step. Tilting both arcs about 4° keeps the straight runs equal |
| `wrap` | 270° | Socket wrap. Use 262° for A, 270° for B or 274° for C. The bisector and radial gap stay fixed |
| `air` | 0.50 | Hold at 0.50 when comparing wraps. Try 0.45–0.55 only in a separate clearance trial |
| `mesh` | 0.55 | Extra radius in a sprocket pocket relative to the knuckle |
| `run` / `seat` | 0.30 / 0.35 | Radial clearances at the journals and the turret pilot. The gauge follows both |
| `phase` | 0 | Move from 0 to 1 to preview one pitch on both sides. Reset before export. The printed tracks are independent |
| `yaw` / `spread` | 0 / 0 | Turret angle in degrees and disassembly progress. Steps of 0.2 lift the turret and remove the nuts, pull the ties, separate the modules, withdraw the carriers and slide the loops clear |

The supplied 3MFs use the defaults except for coupons A and C. Rebuild and export mating parts together after an edit. Export the track subassembly alone as STL to obtain a ZIP of 30 positioned parts. From this folder run `python3 verify/pack_track.py track.zip loop.stl` to produce one STL with 30 separate shells. Preserve millimetres and the relative positions. Orient the individual parts as shown above.

## Digital checks

- Both Chinese and English packages were imported with `open_package`. Rebuilding with 274° wrap, pitch 11.3, wheel clearance 0.35, joint clearance 0.55, phase 0.5 and turret angle 93°, then setting `spread=1`, changed the idler diameter from 39.63 to 40.08 mm. Reading back all 12 print files yielded 47 watertight, consistently wound shells with positive volume.
- The assembled check covered all 3,321 pairs of 82 bodies using bounding boxes and triangle collision tests. The two tracks travelled in opposite directions for 30 pitches at 16 intervals per pitch, including both endpoints for 481 poses. At least five rear pockets registered at every pose. The largest pin offset at a transition was 0.060 mm. Across 16 phases of a pitch, the minimum link gap was 0.383 mm. Gaps to the sprocket, idler and road wheels were 0.548, 0.346 and 0.301 mm. With the track held still, all 64 probes of the sprocket in 0.1° steps to either side first touched a flank at 2.6–2.7°.
- The turret was sampled every degree from 0° to 360°. Its seated contact was checked separately, then lifted 0.01 mm for the rotation test to exclude coplanar faces. The reversible removal path was checked every 0.01 of `spread`. No unintended intersection appeared in those samples. Threads are simplified. The tests omit friction, deformation, slack and off-axis assembly.

![Actual extrusion paths at the closing seam, viewed across the wide waist and along the pin](guide/paths.png)

PrusaSlicer 2.9.7 generated G-code for all 12 files. A shows the closing seam at Z = 7.00 mm. B follows the dashed line through all 70 layers. Each extrusion was buffered by half its reported width plus 0.003 mm for arc approximation. The loop retained 30 separate islands on every layer. The minimum planned gaps were 0.474 mm within a layer and 0.363 mm between projections of adjacent layers. All three coupons retained three islands on every layer. Their gaps are listed above. A physical print can still fuse.

Reproduce the path check with the [PrusaSlicer CLI](https://github.com/prusa3d/PrusaSlicer) and Python 3 with NumPy and Shapely 2. Leave the coupons centred and oriented as supplied on the 200 × 200 mm bed. Run `python3 verify/retention.py` alone to check just the 3MF sections. Use this G-code for analysis only.

```sh
for part in track coupon-a coupon coupon-c
do
  prusa-slicer --load print/slicing.ini --export-gcode --output "$part.gcode" "print/$part.3mf"
done
python3 verify/toolpaths.py track.gcode coupon.gcode coupon-a.gcode coupon-c.gcode
python3 verify/retention.py .
```

## Visual references

![Raised tail, crossed braces and rear deck ribs](guide/rear.jpg)

The main reference is the [Musée de l’Armée Renault FT in Paris](https://www.musee-armee.fr/magazine/focus-sur-le-char-renault-ft.html), with its tapered turret, domed cap, rising upper run and open tail. Compare the [front](https://commons.wikimedia.org/wiki/File:Renault_FT_tank_at_the_Mus%C3%A9e_de_l%27Arm%C3%A9e_at_Les_Invalides.jpg), [side](https://commons.wikimedia.org/wiki/File:0_Char_Renault_FT_-_Mus%C3%A9e_de_l%27arm%C3%A9e_%C3%A0_Paris_1.JPG), [front quarter](https://commons.wikimedia.org/wiki/File:0_Char_Renault_FT_-_Mus%C3%A9e_de_l%27arm%C3%A9e_%C3%A0_Paris_2.JPG), [rear from above](https://commons.wikimedia.org/wiki/File:Renault-FT-17-IMG_1140.jpg) and [rear quarter](https://commons.wikimedia.org/wiki/File:Renault-FT-17-IMG_1141.jpg). The [early example at The Tank Museum](https://tankmuseum.org/tank-nuts/tank-collection/renault-ft-17/) and the [Saumur exhibit](https://commons.wikimedia.org/wiki/File:Renault_FT_17,_Mus%C3%A9e_des_Blind%C3%A9s_foto_4.jpg) informed the panelled idler and hatch outline. Proportions are visual estimates. Wheel count, treads and joints were designed for this desktop kit. No reference photos or third-party geometry are included.
