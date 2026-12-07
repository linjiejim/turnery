# Falcon 9 desktop sculpture

English · [简体中文](README.zh-CN.md)

Seven solid pieces make a 269.7 mm desktop sculpture on a 68 mm plinth. The main break is the seam just below the dark waist. Lift there to separate the upper display section from the long column. The folded leg shapes and stamped grid panels are fixed surface details.

| Assembled | Exploded |
| --- | --- |
| <img src="guide/assembled.png" alt="Assembled sculpture with the rounded crown, dark waist, tapered heel reliefs and three-arc plinth" height="490"> | <img src="guide/exploded.png" alt="Seven vertically separated parts numbered from the plinth (1) to the crown (7)" height="490"> |

## Parts and print plates

Print one of each numbered part. Each 3MF contains separate, named objects in millimetres, already upright and spaced on the bed. The three plates group the parts by filament. The assembly uses gravity and sliding joints throughout.

| No. | Part | Qty | Plate | Face on bed |
| --- | --- | ---: | --- | --- |
| 1 | Three-arc plinth | 1 | [Slate](print/slate.3mf) | Broad circular underside |
| 2 | Folded heel | 1 | [Graphite](print/graphite.3mf) | Closed flat end, four reliefs up |
| 3 | Ivory column | 1 | [Ivory](print/ivory.3mf) | End with four open rebates, two keys up |
| 4 | Lozenge waist | 1 | Graphite | Blind seats down, keys up |
| 5 | Pleated stem | 1 | Ivory | Narrow flat end down, pleated shoulder up |
| 6 | Graphite window band | 1 | Graphite | Flat face down, three window tabs up |
| 7 | Rounded cap | 1 | Ivory | Window notches down, rounded tip up |

The default plates slice on a 200 × 200 mm bed with 200 mm of Z travel. The tallest object is the 156 mm keyed column. The reference slice used a 0.4 mm nozzle, 0.20 mm layers, three perimeters, 15% gyroid infill and supports off. Use a 5 mm brim on the ivory plate for the tall column. Clear brim material from the contact faces and the entrances of the reliefs.

## Assemble and take apart

<img src="guide/details.png" alt="Four CAD close-ups. A shows the heel in the plinth, B the two keys exposed below the waist, C the blind lozenges and D the crown lifted from the window band." width="820">

1. **Seat the heel (A).** Set the plinth flat. Lower the smooth end of the heel between the three arcs until its whole bottom rests on the central dais.
2. **Lower the column (A).** Line up the four open rebates in the white column with the four leg reliefs. Lower it straight down onto the heel shoulder. Guide the column by its white surface and leave the slender relief tips free.
3. **Join at the waist (B, C).** Match the wide and narrow keys on the column with the blind seats under the waist. Lower the waist until its shoulder rests flat. The dark panels sit nearest the seam. Seat the pleated stem on the second, differently spaced pair of keys.
4. **Seat the crown (D).** Lower the window band onto the two short keys at the pleated shoulder. Match all three cap notches to the window tabs, then lower the cap until the narrow dark rim is even.
5. **Separate the main sections (B).** Steady the column. Cradle the underside of the waist with one hand, steady the pieces above it with the other, and lift vertically by more than 6 mm to clear both keys. Keep the upper stack upright while moving it. To unpack the entire kit, lift off 7, 6, 5 and 4 individually, then lift 3 more than 32 mm to clear the heel reliefs. Lift 2 out of the plinth. Carry the assembled sculpture by its plinth.

<img src="guide/undersides.png" alt="Two underside views. E shows the solid bottom of the heel. F shows the unequal blind seats in the waist." width="820">

The heel has a closed underside (E). The waist has two shallow, off-centre seats (F). At the main seam the default clearance is 0.25 mm on each side of each key and 0.50 mm above its tip. The shoulders carry the weight. All seven exported parts are single closed solids. **Physical fit and handling remain untested.**

## Change the model

Open the [native assembly](falcon9-display.turnery-asm.json). Set its local parameter `spread` to **1** for the numbered exploded view, or **0** to seat the parts. In the [shared parameters](display.params.json), reduce `column` from **150** to **130 mm**. The assembled height changes from **269.7** to **249.7 mm** while the waist, both keys and the crown follow the column shoulder. The 3MF plates contain the default dimensions. Export the changed parts upright to slice an edited model.

The shared `fit` parameter sets the side clearance at the keys, exterior rebates and plinth stops. The assembly measures the wide key's flank and roof gaps. Its seven interference checks compare each piece with the rest of the sculpture.

The silhouette, light and dark proportions, folded exterior reliefs and rounded crown draw on the official display-model photographs. All parts, joints and illustrations were drawn for this template. [SpaceX Store exterior photographs](https://shop.spacex.com/products/spacex-f9-model)
