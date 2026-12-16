# Dewdrop balancing butterfly

English · [简体中文](README.zh-CN.md)

Ask a friend which wing will dip. Move only the left drop inward. The right drop weighs exactly as much as before, yet it can pull its wing down. Now move both drops inward and compare how quickly the butterfly rocks.

![Two amber weights hang below openwork wings balanced on the round tip of a stem](preview.png)

## Print four pieces

Open the [assembly](dewdrop-butterfly.turnery-asm.json) to explore the motion. Export the parts individually in their saved print orientations. All dimensions are in mm. Gravity holds the pieces together without glue or hardware.

| Part | Copies | Default size | Face on the bed | Suggested infill |
| --- | ---: | --- | --- | ---: |
| [Ripple stem](parts/stem.turnery.json) | 1 | Ø66 × 92.2 | Round foot, ball up | 15% |
| [Swallowtail wings](parts/wings.turnery.json) | 1 | 147.93 × 95.88 × 5.2 | Flat underside, cone down and body up | 100% |
| [Drop](parts/drop.turnery.json) | 2 | Ø23 × 63.6 | Wide cap, bulb up | 100% |

Use the same type of PLA, a 0.4 mm nozzle, 0.2 mm layers and three perimeters. Each piece fits a 160 × 160 × 160 mm printer individually without supports in the orientation shown. Allow cooling time for the short layers around the necks and tip. Match the material, infill and slicing settings of the two drops.

**Try one socket and one drop first.** Crop a small ring around an inner socket in the slicer, keeping the full 2.8 mm thickness and the bevel underneath. Print that ring and one complete drop. The Ø11 bulb and pilot should both slide through the Ø11.6 bore and the brim should sit flat. Remove any burrs. If the fit is still tight, increase radial clearance `fit` in the [shared parameters](butterfly.params.json) from 0.30 to 0.40 and retry the ring. Remove seam bumps from the ball and cone where they touch.

## Assemble, play and take apart

1. Stand the foot on a level table. Hold the wings by the middle with the segmented body up. Leave space for the hanging drops.
2. Lower both drops through the outer sockets, bulb first, until the brims sit flat. Support the butterfly throughout. One drop alone will unbalance it.
3. Sight through the small hole in the thorax. Lower the cone onto the ball and slowly let go. Press one wingtip down gently and release it.
4. Hold the body level. Lift one drop until the bulb clears the wing, move across one hole and lower it. Try different settings on each side, then move both inward. Keep hold until both drops are in place.
5. To pack it away, lift the butterfly straight off the stem with both drops in place. Pull each drop up through its socket. Keep the wings upright as the caps have no latch.

## Try it in the assembly

- Set `bank` between −17° and 17°. Positive angles lower the right wing. Use `yaw` to turn about the stem. You control these poses manually. The assembly does not solve for equilibrium.
- Return `bank` to zero. Move `left` or `right` from 1 to 0 to lift, transfer and reseat a drop in the inner hole. Try left 0, right 1 and then set `bank` to 16° to see the lean. With both drops seated, move `spread` from 0 to 1 to see step 5. Contact and fit checks flag separation during a transfer or disassembly. Read them again once seated.
- Socket centers sit 32 and 46.4 mm from the pivot. Matching settings balance the two torques. Moving both outward increases roll inertia. With different settings the outer drop has more leverage. To lower the center of mass, change `drop` from 62 to 64 and reprint just the two drops. Try 60–64 for `drop` and 0.25–0.40 for `fit`.

For uniform solid parts at the default dimensions, the moving mass centers about 7.2 mm below the ball center. Staggering the drops gives an estimated static lean of about 16°. This calculation assumes seated caps and ignores friction. Swing amplitude, final tilt and fit still need a physical print test.
