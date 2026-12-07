# Chestnut rocking horse

[English](README.md) · [简体中文](README.zh-CN.md)

A chestnut-coloured tabletop rocking horse with separate mane plates, swept tail and dished saddle. Five removable tusk keys secure the mane handle and four stretchers. This display model is non-weight-bearing and has no child-product safety certification.

Default assembled envelope (X × Y × Z) 151.0 × 59.0 × 109.0 mm.

![Chestnut rocking horse](preview.png)

## Adjustments and motion

Set rock between −20.487° and +20.487° to roll the 160 mm radius runners without slip. At 56 mm from centre the circular tread meets a 19.2 mm tangent landing flat. The uniform-solid centre of mass is about 1.6 mm forward of centre and 47.2 mm above the table, below the arc centre. The nearest hoof remains at least 1.49 mm above the table across 81 sampled poses. Nominal runner spacing is 46 mm. Printed mass distribution and surface friction affect the physical swing.

Set `spread` to 1 for the exploded view and 0 to assemble. The shared `fit` is clearance per side. The default is 0.25 mm, with rebuilds at 0.18 and 0.32 mm. Re-export mating parts after editing. The supplied plates use the defaults.

Changing shared `track` from 43 to 49 mm moves the runners and adjusts the lower stretchers and key positions.

## Bill of materials

Every component is printed. Up refers to the native part axes. The 3MF files already place each part on its print face. Objects carry part names for separate colour runs.

| Part | Qty | Colour | Print up | Reference supports |
| --- | ---: | --- | --- | --- |
| [Head and mane](parts/head.turnery.json) | 1 | honey | +Y | Off |
| [Swept tail](parts/tail.turnery.json) | 1 | dark walnut | +Y | Off |
| [Runner](parts/runner.turnery.json) | 2 | dark walnut | +Y | Off |
| [Foreleg](parts/foreleg.turnery.json) | 2 | honey | +Y | Off |
| [Hindleg](parts/hindleg.turnery.json) | 2 | chestnut | +Y | Off |
| [Runner stretcher](parts/lower-stretcher.turnery.json) | 2 | chestnut | +Z | Off |
| [Tusk key](parts/tusk-key.turnery.json) | 5 | pale wood | +X | Off |
| [Shoulder stretcher](parts/shoulder-stretcher.turnery.json) | 2 | chestnut | +Z | Off |
| [Mane plate](parts/mane.turnery.json) | 2 | dark walnut | +Y | Off |
| [Mane cross handle](parts/handle.turnery.json) | 1 | pale wood | +Y | Off |
| [Carved barrel](parts/barrel.turnery.json) | 1 | chestnut | +Y | On |
| [Twin-tenon saddle](parts/saddle.turnery.json) | 1 | saddle brown | -Z | On |

## Slicing and fit trial

The reference slice uses PrusaSlicer 2.9.7, a 200 × 200 mm bed, 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% infill, a 3 mm brim and PLA settings of 210/60 °C. Preserve the saved arrangement. On supported plates use snug supports at 45°, including under bridges. Switch supports off on the other plates.

| Plate | Solid envelope (mm) | Nearest bed edge before brim | Supports |
| --- | --- | ---: | --- |
| [plate-01.3mf](print/plate-01.3mf) | 184.3 × 171.8 × 25.6 | 7.9 mm | Off |
| [plate-02.3mf](print/plate-02.3mf) | 175.5 × 61.0 × 6.8 | 12.2 mm | Off |
| [plate-03-supported.3mf](print/plate-03-supported.3mf) | 123.1 × 32.0 × 30.0 | 38.5 mm | On |

Across these plates the nearest extruding G-code centreline to a bed edge, including the brim, is 5.2 mm.

Start with the optional [fit trial](print/fit-trial.3mf). It contains the [editable coupon](print/fit-coupon.turnery.json) and one shoulder stretcher. From the clipped end the bores have 0.15, 0.25 and 0.35 mm clearance per side. Choose a fit that slides by hand with acceptable play. The witness is an extra copy and can be used in the kit.

Print the broad sides of the runners flat. Preserve the circular tread while removing the brim. The barrel clevises and saddle underside use supports. Clear the mortises through their openings before assembly.

## Assembly

![Exploded view](guide/exploded.png)

1. Drop the tail and neck roots into the rear and front clevises in the barrel. Lower the two saddle tongues to either side of the tail root. Align the square passages through the shoulders and rump.
2. Place the forelegs with the knees pointing forward and the hind hocks facing aft. Slide each short shoulder stretcher through one leg, the barrel and the opposite leg. Keep both heads on the same side and insert the tusk keys from above. The rear stretcher also captures the saddle and tail.
3. Set a runner outside each pair of legs, convex tread down. Pass the two longer lower stretchers through the first runner, both hooves and the opposite runner. Insert their tusk keys from above with the broad heads accessible.
4. Place the mane plates against the neck, locks trailing aft. Insert the short handle through all three square holes and fit its tusk key. On a flat table, tip the model gently onto each landing flat and check that the hooves and key tips stay clear.

## Disassembly

Support the barrel. Lift the handle key and withdraw its handle and mane plates sideways. Lift the other four keys and withdraw the stretchers toward their heads. Move the runners and legs out to either side, lift the saddle vertically, then remove the head and tail.

## Mechanism views

![Sliced extrusion paths](guide/slice.png)
Plate 03 G-code at Z = 0.2 / 5.0 / 18.0 mm. Brown paths are support, dark paths are perimeters.

![Shoulder stretchers through the saddle, neck and tail roots](guide/joinery.png)
Shoulder stretchers through the saddle, neck and tail roots

![Rear landing flat](guide/rear.png)
Rear landing flat

![Forward landing flat](guide/fore.png)
Forward landing flat

Verification covers native CAD and sliced toolpaths. Physical print fit, assembly and service life remain untested.
