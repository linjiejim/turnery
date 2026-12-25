# TF-18 cutaway turbofan

English · [简体中文](README.zh-CN.md)

Turn the striped spinner gently. The teal fan, booster and last turbine turn together. Hold the spinner and roll the fluted amber rim through the window. The two amber compressor rotors and the first turbine now turn together. The guide rows, annulus and cases stay on the stand. Small dots of paint in the spinner groove and paired rim flutes help track a revolution.

This is a hand-operated teaching model, about 196 × 107 × 119 mm on its stand. Keep it at slow finger speed. No motor, air drive, heat, fuel, pressure or propulsion. The positions and proportions are simplified for printing and visibility.

![Inlet and open core](preview.png)

## Follow the two shafts

Open [the assembly](tf18-turbofan.turnery-asm.json). Change `lp` to 75°, then `hp` to 40°. Each angle is independent. Set `spread` to 1 for the parts layout and back to 0 for motion. The layout moves pieces aside to make them visible. For physical removal follow the order below.

![Longitudinal section through both shafts](guide/axial.png)

- The fan feeds two visible paths. Outside the splitter is the short bypass duct. Inside it the booster leads to alternating fixed and rotating compressor rows, the cut-open double liner, a guide row, the HP turbine, another guide row and the LP turbine.
- **LP** — A 7 × 8 mm bar drives the fan, booster and last turbine through matching flats. Two round end journals turn in the frames. The long round sleeve between booster and turbine supports the HP tube. Both cones trap the stack with removable fork keys.
- **HP** — A hollow hex tube carries C2, C3 and the HP turbine. It rides on two short lands with relief between. The stepped hubs pass through the fixed rows. The first compressor stator and interstage guide limit travel. The fluted rim is a finger grip for the model.
- **Fixed** — Two square rails through six case sections keep the stators and liner from following the shafts. The aft saddle captures the exhaust lug.

The workbench shows ideal angular coupling. When you reverse direction on the print, expect a little free movement until the flats engage the discs. Hold the idle input lightly to tell frictional drag from a keyed connection.

The layout follows NASA Glenn’s [turbofan section](https://www.nasa.gov/aeronautics/aeronautics-stem/bga/turbofan-engine/), [slow rotation](https://www.grc.nasa.gov/WWW/K-12/airplane/Animation/turbtyp/etft.html) and [turbine rows](https://www.nasa.gov/aeronautics/aeronautics-stem/bga/power-turbines/). These illustrate the bypass, concentric shafts and alternating rows. The stage counts, blade shapes, journal sizes and hand controls belong to this model. No specific engine is reproduced.

## Print and check the fit

Start with the optional [fit trial](print/fit-trial.3mf). The [coupon](print/fit-coupon.turnery.json) has three columns. With the clipped corner at top left they allow 0.20, 0.25 and 0.30 mm per side from left to right. Try the front journal in the top holes, the [hex sample](print/hex-sample.turnery.json) in the middle and the bar and rail in the lower slots. Slide the [round sample](print/round-sample.turnery.json) over the bar and turn the hex sample on it. The full bar, front journal and one rail can go into the model. Omit their duplicates below if reused.

To test the front journal alone, [generate three marked hubs and a shared journal](../../docs/design-review.en.md) from the current assembly. Try turning the same journal in each bore. Set the chosen radial clearance in `fit` on a copy and recheck every affected interface.

Choose a sliding fit that moves without binding and has little play. `fit` in [engine.params.json](engine.params.json) defaults to 0.25 mm per side. The supplied plates use the defaults. Re-export mating parts and the test pieces after edits. The middle column follows `fit`, with 0.05 mm less on the left and 0.05 mm more on the right. Blade count is local to each disc. Keep the fork slots clear and remove first-layer flare without rounding the flats. Test both keys off the model. If a leg cracks or stays bent, replace the key.

| 220 × 220 mm plate | Pieces | Contents | Outer brim |
| --- | ---: | --- | ---: |
| [01 · Frame](print/01-frame.3mf) | 7 | Stand, bar, two square rails, twin lines, two keys | 2 mm |
| [02 · Ducts](print/02-ducts.3mf) | 4 | Fan, fan frame, bypass half-cowl, exhaust frame | 2 mm |
| [03 · Fixed rows](print/03-stators.3mf) | 5 | S1, S2, annulus, nozzle guide, interstage guide | 2 mm |
| [04 · Rotating parts](print/04-spools.3mf) | 11 | Booster, C2, C3, two turbines, two cones, three journals, HP tube | 8 mm |

There are 26 designs and 27 pieces. Each object is individually selectable. Keep the saved positions and the local +Z print direction. Lay the bar, rails, lines and keys flat. Stand discs and casings on their broad print ends, cones base down and sleeves upright. Use the wide brim on plate 04 to stabilise the tall narrow sleeve. Keep all sliding surfaces free of support scars.

Reference slice in PrusaSlicer 2.9.7 with PLA at 210/60 °C, 0.4 mm nozzle, 0.20 mm layers including the first, three perimeters, 15% infill, supports and skirt off. Use Classic perimeters on 04 and the trial, Arachne on 01–03. The trial uses a 2 mm brim. Check your own slicer preview and first layer before printing.

## Glue-free assembly and service

![Exploded assembly](guide/explode.png)

1. Work off the stand. The bar’s arrow points towards the inlet. Fit the spinner and pinch the longer key through the spinner and bar until both shoulders emerge. Check that the legs spring apart. Slide the fan on from the rear with its flat print face towards the exhaust, then the 10.7 mm front journal and fan frame. The lip faces forward.
2. Seat the two square rails in the fan frame, one below the centre and one on the far side. Slide the bypass half-cowl onto them, large end first. Slide the one-dot booster onto the bar. From here the print faces of the core rows face the inlet. The dot marks on the rotor backs face aft.
3. Slide the long round journal onto the bar and the hollow HP tube over it. Slide S1 onto the rails, C2 with the fluted rim onto the hex, S2 over the shoulder of C2, then C3 onto the hex. Both stepped hubs point aft. S1 has the smaller centre hole.
4. Pass the annulus and nozzle guide over the long C3 shoulder onto the rails. Fit the two-dot HP turbine on the hex, then the interstage guide on the rails. Fit the three-dot, tip-banded LP turbine on the bar. Add the 8.7 mm rear journal.
5. Seat the wide end of the twin lines in the fan frame. Slide the exhaust frame over the rear journal, both rails and the rear line tab. Slip the tail cone on wide end first. Pinch the shorter key through the aligned slots and check both catches. Never force the stack to close.
6. Lower onto the saddles with the lug in the rear notch. Turn each input gently with the other held still. Stop at any scrape. Check the rail seats, disc order, end faces and brim residue. Use the rim and spinner, keeping fingers out of the blade rows.
7. For service, lift off the stand and align the rear key horizontally. Pinch its fork, pull by the head, then remove the cone and exhaust frame aft. Move the lines 5 mm aft and lift them out to the near side. Remove the rear journal, LP turbine, interstage guide, HP turbine, nozzle guide, annulus, C3, S2, C2 and S1 aft in order. Slide off both long sleeves, booster, cowl and rails. Remove the fan frame, front journal and fan before releasing the nose key.

**Digital checks only.** Nominal radial running clearance is 0.25 mm. The LP stack has 0.35 mm to each frame and the HP rotor stack has 0.40 mm forward and 0.30 mm aft at the stops. The assembled meshes were checked every 2° through separate full LP and HP turns and a counter-rotating sweep. Removal was sampled every 0.5 mm with the key legs modelled pinched. These checks cover rigid geometry at nominal alignment. No physical print or wear test has been made. Grip, key flex, sag, friction and tolerance accumulation still need a bench trial.
