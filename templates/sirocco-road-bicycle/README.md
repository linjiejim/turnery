# Sirocco road bicycle

English · [简体中文](README.zh-CN.md)

![Assembled Sirocco on its single-post plinth](preview.png)

A 213 × 52.6 × 134.3 mm desktop display with a 129 mm wheelbase and 84 mm wheels. Lift it off the stand to handle it. Both wheels come out, the fork and bars steer together, and the two cranks turn on one spindle. The pedals are integral to the arms. The chain, chainring and rear derailleur form a stationary relief model. Physical fit and motion are untested. This is a non-rideable miniature.

The deep rims, dropped seatstays and low hand position were observed on the official Madone overview. The frame sections, wheel lacing, joints and stand were drawn for this kit. [Visual reference — Trek Madone](https://www.trekbikes.com/us/en_US/madone/)

## Print and gather the parts

The three 3MF files use millimeters and preserve each part as a separate object. Print one of each plate for **17 printed pieces**. To use separate filament colors, select objects by their part names in the slicer. The colors in the CAD illustrations identify the parts.

| Plate | Quantity and part | Orientation |
| --- | --- | --- |
| [01 · Wheels](print/01-wheels.3mf) | 2 wheels, 2 brake discs, 1 front cap, 2 distance sleeves, 1 chainset | Spokes and disc tracks flat. Cap flange down, sleeves upright, chain pins facing up. Supports off. |
| [02 · Frameset](print/02-frameset.3mf) | 1 frameset, 1 fork, 1 cockpit | Frame on its drive side. Fork upright on the two flattened axle eyes. Cockpit upright on the flats beneath the drops. Enable supports. |
| [03 · Finishing parts](print/03-finishing.3mf) | 1 plinth, 2 identical pedal cranks, 1 cassette, 1 crank spindle, 1 saddle with post | Plinth base down. Cranks socket down, cassette largest gear down, spindle on a hex end, saddle on the post key. Enable supports. |

The reference slice uses a 200 × 200 mm bed, a 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% infill and a 2 mm brim. For plates 02 and 03 use removable supports under the elevated spans, with two interface layers and a 0.20 mm contact gap. Clear the bores, caliper jaws, underside of the bars, pedal windows and saddle rails before assembly. Files under `parts/` are the editable originals. Their local +Z is the print direction except for the frameset, which uses +Y.

| Additional material | Quantity | Used for |
| --- | ---: | --- |
| 1.75 mm filament cut to 11.5 mm | 4 | Two drive pins per wheel |
| M3 × 30, × 35 and × 40 mm button-head socket screws | 1 each | Front axle, rear axle and crank spindle respectively |
| M3 hex nuts | 3 | Wheel axles and crank spindle |
| M2 × 14 mm socket-head cap screw and M2 hex nut | 1 each | Transverse stem lock |

![Three plate layouts from the reference slicer toolpaths](guide/plates.png)

## Assembly

![Exploded native assembly, with the saddle, fork, wheels and drive parts separated](guide/exploded.png)

1. **Seat the frame.** Lower the socket just ahead of the crank housing onto the plinth key, parallel to the head tube. Insert the saddle’s rectangular post into the seat collar. Its long dimension runs fore and aft.
2. **Retain the fork.** Pass the round steerer up through the head tube. Lower the handlebar socket over the square tenon, line up the transverse holes and fit the M2 screw and nut. The crown and stem capture opposite ends of the head tube. Turn the bars by hand before fitting the front wheel.

![Stem, cross-screw and fork tenon separated](guide/headset.png)

3. **Prepare both wheels.** Slide a distance sleeve through the central bore. Center two filament pins in the smaller holes. Fit a ventilated brake disc on the **raised hub face** of each wheel. Fit the smooth cap on the flat face of the front wheel and the three-tier cassette on the flat face of the rear wheel. The pins enter the blind holes on both sides. Hold the stack together until it is between the dropouts.
4. **Fit the rear wheel and chain.** Guide the rear disc between the caliper jaws, with the cassette on the drive side. Offer the chain plate to the outside of the frame, with its small eye at the rear axle and its large eye at the bottom bracket. Pass the M3 × 35 screw from the drive side through the small eye, both dropouts and the distance sleeve. Fit the M3 nut on the disc side.
5. **Fit the front wheel.** Guide its disc between the fork caliper jaws. Pass the M3 × 30 screw from the cap side through the dropouts and sleeve and fit the nut. At both wheels, the screw clamps the **20.2 mm sleeve**. The rotating stack is 19.6 mm wide, leaving 0.6 mm total end float. Spin each wheel and check that the rotor stays in the caliper slot.

![Rear wheel stack showing the cassette, pins, raised disc seat and sleeve](guide/hub.png)

6. **Fit the cranks.** Slide the spindle through the chain plate and bottom bracket. Seat one arm on each hex, with the pedals on the outside and the arms half a turn apart. Insert the M3 × 40 screw from the drive side and fit the M3 nut. Each arm has a blind hex seat and a smaller round through-hole. The screw head and nut bear on the solid ends of the arms. Turn one pedal through a full circle.

![Crank spindle, opposite arms, through-bolt and chain plate](guide/crank.png)

## Disassembly

![A · Withdraw the axle. B · Lower the complete wheel past the caliper.](guide/removal.png)

Support the frame when releasing a wheel. Undo that axle nut, pull the screw out toward the drive side and lower the wheel clear of the caliper. Keep a finger over the caps to retain the four loose filament pins. The rear chain plate can pivot on the crank after its axle screw comes out.

To remove the drivetrain, release the crank nut and screw, draw the arms off their hexes, then slide out the spindle. With the rear axle screw out, the chain plate lifts away. To remove the fork, hold the crown, remove the M2 stem lock, lift off the bars and lower the steerer through the frame. The saddle and the frame lift straight off their respective keys.

## Edit and check

- Open `sirocco.turnery-asm.json`. Set `spread` to 1 for the exploded layout and back to 0 for assembly. Try `steer` from −30° to +30° and `phase` through 360° on the assembled model.
- In `fit.params.json`, change `pairs` from 8 to 10 for 20 spokes per wheel. Changing `postRise` from 25 to 19 mm shortens the exposed seatpost by 6 mm while preserving its 9 mm insertion. Re-export changed parts for printing.
- The default `fit` is 0.25 mm per side. The wheel sleeve and crank spindle are running journals. The fork tenon and crank hexes transmit rotation. The four screws provide positive retention. CAD checks measure the wheel journal clearance and both crank thrust gaps. The static chain plate stays outside the rotating cassette.

| Joint at the default settings | Nominal dimensions | What retains it |
| --- | --- | --- |
| Wheel | Ø5.50 sleeve in Ø6.00 hub. The raised hub face places the inner pad outside the tire. | Closed dropout eyes, through-bolt and nut |
| Steering | Ø6.40 steerer in Ø6.90 head bore. Axial gaps of 0.30 mm at the crown and 0.45 mm at the stem. | Fork crown below, square socket and transverse M2 screw above |
| Crank | Ø8.40 spindle in Ø8.90 bore. The left shoulder has 0.45 mm clearance and the drive thrust face has 0.20 mm. | A 2.20 mm hex engages each 2.45 mm blind seat. A 1.15 mm solid roof under the head or nut captures each arm. |
| Saddle and stand | The saddle key has 1.5 mm of bottom clearance. The stand key has 0.6 mm. | Keyed gravity seats for lift-off removal |

![Drive side and disc side of the assembled bicycle](guide/details.png)
