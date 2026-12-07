# Mesa trailster

[English](README.md) · [简体中文](README.zh-CN.md)

An original civilian open trail car at approximately 1:24. Thrust sleeves on the tub set the wheel endplay. Two common axles also retain the tub on the ladder chassis. Each door has its own removable hinge pin and a follower in the lower bearing’s sector slot.

Default assembled envelope (X × Y × Z) 156.0 × 87.0 × 66.6 mm.

![Mesa trailster](preview.png)

## Adjustments and motion

Set leftDoor and rightDoor independently from 0 to 65°. The follower contacts opposite ends of the sector at closed and full-open positions. The spin parameter turns all four wheels. Each printed wheel has an independent journal. The default tyre’s swept radius is under 19.5 mm, inside a 21.5 mm arch. The inboard thrust sleeve leaves 0.30 mm at the wheel.

Set `spread` to 1 for the exploded view and 0 to assemble. The shared `fit` is clearance per side. The default is 0.25 mm, with rebuilds at 0.18 and 0.32 mm. Re-export mating parts after editing. The supplied plates use the defaults.

The `tread` parameter controls the lug count per shoulder. The two rows are half a pitch apart. Rebuilds cover 10, 12 and 16 lugs per row.

## Bill of materials

Every component is printed. Up refers to the native part axes. The 3MF files already place each part on its print face. Objects carry part names for separate colour runs.

| Part | Qty | Colour | Print up | Reference supports |
| --- | ---: | --- | --- | --- |
| [Right door](parts/right-door.turnery.json) | 1 | sage | -Y | Off |
| [Door hinge pin](parts/hinge-pin.turnery.json) | 2 | charcoal | +Z | Off |
| [Keeper](parts/keeper.turnery.json) | 4 | cream | +X | Off |
| [Left door](parts/left-door.turnery.json) | 1 | sage | +Y | Off |
| [Through-axle](parts/axle.turnery.json) | 2 | cream | +Z | Off |
| [Trail wheel](parts/wheel.turnery.json) | 4 | tyre black | +Z | Off |
| [Ladder chassis](parts/chassis.turnery.json) | 1 | charcoal | +Z | On |
| [Tub and wings](parts/tub.turnery.json) | 1 | sage | +Z | On |
| [Raked windscreen](parts/windscreen.turnery.json) | 1 | charcoal | +Z | On |
| [Dash and steering wheel](parts/instrument-panel.turnery.json) | 1 | charcoal | -X | On |
| [Lamp panel and grille](parts/nose.turnery.json) | 1 | cream | -X | On |
| [Bucket seat](parts/bucket-seat.turnery.json) | 2 | tan | +Z | On |

## Slicing and fit trial

The reference slice uses PrusaSlicer 2.9.7, a 200 × 200 mm bed, 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% infill, a 3 mm brim and PLA settings of 210/60 °C. Preserve the saved arrangement. On supported plates use snug supports at 45°, including under bridges. Switch supports off on the other plates.

| Plate | Solid envelope (mm) | Nearest bed edge before brim | Supports |
| --- | --- | ---: | --- |
| [plate-01.3mf](print/plate-01.3mf) | 177.8 × 132.1 × 12.0 | 11.1 mm | Off |
| [plate-02-supported.3mf](print/plate-02-supported.3mf) | 179.0 × 179.4 × 30.7 | 10.3 mm | On |
| [plate-03-supported.3mf](print/plate-03-supported.3mf) | 24.0 × 19.5 × 20.9 | 88.0 mm | On |

Across these plates the nearest extruding G-code centreline to a bed edge, including the brim, is 7.2 mm.

Start with the optional [fit trial](print/fit-trial.3mf). It contains the [editable coupon](print/fit-coupon.turnery.json) and one through-axle. From the clipped end the bores have 0.15, 0.25 and 0.35 mm clearance per side. Choose a fit that slides by hand with acceptable play. The witness is an extra copy and can be used in the kit.

Clear supports under the wings and floor, across the windscreen, and around the dash and seat bases. Check the axle bores, thrust sleeves, lower hinge bearings and sector slots for residue. Remove brim from the doors, wheels and pins before assembly.

## Assembly

![Exploded view](guide/exploded.png)

1. Lower the tub over the ladder chassis with its lugs straddling both bearing blocks. Face the flat inner sides of the wheels toward the thrust sleeves and the recessed wheel discs outward. Feed each axle through the first wheel, the aligned tub and chassis bearings, and the second wheel. Drop a keeper narrow end first through the exposed axle slot.
2. Lower the dash into the empty cabin and slide its two pegs forward into the cowl. Seat the buckets with their reclined backs aft. Push the grille pegs into the nose, then drop the windscreen feet into the top of the cowl with the frame raked toward the cabin.
3. Hold each door near closed with its knuckle forward and pull outward. Lower the follower into the sector. Feed the pin down through the door and lower bearing. Turn the pin so its transverse keeper can be inserted with the broad head toward the rear. Repeat on the other side.
4. Turn all four wheels and inspect the door-to-wing clearance at closed, about 30° and fully open. Stop at the sector ends. If motion binds, clear any brim or support remnants from the journals, thrust faces and sector slots.

## Disassembly

Pull each door keeper rearward, withdraw the pin upward and lift the door vertically out of its sector. Remove the windscreen, slide the dash about 4.8 mm aft, then lift it before removing the seats. Pull the grille forward. To separate the complete tub from the chassis, remove both axle keepers and axles, slide the wheels outward and lift the tub.

## Mechanism views

![Sliced extrusion paths](guide/slice.png)
Plate 02 G-code at Z = 0.2 / 5.2 / 15.2 mm. Brown paths are support, dark paths are perimeters.

![Chassis, axles and keepers](guide/axles.png)
Chassis, axles and keepers

![Door hinge, pin and sector follower](guide/hinge.png)
Door hinge, pin and sector follower

![Both doors at 30°](guide/intermediate.png)
Both doors at 30°

![Both doors at 65°](guide/open.png)
Both doors at 65°

Verification covers native CAD and sliced toolpaths. Physical print fit, assembly and service life remain untested.
