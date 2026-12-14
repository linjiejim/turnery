# Uphill double cone

English · [简体中文](README.zh-CN.md)

Guess which way the roller will go, then watch its centre hole from the side. The rails climb and spread apart in the direction of the arrow. As the contact points move towards the thin ends of the cones, the thick middle can sink between the rails. Swap just the two rails to reverse the effect.

![Double cone resting across two diverging arched rails](preview.png)

## Print five pieces

Open the [assembly](uphill-double-cone.turnery-asm.json) to explore the motion. Print the individual files below with their local +Z pointing up. Print the same rail twice without mirroring it.

| Part | Qty | Default size (mm) | Orientation |
| --- | ---: | --- | --- |
| [Double cone](parts/roller.turnery.json) | 1 | ⌀70 × 108 | Stand on one end grip with the bore vertical. Add a 5 mm outer brim. |
| [Bridge rail](parts/rail.turnery.json) | 2 | 210 × 76.1 × 6 | Lay the broad side flat with the four arches facing up. |
| [Narrow foot](parts/narrow-foot.turnery.json) | 1 | 38 × 46 × 8 | Lay flat with the mortises open upwards. |
| [Wide foot](parts/wide-foot.turnery.json) | 1 | 38 × 108 × 8 | Lay flat with the arrow visible from above. |

Sliced for a 256 mm build cube with a 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% gyroid infill and no supports. **No physical print yet.** Try the narrow foot and one rail first. Each 16 × 6 mm tenon fits a 16.5 × 6.5 mm through mortise with 0.25 mm per side. The tip sits 0.4 mm above the table when the shoulders are seated. Trim any first-layer flare. If the joint still binds, try increasing the shared `fit` to 0.30 mm and reprint the feet.

## Assemble, roll and take apart

1. Set both feet on a level table about 177.3 mm apart, centre to centre. Both pairs of slots should diverge towards the wide end. Point the arrow away from the narrow foot.
2. Put the end with the longer oval opening over the narrow foot. Lower both tenons together, nudging the feet until the shoulders sit flat. Repeat for the second rail.
3. Hold the end grips and lower the roller across the narrow end. Centre the rim and rest both slopes on the inner top edges. Release it and watch. The end stops catch the centred roller.
4. To swap rails, lift the roller straight up first. Hold the feet down and lift each rail evenly until both tenons clear, then move it sideways. Increase `spread` from 0 to 1 to see the sequence. Seating and contact checks turn red as parts separate.

## Try a steeper pair

Reset `spread` to zero and sweep `travel` from 0 to 1. The axle travels about 129.89 mm horizontally. Heights below are measured from the table. The parameter `rise` measures rail height gain between the stops.

| `rise` | Axle at narrow end | Axle at wide end | Expected roll from rest |
| ---: | ---: | ---: | --- |
| 8 mm | 61.17 mm | 55.57 mm | Towards the wide end, dropping 5.60 mm |
| 24 mm | 64.02 mm | 70.14 mm | Towards the narrow end, dropping 6.12 mm |

Set `rise` to 24 mm in the [shared parameters](geometry.params.json) and print only the two replacement rails. Each new rail measures 83.1 mm across its side and has a 7.59° incline along its length. The two checks for the default envelope and angle will turn red. Changing `flare` also moves the mortises, so replace both feet if you change that angle.

The model assumes symmetric contact and rolling without slip. Actual motion depends on gauge, layer lines, seams, friction and table tilt. Gravity holds the roller in place. Lift it off before moving the track.
