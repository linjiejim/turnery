# Tesla Roadster 2 concept

English · [简体中文](README.zh-CN.md)

![Assembled Roadster from the front right](guide/assembled.jpg)

An unofficial desktop kit based on the **2017 second-generation concept**. The assembled car measures about **180 × 80.4 × 50.2 mm** with a 114 mm wheelbase. Four screws retain the wheels and lock the floor to the body. The black canopy lifts out with the floor removed. The roof and windows form one insert to keep the edges strong. The doors are engraved.

## Open and edit

Open [the assembly](roadster.turnery-asm.json) in Turnery with [the shared parameters](kit.params.json) and [parts](parts/) alongside it. The nose points along +X, left is +Y and up is +Z. The shell blends 15 sections. Open a section to change the crown or the shoulders, or change `spokes` on the rim from 10 to 8 for a different wheel.

- Set `spin` in degrees to turn all four wheels together. Set `spread` successively to 0.2, 0.35, 0.5, 0.6, 0.8 and 1 to withdraw the screws, axles, rims and tyres, drop the chassis, then separate the shell from the canopy and nuts. Return both controls to 0 for assembly.
- The supplied 3MF files use the default dimensions. After changing a fit, rebuild and re-export the mating parts. Keep the M3 hardware at its actual size.

![The shell, glazing, four wheel stacks, nuts and floor with extra spacing for clarity](guide/exploded.jpg)

## Parts and printing

Print **15 pieces** and supply **8 fasteners**. Each 3MF holds one piece centred on a 200 × 200 mm plate, native +Z up. Use rigid filament such as PLA for the tyres as well as the hubs. The flat web in each tyre is part of the bearing.

| Editable part | Qty | 3MF and nominal size in mm | Bed face | Support |
| --- | ---: | --- | --- | --- |
| [Red shell](parts/shell.turnery.json) | 1 | [180 × 80.4 × 44.1](print/shell.3mf) | Sills down | Arches, window rails, lamp recesses and horizontal holes |
| [Smoke canopy](parts/canopy.turnery.json) | 1 | [111.2 × 64.8 × 27.7](print/canopy.3mf) | Open cavity down | Inside the cavity |
| [Dark chassis and lamps](parts/chassis.turnery.json) | 1 | [179.8 × 72 × 28.2](print/chassis.3mf) | Flat floor down | Ear holes and short overhangs |
| [Black tyre](parts/tyre.turnery.json) | 4 | [Ø31 × 12](print/tyre.3mf) | Web down, recess up | Off |
| [Graphite rim](parts/rim.turnery.json) | 4 | [Ø24.4 × 9.2](print/rim.3mf) | Flat back down | Off |
| [Shoulder axle](parts/axle.turnery.json) | 4 | [Ø9.3 × 10.6](print/axle.3mf) | Wide flange down | Off |

Supply four **M3 × 20 mm** button head socket screws (ISO 7380-1, length under head), four M3 hex nuts (ISO 4032, 5.5 mm across flats × 2.4 mm thick) and a **2 mm hex key**. Check actual nut thickness and socket size before printing.

The reference slice uses a 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% infill and a 3 mm brim. Use snug supports at 45° including bridges where indicated. Check the skirt against bed clips on a 200 mm machine. Clear support from both ends of the bores, the nut slots and the lamp recesses. Trim first-layer flare on the thrust faces.

## Fit and retention

![Right front stack, shell hidden and nut offset for visibility](guide/retention.jpg)

Print one tyre, rim and axle first. Slide the rim into the tyre, pass the axle through the centre and spin the pair while holding the sleeve against a flat surface. The rim is a slip fit. The two pieces can rotate independently. The screw clamps the sleeve against the chassis ear, leaving room for the wheel.

| Shared setting | Default in mm | Effect |
| --- | ---: | --- |
| `journal` | 3.20 | Radius of the fixed sleeve |
| `running` | 0.28 | Clearance per side in both Ø6.96 bores. Try 0.22–0.35 after the fit trial |
| `play` | 0.50 | Total endplay. The 8.80 sleeve spans a 2.40 web and 5.90 hub with 0.25 left at each end when centred |
| `fit` | 0.25 | Per-side allowance at the Ø24.90 tyre recess, 6.00 × 2.90 nut channels and chassis ears |
| `arch` | 17.05 | Arch radius around a 15.50 radius tyre |
| `drill` | 3.60 | Through diameter for the M3 shank |

![Cut through the right front hub. The screw passes through the cyan axle, blue ear and red body into the gold nut](guide/section.jpg)

The cutaway uses contrasting colours. The silver screw seats on the cyan flange. Its end projects about 0.65 mm beyond the seated nut. Turnery represents the mating threads with smooth surfaces.

## Assembly and removal

1. Rest the shell upside down on a soft cloth. Lower the canopy into it from underneath, with the long slope towards the short tail. Both side flanges should sit flat on the internal steps.
2. Feed one nut into each bevelled slot beside the wheel openings. Face the two opposing flats towards the nose and tail. Sight through the cross holes and centre the nuts with a screw, then withdraw it.
3. Lower the chassis straight into the inverted shell. The finned diffuser goes aft, the lamp blades enter their pockets and the two rails bear on the canopy flanges. Hold the floor flush.
4. At each corner put the rim into the tyre recess, spokes out. Push the sleeve in from the outside, flange towards you. Offer the flat tyre web to the ear. Start a screw through the axle and ear into the nut. If it catches, reseat the nut.
5. Snug the screws in diagonal pairs by hand. Stop as the flanges seat. Check the ears stay straight, the floor stays flush and every wheel turns with a little side play. Clear any burrs or adjust the fit before tightening again.

To dismantle, support the inverted car and keep the floor pressed in. Remove each screw sideways, pull out the axle, then lift the rim and tyre off along the same axis. With all four corners clear, lift the floor straight away from the shell. Collect the nuts and remove the canopy through the underside. Keep the roof rails free of prying loads.

![Rear three-quarter view of the lamp slits, short tail and finned diffuser](guide/rear.jpg)

## Digital checks

Both Turnery language packages open with 23 instances. The exploded pose and 17° wheel pose rebuild. Changing `running` to 0.35 increases both wheel bores from Ø6.96 to Ø7.10. Each print file contains one watertight, positive-volume solid. All six pass the 0.8 mm wall and 200 mm bed checks. An independent sample of 150,000 inward rays per part found no opposed walls below 0.8 mm. The thinnest sampled shell region measured about 0.96 mm.

At default fit, none of the 253 component pairs overlap. The four axle centres lie at X = ±57 and Z = 15.50 mm. A cylinder of radius 15.52 mm encloses the rotating wheel over its full 0.50 mm endplay. It still clears the shell and chassis at radius 16.10 mm, allowing for 0.28 mm journal play and 0.30 mm screw offset with parallel axes.

Swept volumes check straight withdrawal of the screws, axles, rims and tyres, vertical removal of the floor and canopy, and nut travel through the slots. PrusaSlicer 2.9.7 generated G-code for all six files. These are digital checks and samples. **No physical print, rolling or repeated assembly test has been performed.**

## Shape references

[Tesla Roadster](https://www.tesla.com/roadster) and [Tesla Gallery](https://www.tesla.com/tesla-gallery) identify the subject. The shape follows the [2017 concept](https://www.netcarshow.com/tesla/2017-roadster_concept/) and the white exhibit in the [Auto Express gallery](https://www.autoexpress.co.uk/tesla/roadster/101761/new-tesla-roadster-pictures). The [front](https://images.autoexpress.co.uk/autoexpress/2018/09/4teslaroadster.jpg), [side](https://images.autoexpress.co.uk/autoexpress/2018/09/3teslaroadster.jpg), [rear](https://images.autoexpress.co.uk/autoexpress/2018/09/5teslaroadster.jpg), [front quarter](https://images.autoexpress.co.uk/autoexpress/2018/09/6teslaroadster.jpg) and [rear quarter](https://images.autoexpress.co.uk/autoexpress/2018/09/2teslaroadster.jpg) set the smooth nose, rising glass line, rear haunches and closed deck. The [red car](https://www.tesla-roadster.info/impressions) informed the finish. Some photos show the hatch raised. Later angular styling is outside this revision.

All five views were available as photographs. Proportions are estimates without calibrated drawings. The section curves, mounting system and renders are original. No reference photos or third-party geometry are included. This independent model has no Tesla affiliation or endorsement.
