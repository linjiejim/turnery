# Horseshoe toy railway

English · [简体中文](README.zh-CN.md)

Open the [train assembly](modular-railway.turnery-asm.json) to edit the layout. To print another copy of one part, open its file in `parts/` and export an STL.

| Sample layout | Quantity | Assembly |
| --- | ---: | --- |
| Straight, curve, ramp | 1, 2, 1 | Each end carries a tab and a socket. Lower one track end into the next. |
| Chassis | 3 | Drop the rear eye over the next front pin. Lift the eye to uncouple. |
| Wheelset | 6 | Press the narrow journal up into a chassis bearing. Each car takes two wheelsets. |
| Engine, coach, open wagon | 1 each | Engage the open end of the body slot with the transverse dovetail. Slide until the spring detent seats. |

## Changing the layout

- **Extend the station.** Copy the straight and move it by `straight` along the track. The default pitch is 174 mm measured between end faces.
- **Change direction.** Two 90° curves make the horseshoe. To turn the other way, enter a curve from its opposite end with the grooves facing up. Set the shared `bend` to 45° and the two curves in the sample make a 90° turn together.
- **Climb and descend.** The ramp rises 18 mm over a horizontal run of 146 mm, with a 10 mm landing at each end. Rotate a second ramp 180° in plan and align the two high ends to descend. Adjust `run` for length and `rise` for height.
- **Swap a body.** Hold the chassis and slide the body back out along the dovetail. The shared `fit` controls the body slide and track key clearance, initially 0.28 mm per side. The axle has its own radial clearance, `bearingFit`, initially 0.25 mm.

## Printing and fitting

Lay flat track on its sleepers and the ramp on its piers. Support the short tab at the high end of the ramp. Stand each wheelset on one outer wheel face so its 45° back supports the upper wheel as it grows. Print the chassis on its side, with local supports at the projecting bearings, slide and couplings. Print bodies on their soles. The slide roofs and window lintels bridge short spans and can take local support if needed.

Print one chassis, wheelset and body first. Check that the axle presses in and turns, and that the body slides into its detent and back out, before printing repeats.
