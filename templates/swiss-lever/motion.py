"""Replay the planar contact constraints from the Turnery sketches. Python 3 + numpy + shapely."""

import csv
import json
from itertools import pairwise
from math import atan2, cos, degrees, hypot, radians, sin
from pathlib import Path

import numpy as np
from shapely.affinity import rotate, translate
from shapely.geometry import Point, Polygon

ROOT = Path(__file__).resolve().parent


def part(name):
    return json.loads((ROOT / "parts" / (name + ".turnery.json")).read_text(encoding="utf-8"))


def sketch(name, feature):
    tree = part(name)
    return np.array(next(f for f in tree["features"] if f["id"] == feature)["shapes"][0]["points"])


def polar(r, a):
    return np.array([r * cos(radians(a)), r * sin(radians(a))])


def turn(points, a):
    c, s = polar(1, a)
    return points @ np.array([[c, s], [-s, c]])


club = sketch("escape", "club_sk")
fork = sketch("lever", "lever_sk")
pivot = np.array([35.0, 0.0])
wheel = Polygon(np.vstack([turn(club, -24 * j) for j in range(15)])).union(Point(0, 0).buffer(23, 128))
bank = (3 + 6.2 * sin(radians(7.5))) / cos(radians(7.5))


# First contact as a vertex rotates into a finite edge, in either body's frame.
def hits(points, edges, sign):
    for a, b in pairwise(edges):
        d = b - a
        u = -a @ d / (d @ d)
        delta = (np.sum(points**2, axis=1) - (a + u * d) @ (a + u * d)) / (d @ d)
        for t in (u - np.sqrt(np.maximum(0, delta)), u + np.sqrt(np.maximum(0, delta))):
            for p, v in zip(
                points[(delta >= 0) & (t >= -1e-6) & (t <= 1.000001)],
                t[(delta >= 0) & (t >= -1e-6) & (t <= 1.000001)],
            ):
                q = a + v * d
                yield sign * degrees(atan2(p[0] * q[1] - p[1] * q[0], p @ q))


def contact(side, lever):
    edge = fork[[29, 0, 1, 2] if side == 1 else [8, 9, 10, 11]]
    pallet = turn(edge, lever) + pivot
    tooth = turn(club, -30 * side)
    angles = [*hits(tooth, pallet, 1), *hits(pallet, tooth, -1)]
    return min(x for x in angles if -2 < x < 17)


def roller(lever, horn):
    # The roller pin travels clockwise about (70,0). Intersect its orbit with
    # the 1.5 mm offset of the working corner. Choose the root inside the fork.
    x, y = turn(fork[19 if horn == 1 else 22], lever) - [35, 0]
    r = hypot(x, y)
    phi = degrees(atan2(y, -x))
    return phi - horn * degrees(np.arccos(np.clip((r * r + 144 - 2.25) / (24 * r), -1, 1)))


def beat(side):
    # Incoming roller pushes one horn. Recoil ends at the locking corner.
    start = -7.5 * side
    for t in np.linspace(-120 * side, roller(start, side), 201):
        yield "free", start, contact(side, start), t
    for lever_angle in np.linspace(start, -3.5 * side, 81):
        yield "unlock", lever_angle, contact(side, lever_angle), roller(lever_angle, side)
    # Allow the fork to cross the slot clearance at a fixed roller angle.
    t = roller(-3.5 * side, side)
    low, high = -3.5, 5.0
    for _ in range(40):
        mid = (low + high) / 2
        if side * (roller(mid * side, -side) - t) < 0:
            low = mid
        else:
            high = mid
    for lever_angle in np.linspace(-3.5 * side, side * high, 41):
        yield "takeup", lever_angle, contact(side, lever_angle), t
    for lever_angle in np.linspace(side * high, 5 * side, 151):
        yield "impulse", lever_angle, contact(side, lever_angle), roller(lever_angle, -side)
    # After release the train drops to the opposite locking plane. There is
    # no time law here. Draw then takes the lever the rest of the way to bank.
    for w in np.linspace(contact(side, lever_angle), 12 + contact(-side, lever_angle), 51):
        yield "drop", lever_angle, w, roller(lever_angle, -side)
    for lever_angle in np.linspace(5 * side, 7.5 * side, 51):
        yield "draw", lever_angle, 12 + contact(-side, lever_angle), roller(lever_angle, -side)
    for t in np.linspace(roller(lever_angle, -side), 120 * side, 201):
        yield "free", lever_angle, 12 + contact(-side, lever_angle), t


def check_train():
    """Use the patterned teeth and assembly centres, independent of the hand expressions."""
    assembly = json.loads((ROOT / "swiss-lever.turnery-asm.json").read_text(encoding="utf-8"))
    components = {f["id"]: f for f in assembly["features"]}

    def profile(key):
        f = components[key]
        name = Path(f["file"]).stem.split(".")[0]
        ops = {op["id"]: op for op in part(name)["features"]}
        count = ops["tooths"]["count"]
        root = ops["web_sk"]["shapes"][0]["d"] / 2
        tooth = sketch(name, "tooth_sk")
        ring = Polygon(np.vstack([turn(tooth, j * 360 / count) for j in range(count)]))
        outline = ring.union(Point(0, 0).buffer(root, 256))
        return np.array(f["at"][:2]), count, outline

    def mesh(a, b):
        x, n, w = profile(a)
        y, m, p = profile(b)
        line = degrees(atan2(*(y - x)[::-1]))
        gaps = []
        # Roll one pitch with a tooth opposite a gap on the line of centres.
        for step in np.linspace(0, 1, 121):
            left = translate(rotate(w, line + step * 360 / n, origin=(0, 0)), *x)
            right = translate(rotate(p, line + 180 + (0.5 - step) * 360 / m, origin=(0, 0)), *y)
            gaps.append(left.distance(right))
        print(a, b, n, m, "gap (mm)", round(min(gaps), 4), round(max(gaps), 4))
        assert 0.08 < min(gaps) and max(gaps) < 0.26
        return -n / m

    def centre(key):
        return np.array(components[key]["at"][:2])

    # The contact solver uses a local +X line of centres. In the watch,
    # this is the line running downwards from the escape shaft.
    assert np.allclose(centre("lever") - centre("escape"), [0, -35])
    assert np.allclose(centre("balance") - centre("lever"), [0, -35])
    assert np.isclose(np.linalg.norm(centre("balance") - centre("jewel")), 12)
    for key, sign in [("stop0", 1), ("stop1", -1)]:
        assert np.allclose(centre(key) - centre("lever"), [sign * bank, -6.2])
    assert mesh("winder", "windpin") == -2
    assert mesh("output", "centrePin") == -3
    train = mesh("centre", "thirdPin") * mesh("third", "fourthPin") * mesh("fourth", "escapePin")
    hands = mesh("cannon", "reducer") * mesh("returnPin", "hours")
    assert train == -120 and hands == 1 / 12
    return train, hands


def check_click():
    # Rigid reverse stop and the vertical hook lift required to pass one ramp.
    # This is a displacement envelope. The real leaf bends and needs a bench test.
    ratchet = Polygon(sketch("ratchet", "ratchet_sk"))
    leaf = Polygon(sketch("click", "click_sk"))
    assert ratchet.disjoint(leaf)
    assert rotate(ratchet, -0.25, origin=(0, 0)).intersects(leaf)
    lifts = []
    for angle in np.linspace(0, 20, 201):
        moving = rotate(ratchet, angle, origin=(0, 0))
        lo, hi = 0.0, 4.0
        for _ in range(16):
            mid = (lo + hi) / 2
            if translate(leaf, 0, mid).intersects(moving):
                lo = mid
            else:
                hi = mid
        assert translate(leaf, 0, hi).disjoint(moving)
        lifts.append(hi)
    assert max(lifts) < 3 and lifts[0] < 0.001 and lifts[-1] < 0.001
    print("Click lift (mm)", round(max(lifts), 3))


def trace(offset):
    for side in [1, -1]:
        last = None
        previous = None
        for phase, lever_angle, w, t in beat(side):
            lever = Polygon(turn(fork, lever_angle) + pivot)
            # Stay in one wheel coordinate frame, including at the change of pallet.
            absolute = offset + w + (0 if side == 1 else 12)
            escape = rotate(wheel, absolute - 30, origin=(0, 0))
            pin = Point([70, 0] + polar(12, 180 - t))
            gap = lever.distance(pin) - 1.5
            edge = lever.distance(escape)
            overlap = lever.intersection(escape).area
            bank_gap = min(lever.distance(Point(41.2, y)) - 1 for y in (-bank, bank))
            if phase != last and offset == 0:
                print(
                    side,
                    phase,
                    *(round(x, 5) for x in [lever_angle, w, t, edge, gap, overlap, bank_gap]),
                )
            if last == phase and phase in ("unlock", "takeup", "impulse", "draw", "drop"):
                assert (w - previous) * (-1 if phase == "unlock" else 1) > 0
            previous = w
            last = phase
            assert min(bank_gap, gap) > -1e-5 and overlap < 1e-6, (
                side,
                phase,
                lever_angle,
                w,
                t,
                gap,
                overlap,
                bank_gap,
            )
            if phase != "drop":
                assert edge < 1e-5
            if phase in ("unlock", "impulse", "draw"):
                assert gap < 1e-5
            yield phase, lever_angle, absolute, -t, gap, edge


if __name__ == "__main__":
    train, hands = check_train()
    check_click()
    pitch = 360 / next(f["count"] for f in part("escape")["features"] if f["id"] == "clubs")
    start = contact(1, -7.5)
    previous_pose = (-7.5, start, 120)
    # A complete pitch repeats the same contact geometry. Index the next
    # physical tooth each cycle, accumulating the relative hand positions.
    with open("trace.csv", "w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            [
                "cycle",
                "phase",
                "lever_deg",
                "escape_delta",
                "balance_deg",
                "pin_gap_mm",
                "wheel_gap_mm",
                "minute_delta",
                "hour_delta",
            ]
        )
        for cycle in range(15):
            rows = list(trace(cycle * pitch))
            assert np.allclose(previous_pose, rows[0][1:4], rtol=0, atol=1e-6)
            assert abs(rows[-1][2] - rows[0][2] - pitch) < 1e-6
            previous_pose = rows[-1][1:4]
            for phase, lever_angle, w, b, g, e in rows:
                a = w - start
                writer.writerow(
                    [
                        cycle,
                        phase,
                        *[round(x, 7) for x in [lever_angle, a, b, g, e, a / train, a / train * hands]],
                    ]
                )
    assert abs(a - 360) < 1e-6
    print("15 cycles, escape +360°, minute -3°, hour -0.25°")
