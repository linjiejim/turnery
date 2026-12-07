# Salon grand piano

[English](README.md) · [简体中文](README.zh-CN.md)

A desktop grand at approximately 1:12. Under the lid, a pierced harp plate carries raised string courses and the stay socket. Each octave of seven naturals shares one counterweight. The fixed sharps follow the two-and-three pattern. The action demonstrates touch and travel without producing acoustic piano notes.

Default assembled envelope (X × Y × Z) 111.5 × 149.8 × 118.7 mm.

![Salon grand piano](preview.png)

## Adjustments and motion

Set lid to 30 and braced to 1 for the supported position. Before lowering lid, set braced to 0 to park the loose stay beside the piano. The press parameter moves the third octave from 0 to 5°, about 2.0 mm at the keyfront. All four banks have separate journals. The uniform-solid centre of mass is 2.8 mm behind each pivot at rest. Printed friction and infill affect the gravity return.

Set `spread` to 1 for the exploded view and 0 to assemble. The shared `fit` is clearance per side. The default is 0.25 mm, with rebuilds at 0.18 and 0.32 mm. Re-export mating parts after editing. The supplied plates use the defaults.

## Bill of materials

Every component is printed. Up refers to the native part axes. The 3MF files already place each part on its print face. Objects carry part names for separate colour runs.

| Part | Qty | Colour | Print up | Reference supports |
| --- | ---: | --- | --- | --- |
| [Turned leg](parts/leg.turnery.json) | 3 | ink | +Z | Off |
| [Keyboard axle](parts/key-axle.turnery.json) | 1 | brass | +Z | Off |
| [Pierced music desk](parts/music-desk.turnery.json) | 1 | ink | +Z | Off |
| [Grand lid](parts/lid.turnery.json) | 1 | ink | -Z | Off |
| [Lid hinge pin](parts/lid-pin.turnery.json) | 1 | brass | +Z | Off |
| [Lid stay](parts/stay.turnery.json) | 1 | maple | +Y | Off |
| [Bent rim and keybed](parts/rim.turnery.json) | 1 | ink | +Z | On |
| [Pierced harp plate](parts/harp.turnery.json) | 1 | brass | +Z | On |
| [Pedal lyre](parts/lyre.turnery.json) | 1 | ink | -Y | On |
| [Counterweighted octave](parts/octave.turnery.json) | 4 | ivory | -Z | On |
| [Sharps and fallboard rail](parts/sharps.turnery.json) | 1 | graphite | -Z | On |

## Slicing and fit trial

The reference slice uses PrusaSlicer 2.9.7, a 200 × 200 mm bed, 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% infill, a 3 mm brim and PLA settings of 210/60 °C. Preserve the saved arrangement. On supported plates use snug supports at 45°, including under bridges. Switch supports off on the other plates.

| Plate | Solid envelope (mm) | Nearest bed edge before brim | Supports |
| --- | --- | ---: | --- |
| [plate-01.3mf](print/plate-01.3mf) | 172.8 × 168.1 × 40.2 | 13.6 mm | Off |
| [plate-02-supported.3mf](print/plate-02-supported.3mf) | 152.9 × 183.0 × 28.0 | 8.5 mm | On |
| [plate-03-supported.3mf](print/plate-03-supported.3mf) | 149.2 × 130.2 × 8.8 | 25.4 mm | On |

Across these plates the nearest extruding G-code centreline to a bed edge, including the brim, is 5.8 mm.

Start with the optional [fit trial](print/fit-trial.3mf). It contains the [editable coupon](print/fit-coupon.turnery.json) and one keyboard axle. From the clipped end the bores have 0.15, 0.25 and 0.35 mm clearance per side. Choose a fit that slides by hand with acceptable play. The witness is an extra copy and can be used in the kit.

Remove support from the underside of the knuckles, key banks and pedal toes. Reach the harp openings from either face. Support each slender leg and pin while removing its brim. The lid’s exterior and the back of the music desk face the bed.

## Assembly

![Exploded view](guide/exploded.png)

1. Invert the case. Seat the three square leg tenons and the rectangular pedal-lyre tongue in the underside mortises. Hold them while turning the case upright so the keybed rests on the leg shoulders.
2. Place the four octave banks between the cheeks with their fingers forward and weights aft. Feed the keyboard axle from the bass cheek through all four banks and into the opposite cheek. Centre the outer banks between the cheeks.
3. Drop the sharp rail’s locating pegs into the cheeks. Lower the music desk tongues into the shelf behind it. Press and release the front of each octave. If a bank drags, check the bore edges and compare the fit trial.
4. Lower the harp plate onto its two locating posts inside the rim. Support the lid, line up its short knuckles with the case knuckles, and insert the lid pin from the tail toward the keyboard.
5. Hold the lid at about 45°. Bring the stay in from the treble side, square toe down, then lower it into the harp shoe. Lower the lid to 30° until the bevel bears inside the socket rim.

## Disassembly

Support the lid at 45°, lift the stay 24 mm and move it out to the treble side before lowering the lid. To remove the lid, support it, pull the hinge pin toward the tail and lift. Lift out the harp plate. Remove the music desk and sharp rail before withdrawing the keyboard axle and lifting out the banks. Invert the keybed to remove the gravity-seated legs and lyre.

## Mechanism views

![Sliced extrusion paths](guide/slice.png)
Plate 02 G-code at Z = 0.2 / 3.8 / 18.2 mm. Brown paths are support, dark paths are perimeters.

![Four banks on their common axle](guide/keyboard.png)
Four banks on their common axle

![Third octave depressed 5°](guide/pressed.png)
Third octave depressed 5°

![Lid closed with the stay removed](guide/closed.png)
Lid closed with the stay removed

![Lid, stay and harp seats](guide/harp.png)
Lid, stay and harp seats

Verification covers native CAD and sliced toolpaths. Physical print fit, assembly and service life remain untested.
