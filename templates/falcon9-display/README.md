# Falcon 9 at SLC-40

English · [简体中文](README.zh-CN.md)

Build the **PACE** scene in 27 pieces, or print **22–27** for just the rocket on its own plinth. The complete display measures **231 × 98 × 361 mm** including the parked walkway. The removable display measures **60 × 54 × 326 mm**. The rocket itself is 318 mm tall.

| At the pad | On the PACE plinth |
| --- | --- |
| <img src="guide/assembled.png" alt="White Falcon 9 beside a narrow strongback and the taller open-frame tower with its walkway parked to the right" height="510"> | <img src="guide/solo.png" alt="Rocket on the small rectangular PACE plinth" height="510"> |

These renders show optional paint in the recessed lettering, stripes and mission marks. Each printed object takes one filament. The skirt is closed, the legs and grids are fixed reliefs and both arms and walkway are integral to the scenery. This is a static display only.

## Print the numbered pieces

Print each plate once at 100% in millimetres. Keep the named objects separate and in the supplied orientations. The numbers in the [exploded view](guide/exploded.png) match the object names in the 3MFs.

| Plate | Objects | Face on the bed |
| --- | --- | --- |
| [Slate](print/slate.3mf) | 01 board, 06 mid deck, 16 roof | Broad flat backs down. The roof slots face up for printing. |
| [Long frames](print/long.3mf) | 02–05 lower tower sides | Flat backs down, raised posts up |
| [Short frames](print/short.3mf) | 07–10 middle and 12–15 upper tower sides | Same as the long frames. All eight are interchangeable. |
| [Truss](print/truss.3mf) | 19 lower and 21 upper strongback | Flat backs down, short arm tips up |
| [Bronze](print/bronze.3mf) | 17–18 side braces, 20 joint plate | Broad flat faces down |
| [Ivory](print/ivory.3mf) | 11 walkway deck, 22 plinth, 24 first stage, 26 second stage, 27 fairing | Deck and plinth flat. Stand 24 and 26 keys up and 27 tip up. |
| [Graphite](print/graphite.3mf) | 23 skirt with folded legs, 25 interstage with grids | Blind seats down, legs and keys up |

The reference slice uses PrusaSlicer 2.9.7, a **200 × 200 × 200 mm** build volume, 0.4 mm nozzle, 0.20 mm layers including the first, three perimeters, 15% gyroid and supports off. Set an **outer brim of 12 mm on ivory and 6 mm on graphite** in the slicer. Use no brim on the other plates. The tallest print is 24 at 182 mm. On the short-frame plate the skirt centreline comes within 0.82 mm of the front and rear bed edges. Check the usable area, clips and purge line on your machine. Split the eight panels across two prints if needed.

Preview the bridges over the blind seats and the five 8.6 mm windows in 11. If your printer struggles with bridging, test the walkway separately and add local removable support under the window roofs as needed. Keep support out of the key seats. Remove brim and first-layer flare before judging fit.

## Assemble without glue

<img src="guide/exploded.png" alt="Exploded assembly with matching 3MF numbers. The rocket lifts off at left, the two-piece truss is in the centre, and four panels form each tower tier at right." width="570">

1. **Orient the board.** Put 01 on a level table with “40” facing you. Put four long frames 02–05 in the square of slots at right, raised ribs out. Hold the tops together while lowering 06 over all four tabs.
2. **Stack the tower.** Add 07–10, then 11 with the windowed end pointing out to the right. Add 12–15 and invert 16 so its slots face down. Seat the shoulders evenly. The corners have a small gap.
3. **Add the backdrop.** Place 17 and 18 on either side of the recess, sloped edges to the rear. Seat the wide foot of 19 behind the recess with its raised posts facing you. Fit 20 across the top and lower 21 into it with the two arm tips facing forward. Leave the tips clear of the rocket.
4. **Build the rocket.** With PACE facing you, slide 22 in from the front between the braces, keeping its base just above the board. Lower it into the 2 mm recess. Dropping 22 straight in from above the tower would catch the joint plate (20). Lower 23 over its unequal keys. With the lettering forward, slide the four rebates in 24 over the folded legs without flexing their tips. Fit 25 with the grids low, then 26 with the raised seam forward. Finish with the pennant on 27 facing you.
5. **Display separately.** Support 22 underneath and steady the stack. Lift 3 mm to clear the recess, move straight forward between the braces and set the plinth flat. For transport, take the sections apart first. Lift 27, 26 and 25 off individually, then raise 24 by at least 42 mm to clear the folded tips. Remove 23, then 22. Unstack the tower and truss from the top down. Never lift the display by a tower, arm or fairing.

<img src="guide/details.png" alt="Fairing and shoulder, interstage keys and recessed grids, folded legs and stepped skirt, and the parked walkway" width="900">

## Fit and editing

Open the [assembly](falcon9-display.turnery-asm.json). With both controls at zero the model is seated. Set **solo** to 1 to move the plinth out in front, or reset it and set **spread** to 1 for the exploded view. Leave the derived offsets `shift` and `rise` on their formulas.

In [shared parameters](display.params.json), change `column` from 176 to 165 mm. The rocket and upper truss both shorten by 11 mm. Try `towerX` between 90 and 100 mm to move the tower and its sockets together. Re-export the individual parts affected by edits. The supplied plates use the defaults.

The wide key between 24 and 25 has **0.25 mm per side** and **0.50 mm above its tip**. The shoulders carry the weight. Try the smaller 25–26 joint first. If a clean joint binds, increase `fit` toward 0.30 mm. If it rocks, try 0.20 mm. Reprint the affected sockets and keep paint off mating surfaces.

The final plates have 27 closed, connected meshes. Weighting the assembled parts by the deposited filament paths, excluding skirts and brims, puts the estimated centre of mass 139.1 mm above the table with 41.4 mm to the nearest footprint edge. On the PACE plinth alone the figures are 135.5 mm and 18.9 mm. This assumes equal filament density, level ground and seated joints. The loose upright sections can tip before the whole base does. **No physical print, fit or tip test has been made.**

## Photographic references

The scene follows the [NASA PACE mission at SLC-40](https://science.nasa.gov/blogs/pace/2024/02/05/weather-delays-launch-of-nasas-ocean-atmosphere-climate-mission/) and the [Falcon 9 Block 5 mission record](https://nextspaceflight.com/launches/details/3440/). All four views below are by SpaceX, archived by NASA Kennedy, from the same pad configuration on 5 February 2024.

- [Front and tower · SPX02_0002](https://images-assets.nasa.gov/image/KSC-20240205-PH-SPX02_0002/KSC-20240205-PH-SPX02_0002~medium.jpg) shows the V braces, raised deck and outward parked walkway.
- [Side · SPX01_0012](https://images-assets.nasa.gov/image/KSC-20240205-PH-SPX01_0012/KSC-20240205-PH-SPX01_0012~medium.jpg) shows the taper of the strongback, dark lower reliefs, grid positions and vertical lettering.
- [Shoulder · SPX02_0006](https://images-assets.nasa.gov/image/KSC-20240205-PH-SPX02_0006/KSC-20240205-PH-SPX02_0006~medium.jpg) shows the split line, flared heel and rounded fairing.
- [Head-on · SPX01_0005](https://images-assets.nasa.gov/image/KSC-20240205-PH-SPX01_0005/KSC-20240205-PH-SPX01_0005~medium.jpg) shows the mission markings, crossbars and lower frames.

The tower spacing is compressed for a desktop. Thin latticework is thickened, the grids have solid backs and the site perimeter, cables and weathering are omitted. The photos are visual references only and are not bundled.
