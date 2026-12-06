# TF-18 cutaway turbofan

English · [简体中文](README.zh-CN.md)

The model uses 21 part designs for 24 printed pieces, including the twin-saddle stand. The assembled display measures approximately 181 × 107 × 119 mm. The fan turns by hand. Three compressor rotors, the annular combustor liner and two turbine stages slide off the display shaft. The flow path follows the layout in [NASA Glenn's turbofan diagram](https://www.grc.nasa.gov/www/k-12/airplane/aturbf.html).

## View and print

- Set the assembly's `spread` to 1 to separate the stages, or 0 to close them. Edit `blades` in a rotor file to change its blade count.
- Export each file under `parts/` as STL or 3MF. Print four copies of `dowel` and one of every other part. The local XY base in each file is its print face. The long shaft prints on its side, the cross keys lie flat and the cutaway case stands on end.
- The default parts fit across three 200 × 200 mm plates. The slicing reference uses PLA, a 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% infill, a 3 mm brim and no supports. The brim is particularly helpful on the cross keys and dowels.
- The shared `fit` parameter sets sliding clearance per side and defaults to 0.25 mm. The fan has 0.35 mm of total axial play. Export the mating parts again after changing the fit. Slicing and clearance checks are digital. Actual fit depends on the printer and filament.

## Assembly

1. Slip the fan over the round journal inside the fan case, with its print-bed face toward the exhaust. Insert the arrow end of the shaft into the spinner and fit the forward cross key. Feed the shaft through the fan and case from the inlet.
2. Slide C1, S1, C2, S2 and C3 onto the shaft from the rear, with the engraved codes facing the exhaust. Fit the liner with its short struts forward, then G (nozzle guide vanes), H (high-pressure turbine) and L (low-pressure turbine).
3. Fit two dowels to each end of the core case. Seat its wider end in the two sockets in the fan case. Fit the forward square tab of the twin service lines into the remaining square socket.
4. Slide on the exhaust frame, engaging the aft dowels and the aft service-line tab. Seat the tail cone wide end first and insert the aft cross key. Turn the fan to check that it clears both the inlet and the spinner.
5. Lower the engine onto the saddles with the exhaust lug in the aft notch. To disassemble, lift the engine off the stand and withdraw the aft key. Remove the cone, exhaust frame, service lines and core case, then slide the stages off in order.
