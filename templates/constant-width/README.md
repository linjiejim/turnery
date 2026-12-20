# The steady triangle

[简体中文](README.zh-CN.md) · [Assembly](constant-width.turnery-asm.json) · [Shared parameters](caliper.params.json)

Cover the scale. Ask a friend how far the jaw will move when a corner of the triangle points up. Swap in the oblong from the right and film the two readings side by side.

![A triangle between parallel jaws on the left and an oblong on its parking pin on the right](preview.png)

## Turn a wheel

Look straight down at the edge of the sliding jaw facing the wheel. The long marks read 36 and 50 mm. Each division is 2 mm. In the assembly, `turn` is in degrees and `swap` selects one of two seated positions.

| Wheel under test | 0° | 30° | 60° | 90° |
| --- | ---: | ---: | ---: | ---: |
| Triangle, `swap = 0` | 50 | 50 | 50 | 50 |
| Oblong, `swap = 1` | 36 | 43 | 48.12 | 50 |

Each corner arc shares a center with the broad arc opposite it. Their radii add up to 50 mm. The jaws stay that far apart even as the center of the triangle moves between 21.60 and 28.40 mm from the fixed jaw. Watch the crosshair through the bore. Its horizontal line is 25 mm from the fixed jaw. Increase `nose` from 3 to 9 and reprint just the triangle to reduce center travel from about 6.81 to 4.95 mm.

The oblong spans `minor + (50 − minor) × |sin(turn)|`. Change `minor` from 36 to 42 and reprint just this wheel to cut travel from seven divisions to four. Keep `nose` within 3–9 mm and `minor` within 36–44 mm. Leave the other reference dimensions at their defaults.

## Try the fits first

Print the [fit plate](print/first-fit.3mf). The share package includes both pieces as suppressed components. You can open `parts/tester.turnery.json` and `parts/coupon.turnery.json` separately. Remove stray plastic at the bottom edges. Test one end of the handle at a time with the unused end pointing out past the coupon.

- One, two and three dots mean 0.20, 0.30 and 0.40 mm per side. Start with two dots. Run the rectangular key about 7 mm along the slot. For `slide`, choose a smooth fit with little sideways play.
- Try the pin in the round holes. For `bore`, choose a fit that seats fully and lifts off easily. The two fits can differ.
- The [four-part plate](print/comparator.3mf) uses the defaults. Export the jaw again if you change `slide` and both wheels if you change `bore`. The jaw is turned 90° on this plate. If the printer behaves differently along X and Y, print the jaw separately in the coupon orientation.

## Assemble, swap and take apart

1. Lay the deck flat with the fixed jaw toward you and the round bay on the right. The wheel under test moves freely on the left.
2. With the grooves up, lower both jaw slots over the keys. Push the middle of the beam about 3 mm past the 50 mm line.
3. Place the triangle between the jaws against the fixed edge. Slip the oblong over the parking pin. The wider bevels on the finger holes face up on both wheels.
4. Keep light contact with one hand on the jaw and turn the wheel slowly by its finger holes. Let its center shift while staying near the middle of the jaws. Follow the return stroke by hand without squeezing.
5. To swap, open to about 53 mm. Move the working wheel about 1.5 mm off the fixed edge, lift it about 10 mm and set it aside. Lift the spare into place and park the original. For a full teardown remove both wheels, then lift the jaw straight off.

## Print orientation

Print all six pieces with local +Z up. The [slicing example](print/pla.ini) uses a 180 × 180 mm bed, PLA, a 0.4 mm nozzle, 0.2 mm layers, three perimeters, 18% infill, a 2 mm brim and one skirt. Automatic support at 45° generated no support paths. Slice for your machine and check the usable bed area.

| Part | Default size in mm | Facing up |
| --- | --- | --- |
| Deck | 162 × 104 × 11.2 | Keys and pin |
| Jaw | 78 × 36 × 7 | Three grooves |
| Triangle | 50 × 50 × 8 | Wider bevels on three grips |
| Oblong | 50 × 36 × 8 | Wider bevels on two grips |
| Handle | 54 × 16 × 11.2 | Key and pin |
| Coupon | 60 × 42 × 7 | Either face, holes vertical |

This hand-operated geometry demo shows ideal distances between parallel tangents. It has yet to be printed. First-layer spread, warping, seams and jaw skew can affect feel and readings.
