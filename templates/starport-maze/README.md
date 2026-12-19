# Starport maze

English · [简体中文](README.zh-CN.md)

Ask a friend to guide the flanged runner from the star to the center. Once they know the route, swap just the chart and see which way they turn on the second orbit.

## First print and fit

Start with the [fit plate](print/fit.3mf). It includes a gauge, a runner and a button. In the shared project the three-fit gauge is suppressed by default. Open it separately to export it. Use the same spool and orientations for the test and the puzzle. Try PLA, a 0.4 mm nozzle, 0.2 mm layers and three perimeters. Place the flat faces down, the runner upright and the button with its large socket up. Remove the brim, burrs and any first-layer flare. Automatic supports at 45° can add a single layer by the button bevel. Remove that too.

One, two and three dots indicate 0.25, 0.35 and 0.45 mm clearance per side. Start with two dots.

- Insert the post through the slot from below and slide it both ways. Check that the foot passes straight through the matching large hole. Set `play` to the smallest fit that passes both tests smoothly.
- Try the small holes on the post, then check the actual button. It should seat fully and lift off separately. Start with `socket` at 0.25 mm and go up one step if tight.
- The chart rim and tongue have `seat` clearance of 0.35 mm per side. If the chart rocks, check for warping before adjusting the tray in 0.1 mm steps. The small gauge cannot predict full-disc warping.

Use the [four-part plate](print/maze.3mf) on a 256 × 256 mm bed. The [reverse chart](print/reverse.3mf) works with the same tray. Both use the default fits. Export edited parts again after tuning. For smaller beds print one part at a time. The largest is 134 mm across. Check the skirt, brim, supports and printer exclusion zones in your slicer. Separate the foot and chart and invert the button before slicing. The assembly shows them in use.

## Assembly and play

1. Lay the tray flat with the keyway away from you. Set the foot on the floor with the post at the outer lane end beside the star.
2. Align the tongue with the keyway. Lower the start over the post and rest the chart on the shoulder and six pads.
3. Set the large socket over the post. Hold the rim lightly and nudge the button along the lanes. Backtrack at dead ends. Gravity seats the chart and button, so keep the tray level.
4. At the center, take the button off first. Pinch the post and lift the foot through the port. To swap charts or reset midway, remove the button, lift the chart at the two side recesses, then take out the runner. Avoid prying. Keep small parts away from young children.

## Change the route

Open the [assembly](starport-maze.turnery-asm.json). Set `travel` from its display position of 0.48 to 0, then advance to 8. Odd numbers reach radial passages and even numbers finish an inward move. Fractions work too. See [orbit.params.json](orbit.params.json) for shared parameters.

| `gate` | Second orbit from gate to 0° | Solution centerline with `dock = 265` |
| --- | --- | --- |
| 30° | Clockwise | 289.63 mm |
| −30° | Counterclockwise | 237.27 mm |

Viewed from above with the tongue at the top, zero points right and angles increase counterclockwise. Use the two gate settings shown. Move `dock` between 250° and 275° to shift the final spoke. Either change needs just a new chart. Lengths include four arcs and four radial runs, excluding detours.

The dimensions come from CAD. Slicing checks placement and toolpaths. Sliding feel, warping and wear still need a physical print.
