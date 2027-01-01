"""Distill arrangement preferences from measured Composer audio and real passages."""

from train import ROOT, fit, json, np
from collections import Counter
import re
import soundfile as sf

DOCS = ROOT / "docs"
TMP = ROOT / ".tmp/parts"
ROLES = "voice melody support bass chords kick snare hat effects".split()
FAMILIES = "pan omni sea sty air chip live xy ota body kal".split()
STYLES = "clean chip echo space".split()
EXTRA = {
    "omni-bass": 40,
    "omni-electric": 40,
    "omni-organ": 60,
    "omni-pulse": 64,
    "omni-trem": 64,
    "body-chest": 40,
    "body-clap": 60,
    "body-snap": 64,
    "body-tap": 60,
}


def clip(a):
    return np.clip(a, 0, 1)


def measure():
    catalog = json.loads((DOCS / "catalog.json").read_text(encoding="utf8"))
    tones = {}
    fundamentals = {}
    for p in sorted((DOCS / "bank").glob("*.mp3")):
        key = p.stem
        family, num = re.match("([a-z]+)([0-9]*)", key).groups()
        if num:
            name, root, hit = catalog[family][int(num)]
            if family == "kal" and "-" in key:
                root = int(key.split("-")[-1])
        else:
            name, root, hit = key, EXTRA.get(key, 60), key not in EXTRA
        root = {"xy41": 36, "xy43": 36, "xy47": 36, "chip469": 72}.get(key, root)
        x, sr = sf.read(p)
        assert x.ndim == 1 and np.isfinite(x).all()
        block = sr // 100
        env = np.sqrt(
            np.mean(np.pad(x * x, (0, -len(x) % block)).reshape(-1, block), axis=1)
        )
        attack = np.argmax(env >= 0.35 * env.max())
        t = env[attack : attack + 80]
        tail = np.mean(t[-max(1, len(t) // 4) :]) / t.max() * min(len(t) / 40, 1)
        y = x[attack * block : attack * block + sr]
        power = abs(np.fft.rfft(y * np.hanning(len(y)), 65536)) ** 2
        freq = np.fft.rfftfreq(65536, 1 / sr)
        power /= max(1e-15, power.sum())
        f0 = 440 * 2 ** ((root - 69) / 12)
        # Distinguish a clear pitch from a pure but dominant upper partial.
        base = power[abs(freq - f0) < max(5, f0 * 0.035)].sum()
        fundamentals[key] = round(float(np.sqrt(base)), 4)
        bright = (np.log2(max(1, power @ freq)) - 6) / 7
        # Include harmonics even for timbres with a weak fundamental.
        h = np.round(freq / f0)
        pure = power[
            (h >= 1) & (h <= 8) & (abs(freq - h * f0) < max(5, f0 * 0.03))
        ].sum()
        low = power[freq < 180].sum()
        bass = bool(re.search("bass|baixo|grave|sub|basso|chest", name, re.I))
        fx = bool(
            re.search(
                "noise|sweep|sfx|sino|chimes|ruído|rise|reflec|gl[aá]ss|chocalho|eco|bell|zap|cristal",
                name,
                re.I,
            )
        )
        tones[key] = np.round(
            clip(
                np.array(
                    [
                        attack / 10,
                        tail,
                        bright,
                        pure,
                        len(x) / sr / 2,
                        low,
                        np.std(y[: round(sr * 0.32)]) / 0.25,
                        (root - 24) / 72,
                        hit,
                        bass,
                        fx,
                    ]
                )
            ),
            4,
        ).tolist()
    export("fundamentals.js", fundamentals)
    return tones


# Teaching preferences, not instrument annotations. Rows follow FAMILIES.
# Singing, theme, reply, bass, chords, low/mid/high hits, FX return.
PREF = np.array(
    [
        [0.41, 0.81, 0.80, 0.46, 0.67, 0.73, 0.68, 0.67, 0.79],
        [0.66, 0.68, 0.79, 0.74, 0.99, 0.86, 0.83, 0.84, 0.74],
        [0.91, 0.79, 0.85, 0.92, 0.90, 0.34, 0.36, 0.35, 0.71],
        [0.55, 0.71, 0.73, 0.92, 0.53, 0.42, 0.40, 0.42, 0.62],
        [0.83, 0.75, 0.74, 0.28, 0.45, 0.21, 0.25, 0.31, 0.87],
        [0.43, 0.77, 0.70, 0.82, 0.69, 0.91, 0.91, 0.94, 0.84],
        [0.60, 0.57, 0.78, 0.74, 0.94, 0.28, 0.29, 0.34, 0.97],
        [0.55, 0.74, 0.77, 0.79, 0.65, 0.85, 0.87, 0.90, 0.99],
        [0.98, 0.84, 0.61, 0.32, 0.41, 0.30, 0.33, 0.35, 0.61],
        [0.15, 0.18, 0.22, 0.32, 0.20, 0.99, 0.99, 0.98, 0.53],
        [0.52, 0.86, 0.89, 0.52, 0.72, 0.55, 0.62, 0.61, 0.82],
    ]
)


def teach(r, f, style, passages, samples):
    """Targets for choice, effect send and a bounded balance trim."""
    pitch, dur, short, held, rate, vel, full, tempo, crowd, near, spread = passages.T
    attack, tail, bright, pure, length, low, power, root, hit, bass, fx = samples.T
    drum = (r >= 5) & (r <= 7)
    solo = r <= 1
    fast = clip(0.48 * short + 0.33 * rate + 0.19 * tempo)
    long = clip(0.45 * dur + 0.55 * held)
    dense = clip(0.4 * crowd + 0.3 * near + 0.3 * full)
    pluck = np.isin(f, [0, 10])
    smooth = np.isin(f, [2, 4, 6, 8])
    fit = PREF[f, r].copy()
    fit += solo * (
        pluck * (0.31 * fast - 0.31 * long - 0.06)
        + smooth * (0.19 * long - 0.18 * fast)
    )
    fit += (r == 0) * ((f == 8) * 0.08 + (f == 2) * long * 0.11)
    fit += (r == 1) * ((f == 8) * 0.06 + (f == 10) * (0.08 - 0.10 * long))
    fit += (r == 2) * (0.11 * pluck * fast + 0.10 * smooth * long)
    fit += (r == 3) * (0.12 * (f == 3) * fast + 0.13 * (f == 2) * long)
    fit += (r == 4) * (0.12 * (f == 6) * long + 0.13 * pluck * fast)
    fit += (style == 1) * (0.26 * (f == 5) + 0.10 * (f == 3) + 0.08 * (f == 1))
    fit += (style == 3) * (0.14 * (f == 6) + 0.08 * (f == 2) + 0.06 * (f == 10))
    fit += (style == 2) * (0.11 * (f == 7) + 0.08 * (f == 0))
    target = clip(
        0.42
        + 0.52 * long
        - 0.34 * fast
        + 0.28 * (r == 0)
        + 0.21 * (r == 4)
        - 0.13 * dense
    )
    desired = clip(
        0.37
        + 0.10 * fast
        + 0.10 * solo
        - 0.13 * (r == 3)
        - 0.08 * (r == 4)
        - 0.08 * (r == 2)
    )
    shift = np.minimum(1, abs(pitch - root) * 2.2)
    tone = (
        0.67 * fit
        + 0.16 * pure
        - 0.18 * abs(tail - target)
        - 0.22 * abs(bright - desired)
        - 0.15 * attack * (0.42 + fast)
        - 0.115 * shift
        + 0.05 * length
        - 0.10 * (1 - pure) * dense
        + 0.11 * bass * (r == 3)
        - 0.21 * bass * (r != 3)
        - 0.13 * fx * (r != 8)
        + 0.16 * fx * (r == 8)
        - 0.45 * hit * (r != 8)
        - 0.12 * hit * (r == 8)
        - 0.08 * (r == 3) * bright
        + 0.04 * vel * solo
        - 0.08 * spread * attack
    )
    target_hit = np.choose(np.clip(r - 5, 0, 2), [0.10, 0.56, 0.92])
    beat = (
        0.67 * fit
        + 0.16 * hit
        - 0.26 * abs(bright - target_hit)
        - 0.16 * attack
        + 0.105 * low * (r == 5)
        - 0.13 * low * (r == 7)
        - 0.11 * length * fast
    )
    score = clip(np.where(drum, beat, tone) + 0.14)
    # Dry bass and short attacks. Leave space for vocals when the mix fills up.
    wet = clip(
        np.array([0.48, 0.60, 0.71, 0.06, 0.76, 0.04, 0.27, 0.19, 0.98])[r]
        + 0.11 * (style == 3)
        - 0.16 * rate
        - 0.25 * dense
        - 0.11 * tail
        + 0.1 * long
        + 0.07 * (1 - vel)
    )
    gain = clip(
        0.59
        + 0.60 * (0.60 - power)
        - 0.20 * near * (~solo)
        - 0.17 * full * (~solo)
        - 0.13 * tail * rate
        + 0.05 * solo
        - 0.10 * (r == 8)
    )
    return np.stack([score, wet, gain], axis=1)


def examples(rows, tones, n, seed, split):
    rng = np.random.default_rng(seed)
    groups = [
        [v for s, k, role, v in rows if s == split and role == name] for name in ROLES
    ]
    # Balance by role and family. Include every measured stroke and register.
    by_family = np.array([FAMILIES.index(re.match("[a-z]+", k)[0]) for k in tones])
    f = rng.integers(len(FAMILIES), size=n)
    ids = np.empty(n, int)
    for j in range(len(FAMILIES)):
        mask = f == j
        ids[mask] = rng.choice(np.where(by_family == j)[0], mask.sum())
    ids[: len(tones)] = np.arange(len(tones))
    f = by_family[ids]
    r = rng.integers(9, size=n)
    style = rng.integers(4, size=n)
    p = np.empty((n, 11))
    for i, group in enumerate(groups):
        mask = r == i
        p[mask] = np.array(group)[rng.integers(len(group), size=mask.sum())]
    a = np.array(list(tones.values()))[ids]
    inputs = np.column_stack([np.eye(9)[r], np.eye(11)[f], np.eye(4)[style], p, a])
    return inputs.astype("f"), teach(r, f, style, p, a).astype("f")


def export(name, data):
    (DOCS / name).write_text(
        "// Generated by tools/train_parts.py\nexport default "
        + json.dumps(data, separators=(",", ":"))
        + "\n",
        encoding="utf8",
    )


if __name__ == "__main__":
    tones = measure()
    export("part-tones.js", tones)
    rows = json.loads((TMP / "rows.json").read_text())
    sets = iter(enumerate(["train", "validation", "test"]))

    def source(n, stress=False):
        j, split = next(sets)
        return examples(rows, tones, n, j + 552, split)

    packed, stats = fit(
        "parts", source, [220000, 32000, 42000], [48, 24], 28, regression=True
    )
    export("part-weights.js", packed)
    tracks = json.loads((TMP / "tracks.json").read_text())
    stats.update(
        patches=len(tones),
        recordings=Counter(r[0] for r in tracks),
        genres=len(set(r[-1] for r in tracks)),
        passages=Counter(r[0] for r in rows),
    )
    print(stats)
    (ROOT / "tools/part-metrics.json").write_text(json.dumps(stats, indent=2) + "\n")
