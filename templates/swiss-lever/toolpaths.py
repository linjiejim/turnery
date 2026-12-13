"""Measure separate, unrotated trial parts sliced with print/slicing.ini (absolute XYZ and E)."""

import json
import sys
from pathlib import Path

import numpy as np
import shapely as geo
from shapely.affinity import rotate, translate

LEVELS = (0.2, 1.6, 3.0)


def extrusions(path, levels):
    layers = {height: [] for height in levels}
    x = y = e = 0.0
    z = width = None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(";Z:"):
            z = float(line[3:])
        elif line.startswith(";WIDTH:"):
            width = float(line[7:])
        elif line.startswith("G92 E"):
            e = float(line.split()[1][1:])
        elif line.startswith(("G2 ", "G3 ", "G91", "M83")):
            raise ValueError("Use linear moves and absolute axes with absolute extrusion")
        elif line.startswith(("G0 ", "G1 ")):
            fields = {
                word[0]: float(word[1:])
                for word in line.partition(";")[0].split()[1:]
                if word[0] in "XYE"
            }
            a, b, c = fields.get("X", x), fields.get("Y", y), fields.get("E", e)
            if z in layers and c > e and (a, b) != (x, y):
                assert width and 0 < width < 1
                layers[z].append((x, y, a, b, width))
            x, y, e = a, b, c
    return {z: np.asarray(lines) for z, lines in layers.items()}


def read_moves(path):
    layers = extrusions(path, LEVELS)
    offset = np.zeros(2)
    if path.stem == "lever":
        source = Path(__file__).parent / "parts" / "lever.turnery.json"
        sketch = json.loads(source.read_text(encoding="utf-8"))["features"][0]
        corners = np.array(sketch["shapes"][0]["points"])
        offset = (corners.max(axis=0) + corners.min(axis=0)) / 2
    return {z: register(lines, offset) for z, lines in layers.items()}


def register(lines, offset):
    # Slicers may centre an asymmetric part on the paths instead of its CAD
    # bounding box. Register on the innermost perimeter of the running bore.
    starts = lines[:, :2]
    centre = (starts.min(axis=0) + starts.max(axis=0)) / 2 - offset
    for _ in range(3):
        r = np.linalg.norm(starts - centre, axis=1)
        points = starts[r < r.min() + 0.32]
        assert len(points) >= 10
        centre = np.linalg.lstsq(
            np.c_[2 * points, np.ones(len(points))], (points**2).sum(axis=1), rcond=None
        )[0][:2]
    lines[:, :4] -= np.tile(centre, 2)
    return lines


def cut(lines, lo, hi):
    ends = lines[:, :4].reshape(-1, 2, 2)
    near = ((ends.min(axis=1) < hi) & (ends.max(axis=1) > lo)).all(axis=1)
    assert near.any()
    return geo.union_all(geo.buffer(geo.linestrings(ends[near]), lines[near, 4] / 2, quad_segs=6))


def audit(directory):
    samples = {
        n: read_moves(directory / (n + ".gcode"))
        for n in ("gauge", "lever", "pinion", "fourth", "escape")
    }
    for z in LEVELS:
        gauge = cut(samples["gauge"][z], [-16, -3], [16, 3])
        bores = [2 * gauge.distance(geo.Point(x, 0)) for x in (-12, 0, 12)]
        slot = cut(samples["lever"][z], [19, -3], [21, 3])
        width = 2 * slot.distance(geo.Point(20, 0))
        fork = cut(samples["lever"][z], [-15, -20], [-3, -9])
        tooth = cut(samples["escape"][z], [24, -7], [32, 7])
        entry = translate(rotate(fork, -7.5, origin=(0, 0)), 35).distance(
            rotate(tooth, -29.4, origin=(0, 0))
        )
        pinion = cut(samples["pinion"][z], [-11, -11], [11, 11])
        fourth = cut(samples["fourth"][z], [-13, 29], [13, 36])
        mesh = rotate(pinion, 15, origin=(0, 0)).distance(translate(fourth, 0, -42))
        print(z, *[round(v, 4) for v in [*bores, width, entry, mesh]])
        assert 3 < bores[0] < bores[1] < bores[2] < 3.4
        assert 3 < width < 3.3 and 0 < entry < 0.15 and 0.08 < mesh < 0.25


def bracelet(directory):
    # Unrotated, separately centred parts. G-code Z is the TOP of a layer.
    def layers(name, count):
        heights = [i / 5 for i in range(1, count + 1)]
        table = extrusions(directory / (name + ".gcode"), heights)
        for lines in table.values():
            assert len(lines) > 0, name
            lines[:, :4] -= 128
        return table

    def radius(lines, x, y, extent=3):
        region = cut(lines, [x - 1, y - extent], [x + 1, y + extent])
        return region.distance(geo.Point(x, y))

    key = layers("claspKey", 36)
    width = (
        max(
            cut(lines, [-2, -4], [2, 4]).intersection(geo.box(-2, -4, 2, 4)).bounds[3]
            for lines in key.values()
        )
        * 2
    )
    cross = min(2 * radius(lines, -52, 0) for lines in key.values())
    assert abs(width - 7.2) < 0.1 and 3.2 < cross < 3.6
    print(f"Key width {width:.3f}, keeper bore {cross:.3f}")

    # Check sampled shaft sections against the closest point of each deposited
    # layer, including the steps where a horizontal bore narrows at the roof.
    shoe = layers("lugShoe", 85)
    link = layers("link", 70)
    fork = layers("buckleFork", 70)
    tongue = layers("buckleTongue", 70)
    bearings = [(shoe, 30, 12.5), (link, 0, -19), (link, 30, 19), (fork, 0, -19), (tongue, 0, -19)]
    pins = []
    keys = []
    cheeks = []
    for z, lines in link.items():
        dz = max(0, abs(z - 7.1) - 0.1)
        if dz <= 2.3:
            for stack, x, y in bearings:
                r = radius(stack[z], x, y, 4)
                pins.append(np.hypot(r, dz) - 2)
        if dz <= width / np.sqrt(2):
            for stack, x in ((fork, 30), (tongue, 0)):
                r = radius(stack[z], x, 19, 7)
                keys.append((r + dz) / np.sqrt(2) - width / 2)
        # At the shoulder side of each pivot, 4 mm from its axis.
        left = (
            cut(lines, [18, -15.5], [21, -14.5])
            .intersection(geo.box(18, -15.5, 21, -14.5))
            .bounds[2]
        )
        right = (
            cut(lines, [18, 14.5], [21, 15.5]).intersection(geo.box(18, 14.5, 21, 15.5)).bounds[0]
        )
        cheeks.append(right - left)
    print(
        f"Minimum pin, key flat and cheek gaps {min(pins):.3f}, {min(keys):.3f}, {min(cheeks):.3f}"
    )
    assert 0.10 < min(pins) < 0.35 and 0.10 < min(keys) < 0.35 and 0.25 < min(cheeks) < 0.5

    gauge = layers("lugGauge", 20)
    bore_y = 12.5 - 26.9089653
    stud = min(2 * radius(lines, 44, bore_y) for z, lines in shoe.items() if z <= 14)
    slot = min(2 * radius(lines, 44, 0) for lines in gauge.values())
    gaps = []
    for z, lines in shoe.items():
        if z <= 14:
            continue
        pegs = cut(lines, [36, bore_y - 3], [52, bore_y + 3])
        # Match the printed pegs to the through-slot from the bottom face.
        rim = cut(gauge[round(z - 14, 1)], [36, -4], [52, 4])
        gaps.append(translate(pegs, yoff=-bore_y).distance(rim))
    print(f"Stud bore {stud:.3f}, slot width {slot:.3f}, minimum peg gap {min(gaps):.3f}")
    assert 4.2 < stud < 4.6 and 4.2 < slot < 4.6 and 0.15 < min(gaps) < 0.4


if __name__ == "__main__":
    if sys.argv[2:] == ["--bracelet"]:
        bracelet(Path(sys.argv[1]))
    else:
        print("Z   gauge holes (3)       slot    approach  mesh   [mm]")
        audit(Path(sys.argv[1]))
