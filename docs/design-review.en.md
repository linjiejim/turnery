# Review a fit before printing

English · [简体中文](design-review.md)

Ask the Turnery agent “Check if this cable can plug in. Show what the model proves and what I still need to test.” Or ask “Budget the TF-18 front journal clearance and make a trial plate.” The desktop assistant, MCP and CLI use the same tools. The commands below run from the repository root. They use copies in a new temporary folder. If using MCP, open the file with `open_part` and pass the JSON to the named tool.

## Design review

Extract one requirement at a time. Keep the user's numbers separate from design estimates. Use `get_state`, `inspect` and `measure` to identify the feature and confirm the places to measure. Save agreed numeric targets with `check`. The caller supplies the requirement, feature id, selected check ids and next test. `design_review` remeasures them without changing the file. Pass `checks: []` when there is no evidence.

```sh
work=$(mktemp -d)
cp -R templates/sensor-enclosure templates/snap-box templates/tf18-turbofan "$work/"
sensor="$work/sensor-enclosure/enclosure.turnery.json"
box="$work/snap-box/snap-box.turnery-asm.json"
turnery call design_review --part "$sensor" '{"requirement":"Seat the USB-C plug fully","feature":"usb","params":["usb_w","usb_h","usb_z"],"checks":["usb_height","usb_pitch"],"next":"Locate the socket and check the plug housing along the insertion path, then try the cable."}'
review='{"requirement":"Snap in and stay closed","feature":"lid","params":["lift","fit","snap"],"checks":["closed","seated","seam"],"next":"Try the printed pair for insertion, recovery and retention."}'
turnery call design_review --part "$box" "$review"
turnery call set_params --part "$box" '{"set":{"lift":3}}'
turnery call design_review --part "$box" "$review"
turnery call set_params --part "$box" '{"set":{"lift":0}}'
```

- **Enclosure.** The nominal slot is 9.5 × 3.6 mm at Z = 8 mm. CAD measures 3.6 mm between the flats and 5.9 mm between the end arc axes. The model lacks the socket location and plug envelope.
- **Box.** The closed seam has 0.2 mm clearance. At `lift=3` the rigid solids overlap by 6.4 mm³. Insertion needs deflection. These two poses cannot establish snap force or retention.

✓ applies only to the cited CAD check in this pose. Read ✗ as a mismatch and ? as unresolved. Check that each selector and saved target actually addresses the request. An older file without these ids still opens. Inspect it and add appropriate local checks on a copy. A successful call alone says nothing about fit.

## Smart tolerance

Use one basis for both nominal operands, their signed deviations and the optional required gap `minimum`. All inputs are in mm, up to six decimal places. Use `diameter` for diameters, `per_side` for radii and `axial` for lengths. Only concentric fits convert between diameter and per side. Nominals can be numbers or model expressions. Confirm them against CAD before using the budget.

```sh
tf="$work/tf18-turbofan"
asm="$tf/tf18-turbofan.turnery-asm.json"
turnery call measure --part "$tf/parts/fan-case.turnery.json" '{"a":{"face":{"of":"bearing","kind":"cylinder"}}}'
turnery call measure --part "$tf/parts/front-journal.turnery.json" '{"a":{"face":{"of":"land","kind":"cylinder"}}}'
budget='{"unit":"mm","basis":"diameter","space":{"nominal":"2*(journalR+fit)","deviation":{"low":-0.2,"high":0.05,"source":"assumed bore limits"}},"part":{"nominal":"2*journalR","deviation":{"low":-0.05,"high":0.1,"source":"assumed shaft limits"}},"minimum":0.25}'
turnery call fit_budget --part "$tf/parts/front-journal.turnery.json" "$budget"
```

The model gives Ø15.1 and Ø14.6. The deviations and target above are **illustrative assumptions**. Give the source of each interval. Omit `deviation` when unknown. Both sides are needed even if one has explicitly zero error.

The smallest gap is the smallest space minus the largest part. Reverse the limits for the largest gap. Subtract the required minimum from the smallest gap for the margin. Here the diameter gap is 0.50 nominal, 0.20–0.60 at the limits, margin −0.05 mm. The per-side values are half. A negative margin misses the target. A negative gap indicates interference. This 1D model excludes alignment, deformation and statistical yield.

## Test coupon

```sh
turnery call test_coupon --part "$asm" into="$work/trial"
plate="$work/trial/coupon.turnery-asm.json"
turnery check "$plate"
turnery export "$plate" "$work/trial.3mf"
```

This tool opens a separate native project in a new or empty folder. It supports the TF-18 front bearing interface with its shared dimensions and original feature layout. The three hubs reuse the revolved section and through cut. The same keyed journal, including its chamfers, serves all three. The surrounding vanes and case are omitted. Each snapshot freezes its inputs. Regenerate after edits.

1. Print with +Z up. Keep material, orientation, layer height, wall settings and cleanup consistent with the final parts. Inspect the sliced perimeters, through bores, keyway and small marker holes. One, two and three dots mean `fit − 0.05`, `fit`, `fit + 0.05` mm per side. Only the bore varies at the interface.
2. Use the same journal in each. Record insertion, binding through a turn and play. Choose the least play that turns freely. If none works, revise the range and repeat. This local trial cannot establish full assembly alignment.
3. For a **simulated choice** of three dots at the defaults, set `fit=0.30` in the copied source project. Recheck the shared dimensions, other interfaces, assembly and budget. Re-export affected parts. The original template and earlier plate stay unchanged.

```sh
turnery call set_params --part "$asm" '{"set":{"fit":0.30}}'
turnery check "$asm"
turnery call fit_budget --part "$tf/parts/front-journal.turnery.json" "$budget"
turnery call test_coupon --part "$asm" into="$work/trial-2"
```

The front gap becomes 0.30 mm per side. With the same assumptions the diameter margin becomes +0.05 mm. Slicer output estimates toolpaths. Only measurements on prints can establish the physical fit.
