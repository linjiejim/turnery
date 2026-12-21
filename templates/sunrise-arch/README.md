# Sunrise arch

[简体中文](README.zh-CN.md) · [Native assembly](sunrise-arch.turnery-asm.json) · [Shared dimensions](arch.params.json)

Ask a friend what will drop first when you pull the gold plate out. Will it be the orange fan or the sun at the crown? Take the fan out through the back and photograph the opening against the light.

![The fan and pull plate hold six windowed stones around a golden keystone](preview.png)

## Test the fit first

Print the [fit plate](print/fit.3mf) with one socket and three trial keys. The corresponding `fork` and `trial1` through `trial3` part files are also in the package, suppressed in the assembly. Trim the brim and any first-layer flare. Lay the parts flat with the same side up. Slide the two-dot key into the socket along the tabletop. Lay a straightedge across the two shoulders and see where it crosses the horizontal slot.

| Key | Horizontal `trim` per side | Slot center relative to the shoulders at the default angle |
| --- | --- | --- |
| One dot | −0.25 mm | 1.78 mm below |
| Two dots | 0 mm | Level |
| Three dots | +0.25 mm | 1.78 mm above |

Choose the key that touches both flanks, comes out easily and puts the slot center closest to the shoulder line. If the two-dot key sits high, try one dot. If low, try three. The tip needs space beneath it. This gauge tests a single joint. Check again on the arch, where errors can accumulate across six stones.

## First print

The [ten-piece plate](print/bridge.3mf) uses default dimensions. Both 3MF files contain geometry only. Export individual parts again after edits. Print each file flat on its back along local +Z, raised details up. Stand the base, stones, key and former upright after printing. Keep all parts separate on the bed.

| Part | Quantity | Flat dimensions in mm |
| --- | ---: | --- |
| Tied base, `sill` | 1 | 149.38 × 33.30 × 27.4 |
| Windowed stone, `stone` | 6 | 20.04 × 22.49 × 23.4 |
| Keystone, `key` | 1 | 21.08 × 27 × 23.6 |
| Fan former, `former` | 1 | 78.90 × 33.79 × 14 |
| Pull plate, `shim` | 1 | 76.90 × 38 × 4 |

Start with PLA, a 0.4 mm nozzle, 0.2 mm layers, three perimeters and 18% gyroid infill. Slicing on a 180 mm square bed with one skirt loop and a 2 mm brim produced no support paths at a 45° automatic threshold. The nearest extrusion on the bridge plate is about 3 mm from the edge. Check your printable area and bed clips. Place seams away from the bearing faces and address any curling of the long sill before assembly.

## Build and release in five steps

1. Stand the base on a level table with the raised arches facing you. Center the pull plate with its grip toward you. Stand the former on the plate, leaving 2 mm at each pier.
2. Steady the former. Place a stone on each slope, alternating sides until there are three per side. Point the small holes toward the outside curve, keep the raised frames forward and line up the backs. Have a friend steady the stones if needed.
3. Lower the key down the center with the three short rays up. Both sloping sides should touch. The tip clears the former by 3.25 mm at the default settings. If it sits crooked or leaves a gap, hold the arch, lift the key and check for burrs. Never hammer it in.
4. Steady the stones and hold the former up. Pull the plate forward 30 mm, lower the former 4 mm, then slide it back 26 mm. Support each piece by hand as it leaves the sill. Move `stage` from 0 to 3 in the assembly to see these moves.
5. To dismantle, slide the former in from the rear, raise it and replace the plate. Steady both halves, lift the key straight up and take the stones off from the center outward. Take the arch apart before moving it.

## Change the rise

Each block spans `2 × half`. All eight bearing joints point to the same center. The sill ties the two sloping seats together. Widen the key by 0.25 mm per side and it sits `0.25 / tan(half)` mm higher. Only the key needs reprinting. Changing `relief` only affects the former. The radial gap defaults to 0.25 mm. Try 0.15–0.40 mm.

After changing `half`, reprint the entire set including gauges. Rise below is measured from the springing line to the top of the inner design circle. The default key tip ends 3 mm above that circle.

| Half-angle | Clear span | Rise of inner arc |
| --- | ---: | ---: |
| 7° | 75.47 mm | 17.20 mm |
| 8° | 82.90 mm | 22.04 mm |
| 9° | 89.10 mm | 27.30 mm |

**No physical print has been tested.** This tabletop demonstrator relies on gravity and friction. Dimensional error, warping or a sideways knock can dislodge stones. Demonstrate self-weight only. Keep small pieces away from young children.
