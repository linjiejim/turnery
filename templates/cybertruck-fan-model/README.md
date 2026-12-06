# Cybertruck desktop model · 1:32

[简体中文](README.zh-CN.md)

An unofficial fan model, independently drawn in Turnery. The four doors lift off their pintles, the roof lifts away from the five-seat cabin, and a second pin locks the folding tailgate. The kit has 30 printed pieces and eight purchased fasteners. **Physical print and fit are untested.**

![Assembled model viewed from the front, showing the folded roof, front light bar and polygonal wheel openings](preview.png)

## Proportions

The body is 177.6 mm long over the bumpers, 63.5 mm wide across the arch cladding and 56.9 mm high at the roof trim. The mirrors span 74.1 mm. The wheel centers are 113.6 mm apart, with the front axle 27.45 mm behind the nose. The tail lamp and screw heads project beyond the body envelope.

Tesla’s published dimensions divided by 32 give a 177.59 mm length, 63.49 mm mirrorless width, 56.06 mm medium-setting height and 113.59 mm wheelbase. The full-size bed scales to 57.0 × 40.5 mm at the floor. Between this kit’s headboard and rear floor edge, the liner provides 51.65 × 40.34 mm. The bulkhead, pin barrels and supports take up the difference. All printable surfaces, joints and illustrations were made for this model. [Tesla design configurator](https://www.tesla.com/cybertruck/design) · [Cybertruck Owner’s Manual — exterior and cargo-bed dimensions](https://www.tesla.com/ownersmanual/cybertruck/en_us/GUID-12A976DD-EB60-431B-AFF1-5A37E95006DB.html)

## Print list

Open a file from the [print folder](print) at 100% in millimetres. Each 3MF contains one solid resting on the indicated face. Left and right refer to a person seated facing forward. LF, RF, LR and RR are the four door positions.

| File stem | Qty | Suggested color | First layer / setup |
| --- | ---: | --- | --- |
| underframe | 1 | Charcoal | Underside down. Support the arches and wheel journals. |
| nose, bed | 1 each | Satin silver | Locating feet down. Support the overhanging bodywork. |
| bed-liner | 1 | Charcoal | Front end down, headboard on the plate. Enable support. |
| tailgate | 1 | Satin silver | Flat exterior panel down. Support the return and pin barrels. |
| front-light, rear-light | 1 each | White, red | Lens face down. Support the two small hooks. |
| cockpit | 1 | Graphite | Floor down. Support the dashboard and seat overhangs. |
| canopy, roof-trim | 1 each | Smoke, silver | Rear end down. Use support and a 4 mm brim on the tall narrow parts. |
| lf-door, rf-door, lr-door, rr-door | 1 each | Satin silver | Trailing edge down. Support the hinge shoulders and front mirrors. |
| lf-glass, rf-glass, lr-glass, rr-glass | 1 each | Smoke | Trailing edge down. Use support and a 4 mm brim. |
| wheel, aero-cover | 4 each | Tire black, gunmetal | Inner circular face down, outer detail up. Supports off. |
| keeper | 4 | Gunmetal | Long chord flat down, supports off, 4 mm brim. |
| M3 × 16 flanged button screw | 4 | Purchased metal | 2 mm hex drive. Use a flange at least 6.7 mm in diameter. |
| M3 hex nut | 4 | Purchased metal | 5.5 mm across flats, 2.4 mm thick. |

The digital slice used a 200 × 200 mm plate, 0.4 mm nozzle, 0.2 mm layers, three perimeters and 15% infill. Use a 2 mm brim unless the table specifies 4 mm. Remove support from bores, mortises and hook pockets before assembly. The largest part footprint is the 177.6 × 64 mm underframe.

## Assembly and service

![Exploded CAD view of the body modules, cabin, four doors and four wheel sets](guide/exploded.png)

1. **Seat the nose and bed.** Hold the chassis with the air intake forward. Lower each pair of rectangular body feet into the matching chassis mortises. The two bridges seat on the frame. Push one long keeper through each body from the left until its head is against the cladding. The pins prevent the upper body from lifting.
2. **Install the lights and bed liner.** Hold each light about 1.2 mm above its final position. Insert both hooks into the fascia and lower the lens behind the retaining lips. Drop the liner into the bed with the tall headboard forward and its two tabs in the floor sockets.
3. **Fit the tailgate.** Set the gate upright with the ribs facing the liner. Align the lower barrel with both bed cheeks and insert a keeper from the left. Insert the fourth keeper through the upper bore to lock it. To load the bed, support the gate, withdraw only the upper pin, then lower the gate until its outer panel bears on both stop ledges. Remove both pins to lift the gate out.

![Rear service view with the side doors open, upper lock withdrawn and gate resting on its stops](guide/service.png)

4. **Seat the cabin and hang the doors.** Place the tray over the two chassis keys with the dashboard forward. The front doors carry mirrors. Hold each door open and lower its blind hinge socket onto the matching sill pintle until its knuckle rests on the thrust pad. Drop the matching side glass into the two beltline slots with its top leaning inboard. Close the doors against their jambs.

![Cabin detail with the roof and glazing withdrawn, showing the steering wheel, touchscreen, front buckets and rear seats](guide/cabin.png)

5. **Close the canopy.** Align all four canopy feet with the cowl and rear bulkhead. Lower it vertically with the long wiper forward on the left. Place the silver surround over the ridge, seating its two pins. Lift the surround by the crossbar. To remove a door, lift off the canopy, open the door about 50° and raise it at least 10 mm clear of the pintle.
6. **Install the wheels.** Slide a nut into each underside trap and hold it there. Slide the tire onto the hollow journal with its recess outward. Seat the seven-spoke cover in the recess. Run the flanged screw through the cover and into the nut until the flange bears on the fixed journal. The wheel should turn freely. To change it, support the nut, undo the screw and slide off the cover and tire.

![Exploded wheel detail with the nut, tire, aero cover and flanged retaining screw](guide/wheel-detail.png)

For a full strip-down, remove wheels and nuts, lift off the roof and doors, lift out the cabin and liner, and withdraw the gate pins. Lift each lamp about 1.2 mm before drawing it out of the fascia. Pull the two chassis keepers sideways before lifting the body modules. The four keepers are interchangeable.

## Edit and check

Open [the native assembly](cybertruck.turnery-asm.json). Set `doorAngle` from 0 to 55 degrees. Move `gate` from 0 to 0.5 to withdraw the travel lock, then from 0.5 to 1 to fold the gate through 90 degrees. With the doors and gate closed, set `spread` to 1 for the exploded layout. Return it to 0 to operate the joints.

The shared `fit` parameter is radial clearance in millimetres. At the default 0.24, a 5.6 mm journal runs in a 6.08 mm wheel bore, a 3.2 mm pintle in a 3.68 mm socket, and a 2.8 mm keeper in a 3.28 mm bore. The wheel and cap stack has 0.48 mm total axial play. Try 0.35 in [kit.params.json](kit.params.json) and rebuild the wheel. Its bore becomes 6.30 mm while its 27.8 mm outside diameter stays constant. Re-export changed parts before slicing. The supplied 3MFs use the default fit.

Digital checks covered the closed, open and exploded assemblies, each door’s swing, wheel rotation, tailgate pin withdrawal and folding, and removal of an open door. The stop ledges meet the gate at horizontal. Printer calibration, material shrinkage, surface finish and wear still need a physical build.
