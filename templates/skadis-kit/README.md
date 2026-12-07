# Pegboard clips and accessories (SKÅDIS-compatible)

English · [简体中文](README.zh-CN.md)

Storage accessories for the IKEA SKÅDIS pegboard. Only the universal clip goes through the board; everything else hangs on the clips. Print a batch of clips once, then swap the accessories around without touching the board.

<img src="preview.png" alt="A 76 × 56 cm SKÅDIS pegboard with shelves, bins, tool racks, hooks, a pen cup and a filament spool arm hung on it" width="600">

## Parts

| Part | File | Clips | Print orientation |
| --- | --- | --- | --- |
| Universal clip | `parts/clip.turnery.json` | — | On its side (side profile on the bed) |
| Bin 76 × 55 × 45 | `parts/bin.turnery.json` | 2 (neighboring slots in one row, 40 apart) | Upright |
| Long bin 156 × 55 × 45, three compartments | `parts/bin-long.turnery.json` | 2 (120 apart in one row) | Upright |
| Pen cup Ø60 × 70 | `parts/cup.turnery.json` | 1 | Upright |
| Tool rack (6 large and 7 small holes for screwdrivers and hex keys) | `parts/rack.turnery.json` | 2 (40 apart) | Upright |
| Plier and scissor rack (5 slots, 13 mm) | `parts/comb.turnery.json` | 2 (80 apart) | Upright |
| Wrench rack (9 slots, 6.5 mm) | `parts/comb-wrench.turnery.json` | 2 (80 apart) | Upright |
| Hammer and glue gun holster (1 slot, 32 mm) | `parts/holster.turnery.json` | 2 (40 apart) | Upright |
| Shelf 116 × 75 | `parts/shelf.turnery.json` | 2 (80 apart) | On its side |
| Long shelf 196 × 75 | `parts/shelf-long.turnery.json` | 2 (160 apart) | On its side, 196 tall as printed |
| Wide hook (headphones, cables), reaches 50 | `parts/hook.turnery.json` | 1 | On its side |
| Long hook (extension cords, hoses, tape measures), reaches 100 | `parts/hook-long.turnery.json` | 1 | On its side |
| Filament spool arm (one 1 kg spool, or rolls of tape) | `parts/spool.turnery.json` | 1 | On its side |
| Pegboard reference (the 76 × 56 board) | `parts/skadis-board.turnery.json` | — | Not printed; only for checking the fit |
| Filament spool reference (Ø200 × 67, 52 bore) | `parts/spool-ref.turnery.json` | — | Not printed; checks that a hung spool touches nothing else |

The assembly `skadis-kit.turnery-asm.json` hangs every accessory on one board with 20 clips. It carries 37 fit checks: every accessory sits on its clips, the clips rest on the board without cutting into it, the accessories stay 4 mm off the board, and a spool hangs on its arm without touching anything else.

## Why they print this way

- **Clips print on their side.** The neck through the board, the locking tab behind it, the support arm and the hook tooth in front are all one side profile, so every load runs along the layers rather than across them. Printed standing up, the neck would cross the layer lines and break there first.
- **Shelves, hooks and the spool arm also print on their side**, so the shelf, the hook arms and the arm bend along the printed lines. A spool arm printed upright has its root on a layer line and would snap under a 1.2 kg spool.
- **Bins, the pen cup, the tool rack and the comb racks print upright.** The braces under the racks are steeper than 45° and land on a flat foot, so they stand without supports.
- The **diamond window** in every back plate has 45° sides, so it prints without supports either way. Its top V sits on the two 45° chamfers of the clip's support arm and centers itself as it goes on.

## Putting it up

1. **Clip onto the board**: hold the clip flat against the board with the neck and tab in a slot and the locating pin in the slot 40 mm below. Lift about 7 mm, push in, and let it drop. The tab hooks behind the board and only comes out when lifted more than 6.5 mm, so a knock won't dislodge it.
2. **Accessory onto clips**: lift the accessory, push its diamond windows over the hook teeth, and let it drop about 7 mm so the back plate's crossbar seats in the clip's hook. To take it off, lift and pull.
3. Accessories on two clips use slots **in the same row**, spaced as in the table (40 / 80 / 120 / 160). Neighboring SKÅDIS rows are offset by 20 mm, so don't hang them across a diagonal.
4. **Spool arm**: hang it first, then slide the spool on from the end of the arm up to the back stop. The arm is 24 × 25 in section and takes any spool with a bore of 38 mm or more.

## Measure before printing

- **Board thickness `T`**: 5.2, a community caliper reading; IKEA doesn't publish it, and it hasn't been checked against a real board here. If yours differs, change `T` in the shared parameter file and every part rebuilds.
- **Slot width**: the clip is 4.6 thick, 0.2 less than the 5 mm slot on each side. If it's too tight or too loose, change `cw`.
- **Room behind the board**: the tab sticks out 4 mm behind the board. SKÅDIS's own wall fittings should leave enough room; check before mounting.
- **Your tools**: the plier rack's slots are 13 wide (`cb_s`), the wrench rack's 6.5 (`wr_s`) and the holster's 32 (`hm_s`; about 45 takes a drill). Measure your handles and shafts first.
- Print one clip and the wide hook to test the fit before printing a batch.

## Changing sizes

Every size is in `skadis-kit.params.json`, shared by the clips and the accessories:

- How clips and accessories fit: `wb` (back plate thickness), `cl` (hook clearance) and `wa` (diamond window size, worked out from the hook tooth).
- Each accessory's size: `bin_*`, `binL_*`, `cup_*`, `rk_*`, `cb_*`, `wr_*`, `hm_*`, `sh_*`, `shL_*`, `hk_*`, `hl_*`, `sp_*`. Window heights and spacings (`*_zc`, `*_ws`) follow from them, and so do the positions in the assembly.
- Comb racks: slot count, width and pitch are `cb_n` / `cb_s` / `cb_p` (the `wr_` set for the wrench rack).
- The tool rack's hole counts, diameters and spacings are its own parameters in `parts/rack.turnery.json` (`n1`, `d1`, `s1`…).
- The long versions and the three comb racks are copies of one part with a different parameter prefix on the same feature tree. For another size, copy the part file, give it a new prefix (`binL_` → `binXL_`, for example) and add that set to the shared parameter file.

## Designing a new accessory

The back plate is `wb` thick with its back at Y = 0. The diamond window is cut in it, centered at height `zc` with half-diagonal `wa`; the top of the plate is at least `wh` above the window's center. Keep the `zd` (3.9 mm) deep space in front of the window empty: the hook tooth sits there, and while hanging or unhooking it travels from 4.5 below the window's center to 11.3 above it. Let the lower part of the accessory reach down so the clip's upright plate takes the moment.
