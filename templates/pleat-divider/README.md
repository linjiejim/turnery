# Pleat spacing divider

[简体中文](README.zh-CN.md) · [Assembly](pleat-divider.turnery-asm.json) · [Shared parameters](pleat.params.json) · [Placement guide](print/layout.svg)

Mark five dots in a journal or lay out four equal pleats on a paper pattern. Make a row with the short key. Fit the longer key, keep the middle hole on the same centerline and make a second row. Each end mark moves **20 mm inward**.

![Four diamonds made of teal lower links and mint upper links, with an orange key and five pencil guides](preview.png)

| Key length | Hole centers | Mark spacing `pitch` | First to last mark | Assembled size |
| --- | --- | --- | --- | --- |
| 55 mm | 40 mm | 30 mm | 120 mm | 136 × 55 × 14.8 mm |
| 45 mm | 30 mm | 40 mm | 160 mm | 176 × 45 × 14.8 mm |

Each diamond has 25 mm sides measured between pivots. The long links cross at their midpoints, passing the same angle from one diamond to the next. Half of each diagonal and one side form a right triangle, so `pitch² + chord² = 50²`. The key sets the distance `chord` between the front and rear pins of the second diamond. That fixes all four intervals.

## Print the trial first

1. Slice [plate 01](print/01-fit.3mf) for the coupon and one usable lower end link. Keep the same material and first-layer settings for the rest. Remove any burrs and slip both pins into the two-dot row. One, two and three dots indicate 0.15, 0.25 and 0.35 mm radial clearance. Try three dots if tight or one if loose. Remove the coupon and test each pivot separately for rotation. Choose the smallest clearance that slides off by hand and turns freely.
2. Try a fine, extended pencil tip in the funnel. It opens to 7.4 mm at the top and ends in a straight 2 mm bore for the last millimeter. If the point cannot reach the paper, adjust `tip` within 1.8–2.4 mm and test one link first. Use the new bore on all five lower links.
3. Slice [plate 02](print/02-divider.3mf). Including the first link, each layer has three long links and two ends. Fit one key and keep the other as a spare. Both plates contain separate objects at `fit = 0.25` and `tip = 2`. If you change `fit`, export the five upper links and both keys again from the native parts. The supplied plates stay at the defaults. Always print the pieces separately.

| Native part | Quantity | Print orientation, +Z up throughout |
| --- | --- | --- |
| `lower`, `lower-end` | 3, 2 | Flat base down, pins and funnel up |
| `upper`, `upper-end` | 3, 2 | Flat face down, beveled rim up |
| `key` | One per pitch | Raised grip up, holes vertical |
| `coupon` | 1 | Flat, with the dot holes clear. Open the suppressed part separately |

The reference slices use a 180 mm build cube, PLA, a 0.4 mm nozzle, 0.2 mm layers, three perimeters and 18% gyroid infill. Automatic supports at 45° produced no support paths. With a skirt 3 mm away, a 2 mm brim and an allowance for line width, the two extrusion envelopes measure about 101.4 × 57.4 × 8.8 and 143.4 × 149.4 × 9.2 mm. The assembly colors identify the parts.

## Assemble, mark and change keys

1. Print the [placement guide](print/layout.svg) on A4 at 100% with page fitting off. Measure the 50 mm line first. Pick a row, center the five funnels on the red dots and line up the slots with the short strokes. Put a short link at each end with its solid pin pointing inward.
2. Start in the middle. Cross a long upper link over a lower one. Lower its large hole over the hollow pivot and its small holes over the solid pins of the neighboring links. Add the other two long upper links, then both short ones. Check that each sits flat.
3. Drop the key over the front and rear pins of the second diamond from the left. Both tips should sit flush with the key. Slide the divider into position on a flat surface. Pull gently outward to take up play, hold the ends down and mark vertically. Use the same direction of tension each time and check your spacing on scrap paper.
4. Hold the upper links down. Lift the grip straight up at least 4 mm before moving the key aside. Adjust the ends and seat the other key. To take it all apart, remove the key, lift off the upper links from the ends inward, then collect the lower links.

In Turnery, raise `lift` to 12. The key clears the pins in the first 4 mm, then the links move to the spacing set by `free`. Set the shared `pitch` to match `free` before returning `lift` to zero. For a 140 mm span, try `pitch = 35` and reprint only the key. To see the layers, match `free` to the current pitch, set `lift = 12` and then `spread = 24`. Reverse those steps to reassemble.

**Limits**  Stay within 30–40 mm pitch. Gravity keeps the links seated on a flat surface. There are no caps or travel stops, and the tool can come apart if lifted or inverted. Keep fingers clear of closing diamonds. Joint play can accumulate across the row. Use it for paper layouts. Geometry, motion and slicing have been checked digitally. No physical print has been tested for friction, accuracy or wear.
