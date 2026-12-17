# Petal ellipse trammel

English · [简体中文](README.zh-CN.md)

Each shoe slides in a straight line, yet the pen traces an ellipse. Keep the plate in place and move the red guide to the outer socket to draw a border around the first ellipse.

![Petal ellipse trammel with the guide in the inner socket](preview.png)

## Assemble, trace and take apart

1. Draw a cross on paper on a firm, flat surface. Center the sight hole over the intersection and align the four rim ticks with the axes. The horizontal track follows the major axis. Thin removable tape under the plate can hold it still. Keep the tracks clear. Both stock ellipses fit on a centered landscape A4 sheet.
2. Lower one shoe lengthwise into each track with the journals up. Start at `turn = 0` with the Y journal at the center and the X journal 30 mm to its right.
3. Hold the beam dots up with the large sockets on the right. Lower the holes on either side of the short window onto both journals together, tail on Y and forward on X. Steady the beam and insert the guide narrow end first into the one-dot socket. The flange rests on the beam and the foot rides on the paper.
4. Move through a full turn without a pen first. Rest one hand lightly on the beam between the journals. With the other, hold a round pencil upright in the guide and lead the beam around, touching the paper lightly. Follow the curve through each axis crossing. The foot slides on the paper, so start with dry lead on scrap paper.
5. Remove the pencil. Pinch the flange and lift the foot clear of the beam before moving it to the two-dot socket. Seat the guide and reinsert the pencil. To take the kit apart, remove the pencil and guide, lift the beam level off both journals, then lift out the shoes. Gravity holds the parts in place. Take them apart before carrying the kit.

## Try it in Turnery

Open the [assembly](ellipse-trammel.turnery-asm.json). Sweep `turn` from 0 to 360 for one lap. Move `swap` from 0 to 1 to lift, shift and reseat the guide. Move `spread` from 0 to 1 for three stages of disassembly, then reverse to assemble. The relevant seating and paper height checks turn red while parts are lifted. Check them again once seated.

The [shared parameter](trammel.params.json) `span` sets the journal spacing. Reprint just the beam to shorten the minor axis while keeping the major axis fixed. These nominal dimensions in mm follow the center of the pen bore.

| Journal spacing | Inner major × minor axis | Outer major × minor axis | Minimum inner foot to rim gap |
| ---: | ---: | ---: | ---: |
| 30 | 196 × 136 | 236 × 176 | 8 |
| 34 | 196 × 128 | 236 × 168 | 4 |

The distance `a` from the tail journal to the pen is the semimajor axis. Use `reach` for the inner socket or `reach + pitch` for the outer. At angle `t`, the X journal sits at `(span cos t, 0)` and the Y journal at `(0, span sin t)`. The pen center follows `(a cos t, −(a − span) sin t)`. The ellipses share a center, though the width of the border varies along the curve.

## Print and fit

**No physical test print yet.** Start with the small guide. Check that a measured 8 mm round barrel slides vertically through the 8.4 mm bore. To fit another pen, change `pen` and the radial allowance `slip`, then reprint only the guide. For custom sizes, revisit checks labeled with stock dimensions.

Slice each part file as saved, with +Z up. Each fits a 160 × 160 × 160 mm build volume. The settings used here were a 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% gyroid infill, no supports and no brim.

| File and quantity | Size in mm | Orientation | Fit in mm | Layers |
| --- | --- | --- | --- | ---: |
| `plate` × 1 | 108 × 108 × 8 | Flat back down, tracks up | Channels 10.5 wide and 5 deep | 40 |
| `shoe` × 2 | 26 × 10 × 13.2 | Foot down, journal up | 0.25 per side, shoulder 1 above plate | 66 each |
| `beam` × 1 | 138 × 20 × 6 | Index dots up | 6 journal in 6.5 bore, 0.25 radial play | 30 |
| `guide` × 1 | 18 × 18 × 19 | Wide flange down, foot up | 12 barrel in 12.5 socket, 0.25 radial play and 0.20 around the pen | 95 |

Export individual parts for printing. The assembly flips the guide over for use. Trim first-layer burrs and smooth any seam on the foot. The shoes, pivot bores and sockets share the clearance `fit`. Layer lines, pen tilt and play affect the result. Slicing and geometric checks cannot establish the feel or accuracy of a physical tool.
