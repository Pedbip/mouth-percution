"""Learn a second pitch from real overlaps and role activity from MedleyDB.
Only numeric activation confidences and instrument metadata enter the latter.
"""

import collections
import re
import sys

import yaml
from ensemble_sources import INDEX, D
from train import ROOT, fit, json, np

MANIFEST = json.loads(INDEX.read_text(encoding="utf8"))
FINAL = "--final" in sys.argv
# Keep artists together, including the Music Delta aliases.
HELD = {
    "test": {
        "Joel Helander",
        "Ethan Hein",
        "Croque Madame",
        "Helado Negro",
        "Grants",
        "Meaxic",
        "Phoenix",
        "Liz Nelson",
        "Invisible Familiars",
        "Snowmine",
        "Hop Along",
    },
    "validation": {
        "Matthew Entwistle",
        "Night Panther",
        "Chris Jacoby",
        "Creepoid",
        "Steven Clark",
        "Port St Willow",
        "Big Troubles",
        "Secret Mountains",
        "Ava Luna",
    },
}


def activity(k):
    meta = yaml.safe_load((D / (k + "_METADATA.yaml")).read_text(encoding="utf8"))
    with (D / (k + "_ACTIVATION_CONF.lab")).open() as f:
        keys = f.readline().strip().split(",")[1:]
        data = np.loadtxt(f, delimiter=",", dtype="f")
    bucket = (data[:, 0] * 2).astype(int)
    presence = np.zeros((bucket.max() + 1, 5), "f")
    hist = np.bincount(bucket)
    for j, key in enumerate(keys):
        stem = meta["stems"].get(key)
        if not stem:
            continue
        inst = str(stem["instrument"]).lower()
        if inst in ("main system", "fx/processed sound"):
            continue
        part = stem.get("component")
        if re.search(
            "drum|percussion|timpani|cymbal|claps|tabla|bongo|tambourine|shaker|conga|gong",
            inst,
        ):
            lane = 4
        elif part == "bass" or inst in [
            "electric bass",
            "double bass",
            "synth bass",
            "bass",
        ]:
            lane = 2
        elif part == "melody" or re.search("singer|rapper|vocalist|choir", inst):
            lane = 0
        else:
            lane = 3
        confidence = np.bincount(bucket, weights=data[:, j + 1]) / np.maximum(hist, 1)
        if lane == 0:
            presence[:, 1] = np.maximum(
                presence[:, 1], np.minimum(presence[:, 0], confidence)
            )
            if inst in ("vocalists", "choir"):
                presence[:, 1] = np.maximum(presence[:, 1], confidence)
        presence[:, lane] = np.maximum(presence[:, lane], confidence)
    split = next((s for s, names in HELD.items() if meta["artist"] in names), "train")
    return split, meta["genre"], presence


def corrupt(clean, rng):
    # Simulate misses, isolated false attacks and leakage from other lanes.
    p = (clean > 0.5).astype("f")
    q = p * rng.uniform(0.53, 1, p.shape) + (1 - p) * rng.uniform(0, 0.31, p.shape)
    leak = rng.uniform(0, 1, p.shape) < 0.12
    q = np.where(
        leak,
        np.maximum(q, rng.uniform(0.32, 0.88, p.shape) * p.max(1, keepdims=True)),
        q,
    )
    q = np.where(rng.random(p.shape) < 0.14, q * rng.uniform(0.03, 0.45, p.shape), q)
    return np.clip(q + rng.normal(0, 0.059, p.shape), 0, 1)


def examples(split, stress=False):
    rng = np.random.default_rng({"train": 119, "validation": 229, "test": 539}[split])
    x = []
    y = []
    for s, genre, v in all_activity:
        if s != split:
            continue
        for _ in range(2 if split == "train" else 1):
            a = corrupt(v, rng)
            a = np.pad(a, ((2, 2), (0, 0)), mode="edge")
            window = np.concatenate([a[j : j + len(v)] for j in range(5)], axis=1)
            for i in range(5):
                flag = np.zeros((len(v), 5), "f")
                flag[:, i] = 1
                x.append(np.c_[window, flag])
                y.append(v[:, i] > 0.5)
    return np.vstack(x).astype("f"), np.concatenate(y).astype(int)


def read(split):
    return np.fromfile(D / (split + ".f32"), dtype="f").reshape(-1, 35)


def overlaps(split, stress=False):
    a = read(split)
    if split == "train":
        a = np.vstack([a, read("tones")])
    return a[:, :30].copy(), a[:, 30].astype(int)


def score(model, x):
    for w, b in zip(model[::2], model[1::2]):
        z = x @ np.asarray(w, dtype="f") + np.asarray(b, dtype="f")
        x = np.maximum(z, 0)
    return 1 / (1 + np.exp(np.clip(z[:, 0] - z[:, 1], -50, 50)))


def rates(pred, y):
    tp = int(sum(pred & y))
    return dict(
        predicted=int(pred.sum()),
        actual=int(y.sum()),
        correct=tp,
        precision=round(tp / max(1, int(pred.sum())), 4),
        recall=round(tp / max(1, int(y.sum())), 4),
        f1=round(2 * tp / max(1, int(pred.sum() + y.sum())), 4),
    )


def assess(split):
    a = read(split)
    prob = score(counter, a[:, :30])
    idx = a[:, 31]
    # Compare the best candidate in each mixture frame, including those
    # with candidates but no correct match. Exclude solo control rows here.
    ok = idx >= 0

    def top(scores):
        order = np.lexsort((-scores[ok], idx[ok]))
        first = np.r_[True, np.diff(idx[ok][order]) != 0]
        return np.where(ok)[0][order[first]]

    base = top(a[:, 32])
    best = top(prob)
    result = {
        "rankedFrames": len(best),
        "loudest": int(a[base, 30].sum()),
        "learned": int(a[best, 30].sum()),
        "available": int(len(np.unique(idx[ok & (a[:, 30] > 0)]))),
    }
    result["thresholds"] = {}
    for cutoff in [0.62] if split == "test" else [0.38, 0.5, 0.62, 0.7, 0.8]:
        accept = best[prob[best] >= cutoff]
        result["thresholds"][str(cutoff)] = dict(
            accepted=len(accept),
            matches=int(a[accept, 30].sum()),
            soloFalseRate=round(float(np.mean(prob[~ok] >= cutoff)), 5),
        )
    x, y = examples(split)
    obs = x[np.arange(len(y)), 10 + x[:, 25:].argmax(1)]
    pred = score(context, x)
    result["activity"] = {
        "bins": len(y),
        "corrupted": rates(obs > 0.5, y == 1),
        "restored": rates(pred > 0.5, y == 1),
    }
    return result


if __name__ == "__main__":
    all_activity = [activity(k) for k in MANIFEST["activity"]]
    report = {}
    weights = D / "fit.json"
    if not FINAL:
        counter, report["counter"] = fit(
            "counter", overlaps, ("train", "validation", None), (32, 18), 36
        )
        context, report["context"] = fit(
            "context", examples, ("train", "validation", None), (40, 20), 18
        )
        weights.write_text(json.dumps([counter, context, report]))
        (ROOT / "docs/ensemble-weights.js").write_text(
            "// Generated by tools/train_ensemble.py. See CALIBRACAO.md.\nexport default "
            + json.dumps(dict(counter=counter, context=context), separators=(",", ":"))
            + "\n"
        )
    else:
        counter, context, report = json.loads(weights.read_text())
    report["recordings"] = collections.Counter(r[0] for r in MANIFEST["jukebox"])
    report["activities"] = collections.Counter(r[0] for r in all_activity)
    report["genres"] = collections.Counter(
        r[1] for r in all_activity if r[0] == "train"
    )
    split = "test" if FINAL else "validation"
    report[split] = assess(split)
    if FINAL:
        report["counter"]["test"] = len(read("test"))
        report["context"]["test"] = report["test"]["activity"]["bins"]
        report["test"]["temporal"] = json.loads((D / "temporal.json").read_text())
    print(report, flush=True)
    out = ROOT / "tools/ensemble-metrics.json" if FINAL else D / "validation.json"
    out.write_text(json.dumps(report, indent=2) + "\n")
