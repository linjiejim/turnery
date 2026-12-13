"""Check the bracelet's prescribed opening path. Optionally write a resized assembly."""

import argparse
import ast
import json
import operator
from copy import deepcopy
from itertools import combinations
from pathlib import Path

import numpy as np
import shapely as geo

ROOT = Path(__file__).resolve().parent
SIDES = ("north", "south")


def load(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def features(tree):
    return {f["id"]: f for f in tree["features"]}


def part(name):
    return features(load(f"parts/{name}.turnery.json"))


def size_band(tree, pairs):
    # The second link is vertical when closed. Changing this run equally on
    # both sides changes depth but preserves the clasp centre and lug spacing.
    if pairs == 0:
        return
    params = tree["params"]
    params["buckleZ"] += f"-38*({pairs})"
    for axis, fn in [("Y", "cos"), ("Z", "sin")]:
        params[f"joint{axis}3"] = f"joint{axis}2+{38 * (1 + pairs)}*{fn}(-90*fold)"
        if pairs == 1:
            key = f"extra{axis}"
            params[key] = f"joint{axis}2+38*{fn}(-90*fold)"
            params_note = tree["paramNotes"]
            params_note[key] = (
                f"增补链节的 {axis} 坐标"
                if not params_note["jointY2"].isascii()
                else f"Additional pivot {axis}"
            )
    group = {s + k + "2" for s in SIDES for k in ("Link", "Pin", "Nut", "Jam")}
    if pairs == -1:
        tree["features"] = [f for f in tree["features"] if f["id"] not in group]
    else:
        extra = [deepcopy(f) for f in tree["features"] if f["id"] in group]
        for item in extra:
            item["id"] += "b"
            item["name"] += "b"
            item["at"][1:] = ["-extraY" if item["id"].startswith("south") else "extraY", "extraZ"]
        tree["features"].extend(extra)


# Evaluate only the arithmetic used in these placement expressions, in degrees.
OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}
FUNCS = {
    "min": np.minimum,
    "max": np.maximum,
    "sin": lambda x: np.sin(np.deg2rad(x)),
    "cos": lambda x: np.cos(np.deg2rad(x)),
    "sqrt": np.sqrt,
    "round": np.round,
}


def value(expr, env):
    def read(n):
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return n.value
        if isinstance(n, ast.Name):
            return env[n.id]
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
            return -read(n.operand)
        if isinstance(n, ast.BinOp):
            return OPS[type(n.op)](read(n.left), read(n.right))
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name):
            return FUNCS[n.func.id](*(read(v) for v in n.args))
        raise ValueError(expr)

    return read(ast.parse(expr, mode="eval").body) if isinstance(expr, str) else expr


def lug_fit(items, env):
    pad = part("lugShoe")
    slots = [s for s in part("back")["back_sk"]["shapes"] if s["type"] == "slot"]
    gauge = part("lugGauge")["sampleSketch"]["shapes"][1:]
    assert len(slots) == 4 and len(gauge) == 2
    assert all(s["width"] == 4.4 and s["length"] == 14.4 for s in slots + gauge)
    assert {tuple(s["center"]) for s in gauge} == {(-44, 0), (44, 0)}
    assert pad["register"]["distance"] == 3 and part("back")["back"]["distance"] == 4
    footprint = pad["padSketch"]["shapes"][0]["points"]
    inside = env["lugY"] + min(y for x, y in footprint)
    # Conservative bounds for the nut's circumscribed radius and the
    # existing underside nuts. The mounting nuts enter radially from outside.
    rad = 7 / np.sqrt(3)
    back_margin = inside - max(abs(items["nut" + str(i)]["at"][1]) for i in range(1, 7)) - rad
    assert back_margin > 0
    boss_gap = np.inf
    for side, d in zip(SIDES, [1, -1]):
        assert np.isclose(value(items[side + "Shoe"]["at"][1], env), d * env["lugY"])
        for pin in pad["registerSketch"]["shapes"]:
            x, y = pin["center"]
            pos = geo.Point(d * x, d * (env["lugY"] + y))
            margins = []
            for slot in slots:
                a, b = slot["center"]
                margins.append(
                    (slot["width"] - pin["d"]) / 2
                    - pos.distance(geo.LineString([(a - 5, b), (a + 5, b)]))
                )
            boss_gap = min(boss_gap, max(margins))
            assert boss_gap > 0.299
        for i, hole in enumerate(pad["padSketch"]["shapes"][1:], 1):
            x, y = hole["center"]
            assert hole["d"] == 4.5 and np.isclose(y + env["lugY"], 120)
            stud = items[side + "Stud" + str(i)]
            assert stud["at"][:2] == [x, 120 * d] and stud["standard"]["length"] == 25
            assert np.hypot(x, 120) - rad > 122
            assert stud["standard"]["size"] == "M4" and 7 > slots[0]["width"] > 4
            # Peg tips finish below the nut. Their vertical sweep must also
            # leave the centre of the slot free for the full stud diameter.
            for pin in pad["registerSketch"]["shapes"]:
                assert abs(x - pin["center"][0]) > 2 + pin["d"] / 2
    print(f"Lug boss clearance {boss_gap:.3f} mm, back nut clearance {back_margin:.3f} mm")


def profiles(name):
    # Work in the YZ sections through the tongue and through either cheek.
    # Omit holes, slots and recesses, so only solid material is added.
    ops = part(name)
    body = ops["padSketch" if name == "lugShoe" else "bodySketch"]["shapes"][0]["points"]
    ys = [y for x, y in body]
    web = geo.box(min(ys), -7, max(ys), 7)
    result = []
    for centre in [True, False]:
        shapes = [web]
        for key in ("in0Sketch", "out0Sketch"):
            if key not in ops:
                continue
            f = ops[key]
            if (f["on"]["offset"] == "-20+sidePlay") == centre:
                shapes.append(geo.Polygon(f["shapes"][0]["points"]))
        result.append(np.asarray(geo.union_all(shapes).exterior.coords))
    return result


def sweep(tree, pairs):
    items = features(tree)
    release = np.linspace(0, 1, 1001)
    env = load("watch.params.json")["params"]
    for k, v in tree["params"].items():
        env[k] = release if k == "release" else value(v, env)

    def position(f):
        return np.array([value(v, env) + 0 * release for v in f["at"]])

    lug_fit(items, env)
    assert env["spread"] == 0
    assert 0.3 <= env["sidePlay"] <= 0.5 and 0.25 <= env["keyPlay"] <= 0.4
    assert 2.2 <= env["pinRadius"] <= 2.4
    ids = ["1"] + {0: ["2"], 1: ["2", "2b"], -1: []}[pairs] + ["3", "4", "5", "6", "7"]
    case = geo.box(-127, -6.2, 127, 73)
    # Project the full swept cylinder of the winder onto YZ, ignoring even
    # the large lateral separation on X. All winding parts lie above the back.
    assert items["winder"]["at"] == [105, 0, 8]
    winder = geo.box(-31.2, 8, 31.2, 11)
    sections = [{}, {}]
    pivots = {}
    outline = {name: profiles(name) for name in ["lugShoe", "link", "buckleTongue", "buckleFork"]}
    case_gap = wind_gap = np.inf
    for side, sign in zip(SIDES, (1, -1)):
        tip = position(items[side + "Shoe"])[1:]
        for i in [""] + ids:
            name = side + ("Link" + i if i else "Shoe")
            obj = items[name]
            x, y, z = position(obj)
            assert np.allclose([y, z], tip) and np.allclose(x, 0), name
            if sign < 0:
                assert obj["rotate"][-1] == {"axis": "Z", "angle": 180}
            angle = value(obj["rotate"][0]["angle"], env) if i else 0
            c, s = np.cos(np.deg2rad(angle)), np.sin(np.deg2rad(angle))
            if i:
                pin = items[side + "Pin" + i]
                assert np.allclose(position(pin)[1:], tip) and pin["standard"]["length"] == 100
                stop = position(items[side + "Nut" + i])
                jam = position(items[side + "Jam" + i])
                assert np.allclose(stop[1:], tip) and np.allclose(jam[1:], tip)
                assert np.allclose(stop[0] - position(pin)[0], 92.5)
                assert np.allclose(jam[0] - stop[0], 3.2)
                assert np.all(jam[0] + 3.2 < position(pin)[0] + pin["standard"]["length"])
                pivots[name] = geo.points(y, z)
                tip = np.array([y + sign * 38 * c, z + 38 * s])
            for row, points in zip(sections, outline[Path(obj["file"]).name.split(".")[0]]):
                u, v = points.T[:, :, None]
                yz = np.stack([y + sign * (u * c - v * s), z + u * s + v * c], axis=-1)
                shape = geo.polygons(yz.transpose(1, 0, 2))
                row[name] = shape
                if i:
                    case_gap = min(case_gap, geo.distance(shape, case).min())
                    wind_gap = min(wind_gap, geo.distance(shape, winder).min())
        assert np.allclose(tip[0, :401], 0) and np.allclose(tip[1, :401], env["buckleZ"])
        assert np.all(sign * tip[0, 401:] > 0)
        assert np.isclose(tip[0, -1], sign * (env["lugY"] + 38 * len(ids)))
    assert case_gap > 0 and wind_gap > 0
    gap = np.inf
    for row in sections:
        for a, b in combinations(row, 2):
            sep = geo.distance(row[a], row[b])
            assert sep.min() > 0, (a, b, release[sep.argmin()])
            gap = min(gap, sep.min())
    # Pivot heads and dual nuts are outside the 92 mm band. Check even
    # their circumscribed circles against each other, the case and lug pads.
    for a, b in combinations(pivots.values(), 2):
        assert geo.distance(a, b).min() > 8.1
    for p in pivots.values():
        assert geo.distance(p, case).min() > 4.05
        for side in SIDES:
            assert geo.distance(p, sections[0][side + "Shoe"]).min() > 4.05
    print(f"{len(ids) - 1} links per side, clasp Z {env['buckleZ']:.3f}, 1001 positions")
    print(
        f"Minimum YZ section gaps (mm)  links {gap:.3f}, case {case_gap:.3f}, winder {wind_gap:.3f}"
    )
    key = part("claspKey")["keySketch"]["shapes"]
    assert key[1]["center"] == [-50.5, 0] and key[1]["d"] == 3.5
    assert key[0]["points"][:3] == [[-56, -3.6], [46.4, -3.6], [46.4, -8]]
    # In the 45-degree key frame, the keeper head and nut project beyond
    # the keyway. Check sequencing before either translating or unfolding.
    slide, _, height = position(items["pullKey"])
    assert np.allclose(height, env["buckleZ"])
    keeper = position(items["keeper"])
    nut = position(items["lockNut"])
    assert np.allclose(keeper[0], -50.5) and np.allclose(nut[0], -50.5)

    def along(xyz):
        assert np.allclose(xyz[2] - height, -xyz[1])
        return (xyz[2] - height - xyz[1]) / np.sqrt(2)

    end = along(keeper) - items["keeper"]["standard"]["length"]
    assert end[0] < along(nut)[0] and 3.6 + 2.4 > 3.6 + env["keyPlay"]
    assert np.all(along(nut)[release >= 0.1] + 2.4 < end[0])
    assert np.all(end[slide > 0] > 3.6) and np.all(slide[release > 0.4] - 56 > 46)
    assert np.all(slide[release <= 0.2] == 0)
    for p in pivots.values():
        for hardware in (keeper, nut):
            assert geo.distance(p, geo.points(*hardware[1:])).min() > 22
    edge = max(x for x, y in part("buckleFork")["bodySketch"]["shapes"][0]["points"])
    assert key[0]["points"][1][0] > edge and -keeper[0, 0] - 5.5 / np.sqrt(3) > edge
    # Even fully translated the key stays below the back and winder.
    assert np.max(height) + np.hypot(8, 3.6) < -6.2
    assert np.max(keeper[2]) + 4 < -6.2 and np.max(nut[2]) + 4 < -6.2
    for leaf in ("buckleFork", "buckleTongue"):
        diamond = part(leaf)["out0Sketch"]["shapes"][1]["points"]
        aperture = geo.Polygon([[value(x, env) - 38, value(y, env)] for x, y in diamond])
        half = part("claspKey")["key"]["distance"] / 2
        width = abs(key[0]["points"][0][1])
        assert np.isclose(half, width)
        r = half * np.sqrt(2)
        shank = geo.Polygon([(r, 0), (0, r), (-r, 0), (0, -r)])
        assert aperture.contains(shank)
        assert np.isclose(aperture.boundary.distance(shank), env["keyPlay"])
    print("Keeper withdrawn before sliding, key clear before bending.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pairs", type=int, choices=(-1, 0, 1), default=0)
    parser.add_argument("--save", choices=["short", "long"])
    args = parser.parse_args()
    model = load("swiss-lever.turnery-asm.json")
    size_band(model, args.pairs)
    sweep(model, args.pairs)
    if args.save:
        if args.pairs != {"short": -1, "long": 1}[args.save]:
            parser.error("Use --pairs -1 with short, +1 with long")
        with (ROOT / (args.save + ".turnery-asm.json")).open("x", encoding="utf-8") as output:
            json.dump(model, output, indent=2, ensure_ascii=False)
            output.write("\n")
