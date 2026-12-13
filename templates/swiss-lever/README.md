# Swiss lever desk watch

English · [简体中文](README.zh-CN.md)

Open [the editable assembly](swiss-lever.turnery-asm.json) with its [shared dimensions](watch.params.json) and [parts](parts) together. The double baton marks noon. Turn the exposed wheel at three o’clock to wind. The cutaway between seven and nine shows the balance, lever and escape wheel.

This is a bench prototype for testing a spring-driven movement. The 244 mm case has slotted lugs and six side windows. The watch head measures about 258.2 × 254 × 79.2 mm including the winder and fasteners. With the [adjustable bracelet](#fit-the-bracelet) closed the envelope is about 258.2 × 347.4 × 211.2 mm. It needs precision metal parts and a 256 mm print bed. No physical run, rate, reserve or wearable version has been demonstrated.

![Assembled movement](guide/assembly.png)

## Read the train

Viewed from the dial, positive angles run counterclockwise. The crown is a parallel-axis thumbwheel accessible at the edge. Wind clockwise. Its 40 teeth turn the 20-tooth arbor pinion counterclockwise. A spring click catches the 18-tooth ratchet on reversal. The arbor winds the inner end of the steel spring. With the arbor held, the outer end drives the drum counterclockwise.

| Driving wheel → driven pinion | Module, mm | Centres, mm | Z of lower face, mm | Output / input |
|---|---:|---:|---:|---:|
| Edge 40 → arbor 20 | 1.5 | 45 | 8 | −2 |
| Drum 60 → centre 20 | 1.5 | 60 | 23 | −3 |
| Centre 72 → third 12 | 1.4 | 58.8 | 27 | −6 |
| Third 60 → fourth 12 | 1.4 | 50.4 | 31 | −5 |
| Fourth 48 → escape 12 | 1.4 | 42 | 35 | −4 |
| Cannon 16 → minute wheel 48 | 1.5 | 48 | 55 | −1/3 |
| Return 12 → hour 48 | 1.6 | 48 | 59 | −1/4 |

All meshes use 3 mm faces, sampled 20° stub involutes, 0.8 module addendum and 0.16 mm pitch thinning per wheel. The escape wheel turns −120 times as fast as the centre arbor. The minute hand sits on that arbor. The two reductions drive the concentric hour pipe at 1/12 speed in the same direction. A full balance cycle advances one of 15 clubs. A one-hour minute revolution would require 1,800 cycles per hour, or 0.5 Hz.

The balance returns energy through its hairspring. On the return swing the pin enters the fork, lifts a pallet off lock and briefly drives the escape wheel backwards. After the fork takes up its clearance the wheel pushes through the pallet and the other horn back to the pin. The tooth clears, the opposite pallet catches the drop and draw holds the lever at the bank. The pin then swings free. Recoil can take up train backlash. Do not back-drive the hands to set the time. Set the hands by indexing their removable hubs with the movement relaxed.

[Horopedia](https://horopedia.org/distribution-mechanism-swiss-lever-escapement/) describes the contact sequence. [Chronocad](https://www.chronocad.com/clock-3/) illustrates an enlarged detached lever. The layout, profiles and dimensions here were drawn independently.

## Start on the jig

1. Print [plate 01](print/01-trial.3mf) and open [the trial assembly](trial.turnery-asm.json). Check the 3.10, 3.20 and 3.30 mm gauge holes from left to right against a ground 3 mm pin. Mark the small hole first. Remove first-layer flare. Drill or ream to the required fit without rounding the pallet corners.
2. Use four Ø3 × 16.5 temporary posts and two Ø2 × 15.5 stops. Shim the fourth wheel and escape pinion to Z5, wheel and fork to Z9 and balance to Z13. The escape wheel and pinion must turn together. Use a removable coupling or a jig shaft turning in its hole. Insert the Ø3 × 7.4 roller pin at 12 mm radius from Z8.6. Keep the assembly face up.
3. Apply light forward pressure to the fourth wheel clockwise. Swing the balance through neutral in both directions. Each pass should release one pallet, deliver impulse and stop on the other side. Check the pin clears both horns at large angles. Reject a double release, sticking or a tooth resting on a corner. Check alignment and polish bearing surfaces before adding power.

## FDM and hardware

Keep each 3MF flat as supplied, with all objects in their saved positions. Use stiff PLA for the plates and wheels. Keep moving parts light. Print samples and finish fits on the same machine. Reference slice in PrusaSlicer 2.9.7 with a 0.4 mm nozzle, 0.20 mm layers including the first, Arachne, three perimeters, 35% infill, 210/60 °C, supports and skirt off. The two 254 mm plates leave 1 mm at each end. Check purge and exclusion zones. Use a larger bed if necessary. Scaling changes every bearing fit.

| Plate | Count | Contents |
|---|---:|---|
| [01](print/01-trial.3mf) | 7 | Jig and gauge, plus fourth wheel, pinion, escape wheel, lever and balance to reuse |
| [02](print/02-back.3mf) · [03](print/03-case.3mf) · [04](print/04-bridge.3mf) | 1 each | Back, open middle case and upper bridge |
| [05](print/05-dial.3mf) | 4 | Rehaut, hands and cap |
| [06](print/06-markers.3mf) | 2 | Separate concentric track and bezel |
| [07](print/07-train.3mf) | 13 | Winding, going and motion wheels including the other two 12-tooth module 1.4 pinions |
| [08](print/08-bracelet-trial.3mf) | 10 | Lug coupon, adapter, five links, both clasp leaves and key |
| [09](print/09-bracelet.3mf) | 8 | Second adapter and seven links |

The movement and case use 27 prints and the standard bracelet adds 17. The jig, gauge and lug coupon are extra. See [Fit the bracelet](#fit-the-bracelet) for its hardware. Dimensions below are in mm. Order custom spring assemblies from a clock spring supplier. The spring drawings give nominal envelopes and attachment surfaces. Material temper, preload, safe winding limit, stiffness and usable torque need supplier confirmation and testing.

| Hardware | Quantity and specification |
|---|---|
| Plates | 6 M4 × 65 socket screws, 6 M4 nuts, 6 pillars Ø6.6/4.4 × 46. With the bracelet removed, add soft feet taller than 6.2 under the back to clear projecting threads. |
| Pivots | 12 oil-impregnated bronze bushes Ø5/3.05 × 4. Ground steel Ø3 shafts, 1 × 73 and 5 × 54. Fixed winding and minute wheel posts Ø3 × 13 and 14, one each. |
| Barrel | One closed steel drum Ø60, inside Ø56, floor and lid each 1.2, cavity 8.8 high, Ø6.2 journals. Ø6 × 54 arbor, Ø14/6.1 × 8.4 core and Ø12/6.2 × 2.8 lid register. Preformed spring steel strip 8 wide × 0.22 thick, about 990 long, nine reference turns. Fix both end shoes to the core and wall. |
| Click | One formed spring steel leaf 2.6 high × 0.30 thick, about 31 free length, with hook and mounting pad per [profile](parts/click.turnery.json). Two Ø2 × 7.6 dowels on 5 centres. |
| Regulator | Two Ø2 × 15.5 banks. One Ø3 × 7.4 polished roller pin, Ø8/3.1 × 2 collet, Ø2 × 7 stud. One formed metal hairspring 1.8 wide × 0.065 thick, about 377 long, five reference turns. Secure the inner shoe to the collet and outer shoe to the stud at radius 21. |
| Hands | One brass pipe Ø8/3.2 × 8.6. Use removable hub retention for the hands. Use metal-compatible retaining compound or epoxy for fixed joints only. |
| Thrust tubes | Brass Ø5.4/3.15. In order from minute through third, fourth, escape, lever and balance, lower L0–L5 lengths 18.85, 22.85, 26.85, 30.85, 34.85, 38.85. Upper U0–U5 lengths 19.85, 15.85, 11.85, 7.85, 7.85, 0.85. One each. |
| Other spacers | Same stock for W 3.85, K 1.85, M 0.85, N 1, I 1.85 and H 0.7. Ø10/6.15 for R 0.25, D 0.65 and A 23.7. One each. Use shim stock for short lengths. |

## Assemble and strip

![Layers separated along the staffs](guide/exploded.png)

Use the back underside as Z0. Dry-fit first. Align the two plates together on a flat jig when finishing the bearing seats. Bond bush outsides flush in Ø5.2 seats. Keep compound out of bearings. The six staff stacks have 0.30 total endshake between Z4 and Z50, drawn with 0.15 each end. Trim the spacers after measuring real stock.

1. Set the case on the back, opening at three. Fit pillars, fixed winding post, W and the click with its two pins. Locate the click at Z4.6. Check that its pad holds and the hook can lift at least 2.8 without hitting the winding gears.
2. With the barrel relaxed, dry-time the bottom group off the plate. Fix the ratchet at Z4.4 and the 20-tooth pinion at Z8 to the arbor. Fit R below the ratchet, D between the pinion and drum. The core follows the arbor. The drum, lid, register and output wheel turn together independently around it. Bond the output wheel to the lid at Z23. Lower this group **together with the 40-tooth winder** on parallel centres using a temporary support. Fitting the winder first blocks the ratchet. Fit the removable K retainer and A spacer. Confirm forward lift and reverse catch without forcing the spring.
3. Build each staff with its lower tube, moving parts and upper tube. Fix both wheels on each compound staff at the Z levels in the table. Match the tooth phases in the assembly before fixing. Lower the centre, third, fourth and escape stacks in order. The escape club wheel sits at Z39. Check each mesh through a full turn.
4. Add the lever at Z39 at the entry bank, then the balance at Z43 with the roller pin down to Z38.6 and clear of the horns. Fit collet and spring at Z47 and 47.1. Set the spring neutral with the roller facing the fork, then check both directions. The drawing shows a free-swing pose. Centre distances from wheel to lever and lever to balance are both 35.
5. Lower the bridge with upper bushes, banking pins, outer stud and minute wheel post. Secure the outer shoe without twisting the spring. Check the balance rim clears both stops. Add the rehaut, screws from above and nuts from below. Tighten evenly without bowing the plates.
6. Fit the cannon to the minute staff. On the fixed post, M and I retain the free 48/12 compound with N bonded **between the wheels**, clear of the post. Fit hour wheel and pipe as a free unit, H above the pipe on the minute staff. Add the track, bezel, hour hand at Z64, minute hand at Z68 and cap. Check 2 mm between hands and clearance throughout one revolution.
7. Before service, let the movement run down and have the spring unit checked for residual tension. Keep the cartridge closed. Lift the cap, hands, pipe, compound and cannon, remove the trim and fasteners, release the stud and lift the bridge straight up. Remove the staff stacks in reverse order as units. Remove K and lift the barrel and winder together. Never pry bonded wheel pairs apart or remove the click under load.

## Fit the bracelet

![Two runs laid flat](guide/flat.png)

The [adapter](parts/lugShoe.turnery.json), [links](parts/link.turnery.json), [fork leaf](parts/buckleFork.turnery.json), [tongue leaf](parts/buckleTongue.turnery.json) and [clasp key](parts/claspKey.turnery.json) are separate prints. The 92 mm wide links use a 38 mm pitch. The complete, flat assembly spans about 840 mm from end to end. Support the case independently throughout fitting and opening. Keep the winding wheel at three clear. Do not suspend the movement from the band.

| Joint | Additional hardware for the default band | Retention |
|---|---|---|
| Two adapters | 4 M4 × 25 socket screws, 4 M4 nuts | Ø3.8 × 3 pegs locate each slot. The 7 mm nut flats bridge its 4.4 mm width. |
| Fourteen pivots | 14 M4 × 100 socket screws, 28 M4 nuts | Prefer a long, smooth Ø4 shank. Jam the two nuts together on each shaft. Leave 92.5 mm from head seat to first nut. |
| Removable key | 1 M3 × 14 socket screw, 1 M3 nut | The broad red handle and transverse screw stop opposite directions. Use a removable locking patch on the thread and inspect before handling. |

Metal resists bending and wear over the 92 mm span. A smooth Ø4 rod with two clamp collars is an alternative pivot. Allow 92.5 mm between collars plus their full lengths, check their swept envelopes and repeat the fit test. A headed Ø3 clevis pin with a cotter can replace the keeper if it spans 7.2 mm and both stops clear the outside cheek. These substitutions are outside the CAD checks.

### Print a joint first

Use the 0.4 mm PLA profile above as a starting point. On plate 08 select the [lug coupon](parts/lugGauge.turnery.json), one adapter, two links, both gold leaves and the red key. Most slicers can omit the other three links from the first run. Reuse the trial parts after inspection. Print the remaining links and plate 09 once the sample moves freely.

- Lay the broad faces on the bed, as in the 3MFs. Point the pegs and finger grooves up. Keep the hinge axes horizontal with the pointed roof up. The square keyway prints on a corner at 45°. Lay the key on its flat face, keeper bore vertical. No supports were used in slicing.
- Remove first-layer flare and strings from the cheeks and hole roofs. Test an actual Ø4 shank in each bore and the 7.2 square key through both leaves together. Nominal radial, cheek and key-face gaps are 0.30, 0.40 and 0.30 mm. Use the shared `pinRadius`, `sidePlay` and `keyPlay` to tune the fit, then re-export and slice. Keep the four pegs intact.
- Fit the adapter to the coupon, insert one link and pivot, then articulate a second link. Test screw withdrawal, both stops, key extraction and refitting before using the real back. Reject binding, cracked roofs, a key that escapes with its keeper installed or a nut that walks under repeated flexing.

![Lug sample, adapter, pivot and retainers](guide/lug.png)

### Assemble, adjust and remove

1. Offer the two adapters straight up from below. The existing back slots are centred at X ±44 and Y ±120. Each pair of pegs enters the rounded ends of a 14.4 × 4.4 slot. Slide each nut in from the outside at Z4, hold it flat and insert the screw from underneath. The top bridge stays in place.
2. On each side feed the centre tongue into the previous fork. Insert the pivot from −X through all three knuckles. Hold the first nut at 0.50 mm total axial float while locking the second against it. Repeat for six links and then the fork leaf at twelve or the tongue leaf at six. Keep the keyways aligned. Do not tighten the nuts against the printed cheeks.
3. For the closed pose, point the seven spans on each side down from the local outward direction by 60°, 90°, 120°, 150°, 180°, 180° and 180°. The lug axes are at Y ±146.909, Z −7. Both leaves end at Y0, Z −129.818. Nest them and slide the red key from +X until its shoulder meets the outer cheek. Install the transverse M3 screw and nut in the exposed end. Check gentle pulls in both directions.
4. To open, support both runs. Remove the M3 nut, withdraw the keeper screw, pull the red key completely towards +X and only then separate the leaves. Reverse to close. The `release` parameter follows this order at 0, 0.1, 0.2, 0.4 and 1. Set `spread` to zero first. The animation shows axial withdrawal after loosening. Keep loose parts in a tray.
5. To resize, add or remove **one link on each side** at the vertical second span. Each pair changes the loop length by 76 mm and depth by 38 mm. Add or subtract two pivots and four nuts. In a writable copy of this folder, `python3 bracelet.py --pairs -1 --save short` or `python3 bracelet.py --pairs 1 --save long` writes a new assembly beside the original. Choose the corresponding link count when printing.
6. To detach, open the band and take out both first pivots. Support each adapter, undo its screws from below, slide the nuts outward and lower the adapter at least 3 mm before moving sideways. Remove the band before servicing the movement.

| Locked | Key removed |
|---|---|
| ![Locked leaves](guide/latch.png) | ![Separated fasteners and key](guide/released.png) |

![Partly unfolded at release 0.58](guide/partly.png)

### Bracelet checks and limits

- [Section sweep](bracelet.py) evaluates the placement expressions at 1,001 values of `release` for each of five, six or seven links per side. It checks coincident pivots, closure, withdrawal order and two solid YZ sections from the sketches. In the default run the minimum in-section shoulder clearance was 2.174 mm. The moving links cleared the conservative case and winder projections by 12.099 and 108.851 mm. Cheek gaps on X are separate. The seam review flags 15 cheek gaps and 14 intentional pivot nut gaps.
- [Mesh checks](bracelet_mesh.py) use the closed 171-object assembly export. They test 101 poses, two blocked withdrawal attempts and the lug removal sequence in 0.5 mm increments. Intersection cutoffs are 0.0001 mm³, or 0.001 mm³ for the seated keeper group due to mesh rounding. These are prescribed paths with nominal rigid parts. They exclude tool access, free folding in other directions, thread friction, elastic deflection and load capacity.
- PrusaSlicer produced G-code for both plates and all six individual samples. The estimated minimum gaps at sampled sections were 0.200 mm at the shaft, 0.229 normal to the key flats, 0.400 at the cheek and 0.273 at the pegs. The mounting bore, slot and keeper bore measured about 4.45, 4.40 and 3.47 mm in the extrusion envelopes. Print to check sag, backlash, retention and wear. No physical assembly, durability or wearability test has been performed.

![Bracelet extrusion sections](guide/bracelet-sections.png)

## What the checks establish

![Escapement with bridge removed](guide/escapement.png)

- **CAD** — Set `cycles` to 15 for one revolution of the escape wheel, or `spread` to 1 for the exploded view. Reset spread to 0 for checks. Try `reach` 93 and `beam` 4.5. The `play` allowance is diametral. Changes to it deliberately flag nominal bore checks. Re-export affected parts after editing. The assembly samples complete cycles. Springs keep their reference shapes. The axial path check uses groups, parallel insertion and underside nuts. It excludes tooling and flexible leads. Seam warnings include deliberate endshake, spaced parts on shafts, screw-head relief and four fixed zero-gap metal spring seats.
- **Contact analysis** — Run [motion.py](motion.py) with Python 3.11+, NumPy and Shapely 2 in a writable working directory. It writes `trace.csv`. It rolls each mesh over a pitch in 121 positions (0.149–0.168 mm nominal clearance) and checks reverse click contact and the required hook lift. It intersects tooth and pallet edges, solves the roller circle against each horn and rejects penetration. The two locks give about 0.656° and 0.103° recoil. Drops are 2.96° and 3.12°. It checks 1,554 poses per cycle, indexing the next tooth and checking continuity across 15 cycles. Net angles are +360°, −3° and −0.25° at escape, minute and hour. This assumes a ±120° swing, ideal gearing and prescribed contact order. It does not integrate inertia, friction, backlash, draw force or spring dynamics.
- **Slicing** — All seven watch-head plates produced toolpaths. At Z0.2, 1.6 and 3.0 the estimated extrusion envelopes on the individual trials gave a 3.16 slot, about 0.17 mesh gap and 0.046–0.047 entry approach. The three gauge openings were about 3.05, 3.15 and 3.25. Register toolpaths by the shaft holes. Such small margins need checking on the actual printer.
- **Bench test** — Verify starting torque, click return, balance poise, spring clearance, stable alternate locking and safe winding range with the supplier before a timed test. Record an uninterrupted run showing both pallets, count beats against a reference and compare both hands at the start and end. The design has no shock guard or setting clutch.

![Contact sequence](guide/contact.png)
![Trial toolpaths](guide/paths.png)

## Reproduce the trial measurements

Run these commands in the template directory with Turnery and PrusaSlicer on your path. Use an empty output folder, default dimensions and no automatic rotation. The script reads bead widths and extrusion moves, fits the innermost bore perimeter and places the parts at their assembly centres. Columns give height, three diameters, slot width, approach and mesh gap. The slicing settings are for analysis. Slice again with your machine profile before printing.

```sh
mkdir samples
for part in gauge lever escape pinion fourth link lugShoe buckleFork buckleTongue claspKey lugGauge
do
  turnery export "parts/$part.turnery.json" "samples/$part.stl" --no-app
  prusa-slicer --load print/slicing.ini --center 128,128 --export-gcode \
    --output "samples/$part.gcode" "samples/$part.stl"
done
python3 toolpaths.py samples
python3 toolpaths.py samples --bracelet
(cd samples && python3 ../motion.py)
```

The section sweep also uses NumPy and Shapely 2. The optional 3D audit additionally needs manifold3d 4.0. Export the complete watch in its default closed pose for that check only. Use the separate plates above for printing.

```sh
for pairs in -1 0 1
do
  python3 bracelet.py --pairs "$pairs"
done
turnery export swiss-lever.turnery-asm.json samples/closed.3mf --no-app
python3 bracelet_mesh.py samples/closed.3mf
```

[Slice profile](print/slicing.ini) · [Toolpath checks](toolpaths.py)
