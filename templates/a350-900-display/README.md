# Airbus A350-900 display kit

[简体中文](README.zh-CN.md)

This 1:200 A350-941 depicts the passenger A350-900 in clean cruise. It uses the production aircraft N506DN as its shape reference, with neutral finishes and the landing gear retracted. On the stand it measures 334 × 323.75 × 130.5 mm. The plinth is 155 × 110 mm.

Open [the assembly](a350-900-display.turnery-asm.json) in Turnery. The shared `fit` parameter sets the one-sided clearance of keyed joints (default 0.25 mm). Keep it between 0.20 and 0.35 mm and select it with a fit coupon. Set `spread` to 1 for an exploded view and 0 for the display pose. Each shell section, flying surface, nacelle and stand component has its own native feature tree. The graphite windscreen surfaces in the assembly mark where to paint the printed nose. The cabin windows are shallow marks. The nacelles have blind inlet and exhaust recesses.

## Print

Use the individually oriented [3MF parts](print/parts/) or the grouped [print plates](print/plates/). Load [the PrusaSlicer profile](print/slicing.ini) alongside the 3MF. The setup is for a 180 × 180 × 180 mm bed, PLA, a 0.4 mm nozzle, 0.20 mm layers and three perimeters. The plates include room for a brim and platform-only support. Reslice on your printer's profile before printing.

| Plate | Parts and print orientation |
| --- | --- |
| 01 Fuselage | Print the nose and aft section with their protruding keys on the bed, and the center section on its forward ring. Supports can reach the seam shoulders from the bed. Remove them before trying the splice. |
| 02 and 03 Wings | Each full half-wing stands on its two root keys with the wingtip at the top. Keep the brim and adequate adhesion. Keep the trailing edge and curved tip clear when removing supports. |
| 04 Empennage | Stand the two stabilizers and fin on their keys. Support the root shoulders where the profile calls for it. |
| 05 Nacelles | The inlet lips face the bed. Remove any support from the outside of the pylons and deburr the rail edges. |
| 06 Stand | Put the plinth and pedestal on their flat feet. The pockets underneath can accept secured steel strips or washers if the assembled kit needs ballast. |
| 07 Wing fit | Try the key in the 0.20, 0.25 and 0.30 mm slots, left to right in the file. Clean off the brim and test before scaling up to the kit. |

Paint the windscreen, the cabin-window marks and the shallow nacelle mouths after sanding if desired. Use the printable nose file for a single-piece shell.

## Assemble and remove

Use M2 low-head screws for the two barrel seams, two wing roots, two stabilizers, fin and two pylon stops. Use M3 screws for the pedestal foot and belly lock. The model contains tap pilots. Clean the pilots and hand-tap M2 or M3 as appropriate. Start with 6 mm for the barrel seams, 10 mm for the wing roots, 8 mm for the stabilizers and fin, 4 mm for the slide stops and 8 mm for the M3 locks. Check screw reach dry and use a shorter screw if it bottoms or protrudes. Tighten by hand.

1. Slide the nose and tail axially into the center barrel until the rings meet. Install their retainers from the belly.
2. Insert the handed wing and stabilizer roots parallel to the span. Seat each shoulder before installing its belly retainer. Lower the keyed fin into the dorsal seat and secure it from below. Hold each part near its root.
3. Bring each pylon up through its wide entry with the nacelle forward. Slide it aft to the end of the groove, then install the adjacent stop screw. To remove it, take out that screw, slide the nacelle forward and lower it through the entry. Support the wing root while doing this.
4. Place the pedestal foot in the plinth and secure it from underneath. Lower the model over the keyed belly stud, then install the side screw. To lift off the aircraft, first remove the side screw, hold the center fuselage and lift vertically. Remove the nacelles before withdrawing the wings. Remove the corresponding retainers before separating the remaining roots or barrel rings.

The printable parts contain only the external shape and the connections that hold it together. The belly socket location accounts for the model's weight distribution. Actual strength, fit after printing and resistance to tipping depend on the material, machine and assembly. Check the fitted wing coupon first, then test the supported model before placing it where it can be bumped.

## References

Fuselage and wing stations follow the A350-900 sheets in [Airbus Aircraft Characteristics 2-2-0](https://mediaassets.airbus.com/pm_38_916_916746-gxtwm2qvq4.pdf?fileName=a350-aircraft-characteristics-airport-and-maintenance-planning.pdf#page=50). [Airbus Aircraft Characteristics 2-12-0](https://mediaassets.airbus.com/pm_38_916_916746-gxtwm2qvq4.pdf?fileName=a350-aircraft-characteristics-airport-and-maintenance-planning.pdf#page=187) gives the nacelle dimensions. The loaded wing curvature, windscreen and tail shape are interpreted from [Delta's N506DN flight photograph](https://news.delta.com/media/image/70366) and the views linked in [#187](https://github.com/linjiejim/turnery/issues/187). The outer contour is reconstructed in editable geometry for a display kit.
