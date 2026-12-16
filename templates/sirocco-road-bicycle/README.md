# Sirocco classic track bicycle

English · [简体中文](README.zh-CN.md)

![The lugged Sirocco track bicycle on its keyed display plinth](preview.png)

Sirocco is an original 205 mm desktop bicycle with a level top tube, a raked steel fork and rear-facing track ends. The 121 mm wheelbase, 74° head angle, 6.2 mm bottom-bracket drop and 84 mm tires put it near 1:8 scale. A 46-tooth ring and 16-tooth fixed sprocket share a chainline 9.85 mm from the frame center, widened for printable axle shoulders and chain plates. Blunt teeth and the two stepped chain joints make the drivetrain a static display. The stem can turn on the steerer after assembly.

## Print the kit

The plates are millimeter 3MFs with separately named objects. [Individual part 3MFs](print/individual-parts.zip) use the same orientations. Unpack the ZIP before opening a part in the slicer.

| Plate | Parts | Setup |
| --- | --- | --- |
| [01 · Wheels](print/01-wheels.3mf) | Two rim, spoke and hub cores, three axle collars, a fixed sprocket and its lockring | PLA. Set the spoke faces down. The collar shoulder appears over a short bridge. |
| [02 · Frameset](print/02-frameset.3mf) | Frame, fork, stem with drops, saddle with post | PLA. Frame on its side, fork upright, drops on the small flats, saddle on its post. Use removable supports. |
| [03 · Finishing](print/03-finishing.3mf) | Plinth, two chain sections, chainring, spindle, two crank arms and pedals, two headset cups and two bracket cups | PLA with removable supports. Lay the plinth base down. The crank arms print socket side up. |
| [04 · Tires](print/04-tires.3mf) | Two snap-over tire rings | Flexible TPU, around 95A. Slice this plate separately. |
| [05 · Fit samples](print/05-fit-samples.3mf) | Steerer and stand pin/socket pairs | Use the same PLA and layer height as the frame. The sockets print on their sides and the pins upright. |

The reference slice uses PrusaSlicer 2.9.7, a 200 × 200 mm bed, 0.4 mm nozzle, Arachne, 0.20 mm first layer, 0.16 mm subsequent layers, three perimeters, 18% infill and a 2 mm outer brim. The PLA profile uses 210/60 °C and 40/25 mm/s for internal/external perimeters. The TPU profile uses 230/45 °C and 25/20 mm/s. Plates 02 and 03 use build-plate-only supports at 50°, two interface layers and a 0.20 mm top contact gap. Choose temperatures for your filament and remove support from the journals, track ends, chain joints and socket before assembly.

The upper row shows the first layer. Orange marks support in the all-layer views below.

![Toolpaths from all five build plates](guide/plates.png)

| Hardware | Quantity |
| --- | ---: |
| M3 × 30, × 35 and × 40 button-head screws | One of each, for the front axle, spindle and rear axle |
| M3 nuts | Three |
| M3 thin washers, approximately Ø7 × 0.5 mm | Two for the rear track ends |
| M2 × 12 socket-head screw and M2 nut | One of each for the stem crossbolt |

Start with plate 05. The stand key should seat on its shoulder with hand pressure and lift out without twisting. Confirm both fits before printing the frameset. At the defaults, the plinth key is 5.8 × 4.6 mm with 5.2 mm engagement, 0.25 mm clearance per side and 0.6 mm at the blind end. The steerer is Ø5.4 mm in a Ø5.9 mm bore. With the nozzle above, the 1.5 mm spoke web, 1.96 mm chain plate and 0.99 mm pin-head relief are modeled together with larger load-bearing roots. The pin heads are relief on the solid chain plates.

## Assemble

![Native assembly exploded into the frame, cockpit, drive, wheels and stand](guide/exploded.png)

1. **Prepare the frame and cockpit.** Lower the frame onto the stand key until the shoulder sits flush. Insert the rectangular seatpost key along its tube. Place the lower headset cup on the fork, pass the steerer through the head tube, then fit the upper cup and the keyed stem. Install the M2 crossbolt and nut. The crown and stem capture the stack from opposite ends.
2. **Build the wheel cores.** Ease each TPU tire over the smaller rim shoulder. Its inner bead sits over the shoulder and the other edge rests against the bigger shoulder. Press around the complete circle so the tire seats evenly. The flexible bead stretches about 1.3% in the nominal fit over the smaller shoulder. Put the short collar on the front left and the square cap on the front right. Raise the front stack between the fork eyes and insert the M3 × 30 screw from the right.
3. **Fit the rear wheel and rear chain.** Seat the long collar in the left hub bore and the fixed sprocket’s square foot in the right hub pocket. Slip the rear half of the chain over the sprocket and add the notched lockring on the outboard shoulder. The lockring captures the chain tab. Guide the stack forward along the rear-facing track ends, pass the M3 × 40 screw through the horizontal slots and add one thin washer at each outer face plus the nut. Hold the wheel centered and tighten by hand. The threaded hardware clamps the track ends and sets the axial limits.
4. **Fit the front drive.** Seat both bracket cups, pass the clipped square of the spindle through from the right and slide the chainring onto the long square at the right end. Place the front chain section from the right so its two lap ends cover the rear section’s ends. The stepped chain joints leave 0.18 mm axial and just over 0.2 mm end clearance. Place the two keyed arms half a turn apart, then install the M3 × 35 screw and nut. Press each pedal key into its arm from outside.

![Rear hub key, fixed sprocket, lockring, tire bead and axle hardware](guide/hub.png)

![The external headset cups and keyed stem](guide/headset.png)

## Take apart and display

Lift the bicycle straight up off the stand, supporting the main frame. Hold it upright or use a separate prop for display away from the stand. The tires share a flat ground plane and the two contact patches provide little resistance to tipping sideways.

Pull both pedals out along their keys. Remove the spindle fastener and right crank, then lift the front chain section outward before sliding off the chainring. Undo the rear axle hardware and slide the rear wheel, sprocket, lockring and rear chain section straight aft. Hold the small pieces while withdrawing the axle, then remove the lockring and lift off the chain section and sprocket. For the front wheel, draw its through-bolt sideways and drop the complete wheel out between the fork ends. Support the fork before removing the M2 crossbolt, stem and upper cup. Lower the fork through the head tube. The saddle pulls out along the seat tube.

![The coupled chain plates and chainring from the drive side](guide/details.png)

The 148 × 56 mm base supports the frame at its shoulder and holds the tires 3.1 mm above the base top. The rectangular key limits sideways movement and twist. Use the plinth on a level surface and lift the bicycle from the frame for removal. The CAD contact and center-of-mass checks cover the nominal geometry. Printed fit, friction and stability under a bump or tilt require a physical test.

![The vertical stand key and its seating shoulder](guide/key.png)

## Edit in Turnery

Open `sirocco.turnery-asm.json`. `spread=1` pulls the parts apart for inspection and `spread=0` assembles the model. `steer` sets the front-end angle and `phase` sets the display angle of the keyed cranks and chainring. The rear sprocket and both chain plates stay in their display positions. The standalone front-end entry remains `front-end.turnery-asm.json`.

Change `pairs` from 12 to 14 for 28 spokes, `postRise` from 11 to 8 mm to lower the saddle while preserving the post key, or `fit` from 0.25 to 0.20 mm to tighten the shared per-side allowance. Re-export changed parts before printing. Keep the `sirocco-road-bicycle` folder name when linking to the gallery or opening a template by ID.

## References

The steel frame, compact geometry, external headset and rear-facing ends draw on the current unbraked **Supercorsa Pista** frameset. Its manufacturer’s product photographs and geometry drawing show the frame and fork from several angles. The **2007 Steamroller** geometry provides a dated comparison for wheelbase and angles. Its published 70 mm bracket drop served as a street-bike comparison for Sirocco’s shallower track-inspired 49.6 mm scale equivalent. The **KEIRIN** guide shows the whole competition bicycle and component layout, and **Sugino Track Racing v4.0 (2020)** and its **2021 Fumikiri** instructions show the cog and left-hand lockring relationship. The model uses original unbranded geometry and simplified smooth, keyed print joints. [Cinelli frameset and geometry](https://usa.cinelli-milano.com/collections/made-in-italy/products/supercorsa-pista-frame-kit?variant=52589730005328) · [Surly 2007 archive](https://surlybikes.com/products/steamroller_2007) · [KEIRIN equipment guide](https://www.keirin.jp/pc/static/beginner/en/abcs/bikes/index.html) · [Sugino track catalog](https://www.suginoltd.co.jp/us/pdf/BicyclePartsLineup%5BTRACK_RACING_Ver.4.0%5DFeb.2020%28EN%29.pdf) · [Sugino lockring instructions](https://www.suginoltd.co.jp/products/track/PISTE-COG/FUMIKIRI-Lockring/pdf/MA20210525%28JP_EN%29.pdf)
