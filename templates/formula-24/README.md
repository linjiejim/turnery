# F24 ground-effect race car

[简体中文](README.zh-CN.md)

![The assembled F24 in lavender, graphite and lime](preview.png)

F24 is an original, approximately 1:20 desk model of a 2024-era F1 single-seater. It has a 180 mm wheelbase, a 263 × 100 × 50 mm body and tyre envelope, and about 107.4 mm across the outside of the wheel screws. Four slicks roll on fixed shoulder axles. The two wings, wheels, floor and Halo can be taken off separately. The wishbones are fixed, and the rear flap stays in one position.

## Open and edit

Open the [assembly](formula-24.turnery-asm.json) from this folder, or select **F24 ground-effect race car** in Turnery's template library. The library builds Chinese and English share packages from the same native geometry. The [individual source files](parts/) include the axle coupon. Keep them beside the assembly and [shared parameters](formula.params.json) when copying the project folder.

- Set `spin` to 45° to turn all four wheel groups in the viewport. Each physical wheel rolls independently.
- Start with `fit` = 0.23 mm per side at the body, wing and Halo keys. Increase it slightly if the feathered key edges bind.
- Use `radial` for the clearance on one side of the 5.40 mm `journal`. The nominal wheel bore is 5.88 mm. Keep the default `endplay` of 0.80 mm if the hub turns freely after the screw seats. Changing `frontWidth` or `rearWidth` changes both the matching tyre and rim and the shoulder length. Recheck the screw engagement after changing either width.
- Set `spread` to 1 to inspect the fasteners, shoulder axles and locating keys. Follow the physical sequence below to take it apart. Export fresh meshes after editing dimensions, since the included 3MFs use the defaults.

## Print

The [individual 3MFs](print/parts/) and [five combination plates](print/plates/) are oriented for a 180 × 180 × 180 mm bed, a 0.4 mm nozzle and PLA. The PrusaSlicer [base profile](print/pla-base.ini) uses 0.16 mm layers, a 0.20 mm first layer, three perimeters and a 3 mm brim. Load [support settings](print/support.ini) over the base for the listed plates. Keep the 3MF placement.

| Plate | Placement and support |
| --- | --- |
| [01 Axle fit](print/plates/01-axle-fit.3mf) | Print the tally coupon flat and the front axle flange down. Disable support. Try the one-, two- and three-mark bores for 0.16, 0.24 and 0.32 mm radial clearance. Use the smallest hole in which the matching axle spins without dragging. The two-mark hole matches the supplied wheels. |
| [02 Chassis](print/plates/02-chassis.3mf) | Print both segments upright with supports under the wishbones and the nose. Clean supports out from between the arms and from the inlet mouths. |
| [03 Floor](print/plates/03-floor.3mf) | Put the flat floor on the bed. Use supports for the raised diffuser ramp, then clear the four strakes from the open rear. |
| [04 Wings and cockpit](print/plates/04-aero-cockpit.3mf) | Put the front wing skid, one rear wing endplate, the Halo feet and the forward side of the steering wheel on the bed. Use supports. Release the narrow wing slots and the Halo opening carefully from both sides. |
| [05 Running gear](print/plates/05-running-gear.3mf) | Tyres lie inner side down. Rims lie spoke face down, the axle sleeves flange down. Use supports on the combined plate for the faces behind the spokes. For individual 3MFs use support on the two rims and switch it off for tyres and axles. |

Plate 05 includes two of each wheel-size part. Raw part counts are two front and two rear tyres, rims and axles, plus one of each other part. Hardware is two M3 × 25 mm and two M3 × 30 mm button-head screws for the front and rear axles, one M2 × 6 pan-head screw for the front wing, and four M2 × 8 pan-head screws for the chassis joint, floor and rear wing. Lengths are measured under the head. Use the size on the coupon plate before committing to the full set. The M2 and M3 pilots let the screws form their threads in the printed material. Start them straight and tighten by hand.

## Assemble and remove

1. **Body and floor.** Slide the keyed nose back into the cockpit section and fit an M2 × 8 screw from below. Offer up the floor and fit its two M2 × 8 screws from below. The cutout at the diffuser clears the gearbox.
2. **Wings.** Push the front wing straight back under the nose, then install the M2 × 6 screw from below. Lower the two rear wing tabs into the saddle and secure the left tab from below using the last M2 × 8. Each wing releases with its own screw. Pull the front wing forward and lift the rear wing straight up. Leave the wheels in place for either operation.
3. **Cockpit.** Put the steering wheel into its slot with the controls facing the driver's seat. Press the three Halo feet straight in together. Lift the Halo evenly by its rails to reach the cockpit.
4. **Wheels.** Slide each rim into the matching slick with the spokes facing out and both edges flush. A few spaced dots of adhesive on the rim barrel can hold the two together if the tyre slips. Keep the centre bore and thrust faces clean. Offer up the wheel, pass its axle through from the outside with the flange out and secure the axle with its M3 screw. With the screw snug, the rim still rotates and slides slightly on the shoulder. To remove a wheel, undo its screw, slide out the axle and pull the tyre/rim off along the same axis.

The model and meshes were checked digitally and sliced. Verify the printed axle coupon, screw purchase and free rolling on your printer before printing a complete set.

## Dimensions and visual references

| Reference | How it was used |
| --- | --- |
| [FIA 2024 technical regulations, issue 7, §§3.4 and 10.7.2](https://www.fia.com/sites/default/files/fia_2024_formula_1_technical_regulations_-_issue_7_-_2024-07-31.pdf) | 3600 mm wheelbase limit and a 2000 mm bodywork width envelope, with wheel exceptions in §3.4. FIA's nominal 490.6 mm rim lip becomes 24.53 mm at scale. The model uses a visible 24.04 mm lip inside the separate tyre. |
| [Aston Martin AMR24 specifications](https://www.astonmartinf1.com/en-GB/AMR24?trk=public_post_comment-text) and [Silverstone track photos](https://www.astonmartinf1.com/en-GB/news/feature/amr24-hits-the-track-for-the-first-time) | Confirmed 3600 mm wheelbase and 2000 mm overall width are representative. The front-quarter track views show the near-ground front-wing stack, exposed wishbones and the upper inlet lip over the sidepod undercut. |
| [Mercedes W15 launch dimensions and studio views](https://www.mercedesamgf1.com/cars/2024) and [Bahrain track gallery](https://www.mercedesamgf1.com/news/in-pictures-the-best-images-from-the-bahrain-gp) | The official dimensions are over 5000 mm long and 970 mm high. Compared side, high front and rear-quarter views to set the long low nose, airbox, taper behind the sidepods and relationship between the beam wing and diffuser. |
| [McLaren MCL38 reveal](https://www.mclaren.com/racing/formula-1/2024/mclaren-formula-1-team-reveals-the-mcl38/) and [team technical specifications](https://www.mclaren.com/racing/formula-1/2024/mclaren-mcl38-technical-specification/) | Cross-checked the visible cockpit and front-wing proportions, the exposed front and rear suspension and the 18-inch rim class. |
| [Pirelli 18-inch tyre generation](https://press.pirelli.com/a-look-into-the-future-of-formula-1-with-new-18-inch-tyres-for-2022-cars/) | The published 720 mm outer diameter and 305/405 mm front/rear tread widths informed 36 mm model slicks. The model's 16/20 mm figures are overall widths with rounded shoulders. |

The 263 mm model length, about 50 mm height, 83.6/80.4 mm front/rear track, 3.25 mm minimum front-wing clearance, section curves and all attachment dimensions are design estimates or print allowances. The lavender, graphite and lime scheme, surfaces and joints were designed for this kit.
