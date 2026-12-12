# Renault FT push-along kit

English · [简体中文](README.zh-CN.md)

![Assembled model from the front right, showing the large idler and raised tail](guide/assembled.jpg)

The model measures **178.3 × 81.5 × 99.0 mm** including hardware. Each track comes off the bed as one loop of 30 captive links. Turn either loop by hand or push the model slowly on a flat, grippy mat. The turret rests on a circular seat, turns through 360° and lifts straight off. Its short nose detail is solid, closed and integral to the shell. The tail and hatch are fixed. This display model has no power, payload or firing function.

**Start with the three-link coupon and the fit gauges.** The geometry and slicer checks below are digital. There has been no physical test print. First-layer spread, stringing, shrinkage, rolling resistance and wear from repeated assembly still need a shop trial.

## Parts and print orientation

In the [main assembly](renault-ft.turnery-asm.json), +X points forward, +Y to the left and +Z up. All 3MFs are oriented for printing. Dimensions are in millimetres. The kit takes 18 individual parts and two intact loops, excluding test pieces. Repeat each file as indicated.

| Part | Qty | 3MF and size | Bed face and support |
| --- | ---: | --- | --- |
| [Joint coupon](parts/link.turnery.json) | 1 | [Three links, 39 × 21.5 × 14](print/coupon.3mf) | Links 29, 30 and 01, pins upright, support off |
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

## Free the test joints first

1. Use dry, rigid PLA and a clean bed. The [slicing settings](print/slicing.ini) use a 0.4 nozzle, 0.20 layers including the first, 0.45 nominal extrusion width, three classic perimeters, 15% infill, 0.15 elephant foot compensation and 0.025 slice gap closing radius. These settings are for analysis. Use machine, temperature and speed settings suited to your printer and filament. Enable snug supports at 45° for the hull and turret.
2. Keep the coupon and each loop as one object. Disable splitting, rearranging shells, gap merging, supports and brims. Check for daylight between parts on the first layer, both tapered shoulders and the last layer. Let the bed cool and lift the piece evenly. Remove strings. Hold adjacent tread bars and rock gently towards the inside of the curve, then return to straight. Work up to 36° per joint. Avoid pulling along the pin or bending backwards.
3. With the posts of both gauges pointing up, turn the upper gauge 180° in plane. All three bosses on the lower plate should pass through the matching holes and withdraw freely. If they bind, check first-layer spread and flow, deburr the holes, then adjust the relevant clearance in small steps and retest.
4. Print the full loops as two separate jobs. Free every joint, including the seam from 30 to 01. If a joint is fused or the socket lips have distorted, solve that on the coupon before applying more force.

![Orange pin on link 30 captured in the teal socket on link 01, beside the rear sprocket](guide/mesh.jpg)

The orange pin measures Ø4.6 at both ends and Ø6.5 at its waist. The teal socket narrows to Ø5.6 at each end. Each ramp changes radius by 0.95 over a height of 1.6. Both narrow ends trap the waist. The opening at each end spans about 4.23, less than the pin diameter. The web swings in the opening. Both sides of the joint grow directly from the bed, without buried support or separate pins.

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
| `air` | 0.50 | Radial print clearance. Try 0.45–0.55 on the coupon |
| `mesh` | 0.55 | Extra radius in a sprocket pocket relative to the knuckle |
| `run` / `seat` | 0.30 / 0.35 | Radial clearances at the journals and the turret pilot. The gauge follows both |
| `phase` | 0 | Move from 0 to 1 to preview one pitch on both sides. Reset before export. The printed tracks are independent |
| `yaw` / `spread` | 0 / 0 | Turret angle in degrees and disassembly progress. Steps of 0.2 lift the turret and remove the nuts, pull the ties, separate the modules, withdraw the carriers and slide the loops clear |

The supplied 3MFs use the defaults. Rebuild and export mating parts together after an edit. Export the track subassembly alone as STL to obtain a ZIP of 30 positioned parts. From this folder run `python3 verify/pack_track.py track.zip loop.stl` to produce one STL with 30 separate shells. Preserve millimetres and the relative positions. Orient the individual parts as shown above.

## Digital checks

- Both Chinese and English packages were imported with `open_package`. Rebuilding with pitch 11.3, wheel clearance 0.35, joint clearance 0.55, phase 0.5 and turret angle 93°, then setting `spread=1`, changed the idler diameter from 39.63 to 40.08 mm. Reading back all 10 print files yielded 41 watertight, consistently wound shells with positive volume.
- The assembled check covered all 3,321 pairs of 82 bodies using bounding boxes and triangle collision tests. The two tracks travelled in opposite directions for 30 pitches at 16 intervals per pitch, including both endpoints for 481 poses. At least five rear pockets registered at every pose. The largest pin offset at a transition was 0.060 mm. Across 16 phases of a pitch, the minimum link gap was 0.384 mm. Gaps to the sprocket, idler and road wheels were 0.548, 0.346 and 0.301 mm. With the track held still, all 64 probes of the sprocket in 0.1° steps to either side first touched a flank at 2.6–2.7°.
- The turret was sampled every degree from 0° to 360°. Its seated contact was checked separately, then lifted 0.01 mm for the rotation test to exclude coplanar faces. The reversible removal path was checked every 0.01 of `spread`. No unintended intersection appeared in those samples. Threads are simplified. The tests omit friction, deformation, slack and off-axis assembly.

![Actual extrusion paths at the closing seam, viewed across the wide waist and along the pin](guide/paths.png)

PrusaSlicer 2.9.7 generated G-code for all 10 files. A shows the closing seam at Z = 7.00 mm. B follows the dashed line through all 70 layers. Each extrusion was buffered by half its reported width plus 0.003 mm for arc approximation. The loop retained 30 separate islands on every layer. The minimum planned gaps were 0.482 mm within a layer and 0.364 mm between projections of adjacent layers. The coupon had three islands and gaps of 0.482 and 0.365 mm. A physical print can still fuse.

Reproduce the path check with the [PrusaSlicer CLI](https://github.com/prusa3d/PrusaSlicer) and Python 3 with NumPy and Shapely 2. Use this G-code for analysis only.

```sh
prusa-slicer --load print/slicing.ini --export-gcode --output track.gcode print/track.3mf
prusa-slicer --load print/slicing.ini --export-gcode --output coupon.gcode print/coupon.3mf
python3 verify/toolpaths.py track.gcode coupon.gcode
```

## Visual references

![Raised tail, crossed braces and rear deck ribs](guide/rear.jpg)

The main reference is the [Musée de l’Armée Renault FT in Paris](https://www.musee-armee.fr/magazine/focus-sur-le-char-renault-ft.html), with its tapered turret, domed cap, rising upper run and open tail. Compare the [front](https://commons.wikimedia.org/wiki/File:Renault_FT_tank_at_the_Mus%C3%A9e_de_l%27Arm%C3%A9e_at_Les_Invalides.jpg), [side](https://commons.wikimedia.org/wiki/File:0_Char_Renault_FT_-_Mus%C3%A9e_de_l%27arm%C3%A9e_%C3%A0_Paris_1.JPG), [front quarter](https://commons.wikimedia.org/wiki/File:0_Char_Renault_FT_-_Mus%C3%A9e_de_l%27arm%C3%A9e_%C3%A0_Paris_2.JPG), [rear from above](https://commons.wikimedia.org/wiki/File:Renault-FT-17-IMG_1140.jpg) and [rear quarter](https://commons.wikimedia.org/wiki/File:Renault-FT-17-IMG_1141.jpg). The [early example at The Tank Museum](https://tankmuseum.org/tank-nuts/tank-collection/renault-ft-17/) and the [Saumur exhibit](https://commons.wikimedia.org/wiki/File:Renault_FT_17,_Mus%C3%A9e_des_Blind%C3%A9s_foto_4.jpg) informed the panelled idler and hatch outline. Proportions are visual estimates. Wheel count, treads and joints were designed for this desktop kit. No reference photos or third-party geometry are included.
