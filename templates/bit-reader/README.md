# Twin-eye bit reader

[简体中文](README.zh-CN.md) · [Open the assembly](bit-reader.turnery-asm.json)

Set both inputs to 1. The plus card holds the left probe high for binary 10. Swap in the minus card and both probes drop for 00. Can you find the input pair that lifts the left probe on the minus card?

![Reader set to one plus one](preview.png)

## Print the fit test first

Start with [first-fit.3mf](print/first-fit.3mf). It includes a gauge, a test key and one working probe. With the round holes at the back, one, two and three dots mark 0.2, 0.3 and 0.4 mm clearance per side. Try the middle station first. Slide the probe through the bore. Flip the key over and fit its post and blade into the long slot and cross slot together. Choose the snuggest station where all three slide freely. Stop if anything binds and remove any burrs. The short blade approximates a card edge. Check warping and layer height errors on the full cards too.

The default clearance is 0.3 mm per side. [reader.3mf](print/reader.3mf) lays out all six pieces. Omit one probe in the slicer if reusing the test probe. Both plates use the default dimensions. Keep the layout and slice with your printer profile. Export affected parts again after edits. The share package contains the assembly, five part designs and shared parameters. The gauge sources and both print layouts are separate in [print](print/).

## Assemble and read

1. Face the opening in the front fence towards you. Stand the spare card in the rear slot with its tab up.
2. Lay the working card flat with its raised grip up and its tab towards you. Slide it all the way left for A = 0 or right for A = 1.
3. Keep both engraved zeros at the back. Lower both bridge slots over the posts together. Push both ends evenly until the posts sit beside the zeros (near stop, B = 0) or ones (far stop, B = 1).
4. Gently lower both probes with the caps up. A tip that passes through a hole sits on the floor, leaving its cap close to the collar for 0. A tip on a solid cell leaves a visible stem for 1. Read only at the stops.
5. **Remove both probes before moving either slide.** A low probe can lock the card. To change cards, lift the bridge and working card straight up. Turn the spare outside the base and repeat the assembly steps. Reverse the sequence to take everything apart without tools.

| A | B | Plus, carry then sum | Minus, borrow then difference |
|---|---|---|---|
| 0 | 0 | 00 | 00 |
| 0 | 1 | 01 | 11 |
| 1 | 0 | 01 | 01 |
| 1 | 1 | 10 | 00 |

For subtraction, read the right bit minus twice the left bit. The 11 for 0 − 1 means a borrow of 1 and a difference bit of 1. Both cards use XOR on the right. Only the solid cell on the left changes columns. Sliding the card right selects its left column.

## Edit in Turnery

- Set A and B to 0 or 1. The assembly previews the lift between stops. Lift the physical probes by hand. Toggle `subtract` between 0 and 1 to compare the two seated arrangements.
- Step `stage` from 0 to 4 to lift the probes, bridge, working card and spare in order. Reverse to assemble. The envelope and seating checks describe the assembled reader and flag differences while apart. Return to zero to check them.
- In [shared parameters](reader.params.json), change `pitch` from 18 to 19 mm to lengthen both strokes. Change `rise` from 7 to 8 mm to add 1 mm to the step between readings. The stem, bridge seat and rack follow. Reprint the base and bridge after changing `fit`. Fixed dimension checks describe the defaults. Verify new targets after resizing.

## Printing and limits

Print every part flat with its local +Z up. The assembled reader measures 136 × 84 × 66 mm. Dimensions below are width × depth × height in mm.

| File | Quantity | Size | Bed face |
|---|---:|---|---|
| bed | 1 | 136 × 84 × 19.2 | Floor with posts up |
| bridge | 1 | 130 × 30 × 8.8 | Flat web with collars up |
| plus / minus | 1 each | 84 × 62 × 9 | Flat back with grip up |
| probe | 2 | 19 × 19 × 22.6 | Cap with tip up |
| gauge / key | 1 each for testing | 64 × 50 × 8.8 / 17 × 24 × 10 | Gauge back and key grip |

The PLA slice used a 220 mm square bed, a 0.4 mm nozzle, 0.2 mm layers, three perimeters, 18% infill, a 2 mm brim and one skirt loop. The defaults passed a 0.8 mm minimum wall check and generated no support paths at a 45° automatic threshold. CAD and slicing only. No physical print yet. Check friction, elephant foot and sliding action with your material. Use on a level surface. Gravity seats the parts, so keep the reader upright. Keep the small probes and key away from young children.
