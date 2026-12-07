# Practical print-fit lab

[简体中文](README.zh-CN.md) · English

Three marked clearance stations compare pin, slider and snap coupons by printing and testing their actual fit.

Compare 0.15, 0.25 and 0.40 mm per side. Try c_mid at 0.30 mm for a finer comparison.

## Parts and supplies

- 1 × Tight-clearance station
- 1 × Middle-clearance station
- 1 × Loose-clearance station
- 3 × Pin coupon
- 3 × Slider coupon
- 3 × Snap hook coupon
- 1 × Calipers and a note sheet for material and printer settings

## Assembly and disassembly

1. Print all three stations with the same material and slicing settings. Record that one, two and three ticks represent 0.15, 0.25 and 0.40 mm per side.
2. Measure the pin OD and bore ID. Half their difference is the measured side clearance. Repeat with slide and channel widths and record force and play separately.
3. Deflect the hook into the relief and insert from the side. Pull gently to assess retention. Deflect again before withdrawing.
4. Note what slides cleanly, binds or rattles, and tune the design using the measured clearance. Keep snap results specific to these coupons.

## Print setup and fit

Print stations, sliders and snaps +Z up and pins −Z up on a 256 mm bed with a 0.4 mm nozzle. Record orientation, layer height, line width and cooling. Deburr before testing without changing the fit surfaces.

## CAD checks and physical limits

CAD checks nominal fits, removal, and rigid interference at the snap shoulder. The displaced hook is a geometric proxy. Elastic strain, print shrinkage and springback must be measured on printed coupons.
