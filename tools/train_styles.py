"""Stream original exercises into two small feed-forward models for the browser.

Run from repository root. No song files, reference recordings or transcripts.
"""

import os

for var in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[var] = "1"
import argparse
import datetime as dt
import itertools
import json
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
patterns = json.loads((ROOT / "tools/style_patterns.json").read_text())
styles = list(patterns)
clock = np.asarray(
    [[[int(n) / 10 for n in line] for line in rows] for rows in patterns.values()]
)
assert clock.shape == (10, 6, 16)


def one(a, n):
    return np.eye(n, dtype="f")[a]


def bound(x):
    return np.clip(x, 0, 1)


# Preferences for a detached note, syncopation, large leaps and forward motion.
touch = np.array(
    [
        [0.53, 0.68, 0.50, 0.45],
        [0.71, 0.31, 0.40, 0.94],
        [0.89, 0.25, 0.48, 0.34],
        [0.59, 0.48, 0.63, 0.84],
        [0.49, 0.95, 0.35, 0.66],
        [0.94, 0.26, 0.22, 0.13],
        [0.79, 0.46, 0.25, 0.57],
        [0.63, 0.88, 0.24, 0.37],
        [0.97, 0.18, 0.11, 0.09],
        [0.65, 0.5, 0.23, 0.83],
    ]
)


def notes(rng, n, stage):
    # Seven alternate scale notes for a single onset. Last exercise block
    # introduces close inner parts and competing notes on the same beat.
    def r(k):
        return rng.integers(k, size=(n, 1))

    def u():
        return rng.random((n, 1))

    style = r(10)
    role = r(3)
    bass = role == 2
    answer = role == 1
    major = r(2)
    mode = np.array([[0, 2, 3, 5, 7, 8, 10], [0, 2, 4, 5, 7, 9, 11]])[major]
    degree = r(7)
    ix = degree + np.arange(7)
    pcs = np.take_along_axis(mode[:, 0], ix % 7, 1)
    root = pcs[:, :1]
    center = np.where(bass, 37, np.where(answer, 61, 69)) + r(7) - 3
    tonic = r(12)
    goal = center + r(17) - 8
    prev = center + r(15) - 7
    anchor = (prev + goal) // 2 + r(5) - 2
    m = anchor + (pcs + tonic - anchor + 6) % 12 - 6
    if stage > 0:
        m = m + 12 * (rng.integers(3, size=m.shape) - 1) * (rng.random(m.shape) < 0.16)
    motion = m - prev
    delta = abs(motion)
    last = r(17) - 8
    repeat = m == prev
    run = repeat * (r(3) + 1) / 3
    same = np.sign(motion) == np.sign(last)
    leap = same * bound((abs(last) - 3) / 5)
    distance = bound(abs(m - goal) / 12)
    high = bound(abs(m - center) / 12)
    home = pcs == 0
    target = bound(abs(m - (prev + np.sign(goal - prev) * 2)) / 12)
    wrong = motion * (goal - prev) < 0
    # Compare with the currently sounding other voice (if any).
    neighbor = prev + r(23) - 11
    gap = abs(m - neighbor)
    interval = gap % 12
    simultaneous = u() < (0.15 if stage == 0 else 0.73)
    clash = simultaneous * np.isin(interval, [1, 6, 11])
    double = simultaneous * (interval == 0)
    sweet = simultaneous * np.isin(interval, [3, 4, 8, 9])
    onRoot = pcs == root
    third = pcs == pcs[:, 2:3]
    fifth = pcs == pcs[:, 4:5]
    step = (delta > 0) & (delta <= 2)
    stable = onRoot | third | fifth
    slot = r(16)
    accent = np.select(
        [slot == 0, slot % 8 == 0, slot % 4 == 0, slot % 2 == 0],
        [1, 0.86, 0.68, 0.38],
        0.16,
    )
    off = slot % 4 != 0
    beats = (r(8) + 1) / 8
    bpm = (r(201) + 40) / 240
    dense = u()
    cadence = u() < 0.18
    memory = u()
    full = u() < 0.43
    length, sync, jump, drive = touch[style].transpose(2, 0, 1)
    anchorWeight = np.maximum(accent, 0.81 * cadence)
    score = (
        stable * (0.21 + 1.7 * anchorWeight + cadence * 0.79)
        + onRoot * (bass * (1.1 + 1.8 * accent) + 0.4 * cadence)
        + third * 0.19 * answer
        + home * 0.35 * cadence
        + fifth * 0.53 * bass
        + step * (0.39 + 0.58 * off - 0.23 * drive)
        - distance * (1.8 + memory * 3.9) * (1 - 0.35 * bass)
        - high**2 * (0.85 + 1.26 * answer)
        - wrong * (0.39 + 0.2 * memory)
        - target * 0.49
        - bound(delta / 12) ** 2 * (2.4 - 1.65 * jump - 0.94 * bass)
        - leap * (0.59 + 1.28 * bound(delta / 7))
        - run * (2.4 - 1.53 * bass - 0.62 * drive)
        - clash * (0.64 + 1.85 * anchorWeight + answer * 0.87)
        - double * (0.28 + 1.12 * answer)
        + sweet * (0.26 + 0.73 * answer)
    )
    gate = np.clip(
        length
        + 0.055 * full
        + 0.12 * cadence
        + 0.06 * stable
        - 0.13 * off * sync
        - 0.14 * dense
        - 0.08 * run
        + 0.09 * bpm
        - 0.06 * beats
        - 0.23 * clash,
        0.31,
        0.99,
    )
    level = np.clip(
        0.54
        + 0.24 * accent
        + 0.13 * off * sync
        + 0.05 * stable
        + 0.09 * full
        - 0.12 * answer
        - 0.12 * dense
        + 0.03 * cadence
        - 0.075 * run
        - 0.05 * high
        - 0.15 * clash,
        0.27,
        0.99,
    )
    flags = [
        accent,
        off,
        beats,
        bpm,
        dense,
        cadence,
        memory,
        full,
        onRoot,
        third,
        fifth,
        home,
        step,
        distance,
        high,
        bound(delta / 12),
        run,
        leap,
        wrong,
        target,
        clash,
        double,
        sweet,
    ]
    context = np.concatenate([one(style, 10), one(role, 3)], axis=2)
    x = np.concatenate(
        [
            np.broadcast_to(context, (n, 7, 13)),
            np.stack(np.broadcast_arrays(*flags), axis=2),
        ],
        axis=2,
    )
    return (
        x.astype("f").reshape(-1, 36),
        np.stack([score, gate, level], axis=2).astype("f").reshape(-1, 3),
        style.ravel(),
    )


def rhythms(rng, n, stage):
    def r(k):
        return rng.integers(k, size=n)

    def u():
        return rng.random(n)

    style = r(10)
    part = r(6)
    tick = r(16)
    bar = r(4)
    strength = clock[style, part, tick]
    duration = (r(201) + 40) / 240
    energy = 0.16 + 0.84 * u()
    density = u()
    last = u() < 0.43
    singer = u() < 0.55
    strong = u() < 0.5
    turnaround = (bar == 3) & (tick >= 12)
    if stage > 0:
        turnaround |= (u() < 0.11) & (tick >= 12)
    fill = turnaround * (0.3 + 0.7 * u())
    hats = part == 2
    snare = part == 1
    kick = part == 0
    chord = part == 3
    bass = part == 4
    lead = part == 5
    even = tick % 2 == 0
    down = tick % 4 == 0
    empty = strength < 0.1
    _, sync, jump, drive = touch[style].T
    # Leave air for the theme, balance kick and bass, mark last-beat fills.
    power = strength * (0.54 + 0.68 * energy)
    power += fill * (
        snare * (0.33 + 0.33 * even)
        + kick * 0.07
        + hats * 0.13
        - chord * 0.29
        - lead * 0.25
    )
    power += 0.14 * bass * strong + 0.095 * lead * down + 0.1 * chord * (~singer)
    power -= chord * singer * (0.25 + 0.22 * density) + 0.14 * singer * hats * density
    power += (
        0.08 * sync * (~down) * even * (bar % 2) + 0.18 * drive * energy * empty * even
    )
    power -= last * (0.19 + 0.24 * duration) * (1 - 0.64 * down)
    power -= (
        0.18 * density * empty
        + 0.13 * (1 - energy) * hats
        + 0.16 * duration**2 * (~even)
    )
    power += 0.1 * lead * (~last) * jump
    onset = bound((power - 0.092) * 1.43)
    level = np.clip(
        0.33
        + 0.47 * strength
        + 0.11 * energy
        + 0.12 * fill
        - 0.15 * hats
        - 0.06 * last
        - 0.095 * density,
        0.19,
        0.98,
    )
    x = np.column_stack(
        [
            one(style, 10),
            one(part, 6),
            one(tick, 16),
            one(bar, 4),
            duration,
            energy,
            density,
            last,
            singer,
            strong,
            fill,
        ]
    )
    return x.astype("f"), np.column_stack([onset, level]).astype("f"), style


def soft(a):
    z = np.exp(a - a.max(1, keepdims=True))
    return z / z.sum(1, keepdims=True)


def forward(params, x):
    levels = [x]
    for w, b in zip(params[::2], params[1::2]):
        z = levels[-1] @ w + b
        levels.append(np.maximum(z, 0))
    levels[-1] = z
    return levels


def evaluate(name, params, seed=99017):
    rng = np.random.default_rng(seed)
    notes_job = name == "note"
    x, y, groups = notes(rng, 8192, 1) if notes_job else rhythms(rng, 49152, 1)
    z = forward(params, x)[-1]
    if notes_job:
        labels = y[:, 0].reshape(-1, 7)
        predicted = z[:, 0].reshape(-1, 7).argmax(1)
        ok = labels.argmax(1) == predicted
        regret = labels.max(1) - labels[np.arange(len(labels)), predicted]
        joint = regret.mean() + np.mean(abs(z[:, 1:] - y[:, 1:]))
        report = {
            "preferred_fraction": round(float(ok.mean()), 6),
            "regret": round(float(regret.mean()), 6),
            "gate_mae": round(float(abs(z[:, 1] - y[:, 1]).mean()), 6),
            "level_mae": round(float(abs(z[:, 2] - y[:, 2]).mean()), 6),
        }
    else:
        ok = (z[:, 0] > 0.5) == (y[:, 0] > 0.5)
        joint = np.mean(abs(z - y))
        report = {
            "onset_mae": round(float(abs(z[:, 0] - y[:, 0]).mean()), 6),
            "level_mae": round(float(abs(z[:, 1] - y[:, 1]).mean()), 6),
        }
    report["accuracy_per_style"] = {
        s: round(float(ok[groups == k].mean()), 5) for k, s in enumerate(styles)
    }
    return float(joint), report


class Network:
    def __init__(self, name, rng, dims):
        self.name = name
        self.params = []
        self.best = None
        self.best_loss = float("inf")
        self.best_step = 0
        for a, b in itertools.pairwise(dims):
            self.params.extend(
                [
                    (rng.normal(size=(a, b)) * np.sqrt(2 / a)).astype("f"),
                    np.zeros(b, "f"),
                ]
            )
        self.first = [np.zeros_like(x) for x in self.params]
        self.second = [np.zeros_like(x) for x in self.params]

    def fit(self, x, y, step, rate):
        levels = forward(self.params, x)
        out = levels.pop()
        grad = (out - y) * 6
        if self.name == "note":
            # Rank alternative lines by relative musical utility rather
            # than treating one possible continuation as the only truth.
            a = out[:, 0].reshape(-1, 7)
            b = y[:, 0].reshape(-1, 7)
            grad[:, 0] = (soft(a) - soft(b)).ravel() * 7 + 0.035 * (out[:, 0] - y[:, 0])
        else:
            grad[:, 0] *= 1.4
        grad /= len(x)
        for k in range(len(self.params) - 2, -1, -2):
            prev = levels.pop()
            dw, db = prev.T @ grad, grad.sum(0)
            if k:
                grad = (grad @ self.params[k].T) * (prev > 0)
            for j, g in [(k, dw), (k + 1, db)]:
                first = self.first[j] = 0.9 * self.first[j] + 0.1 * g
                second = self.second[j] = 0.999 * self.second[j] + 0.001 * g * g
                self.params[j] -= rate * (
                    first
                    / (1 - 0.9**step)
                    / (np.sqrt(second / (1 - 0.999**step)) + 1e-8)
                    + 0.0001 * self.params[j]
                )

    def check(self, step):
        loss, _ = evaluate(self.name, self.params)
        if loss < self.best_loss:
            self.best_loss = loss
            self.best_step = step
            self.best = [w.copy() for w in self.params]


def save(path, value):
    tmp = path.with_suffix(".partial")
    tmp.write_text(value, encoding="utf8")
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seconds", type=int, default=3600)
    parser.add_argument("--out", type=Path, default=ROOT / ".tmp/chip25")
    parser.add_argument("--steps", type=int, help="Replay a recorded run by step count")
    args = parser.parse_args()
    root = args.out
    root.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(375904)
    networks = [
        Network("note", rng, [36, 64, 32, 3]),
        Network("rhythm", rng, [43, 48, 32, 2]),
    ]

    def now():
        return dt.datetime.now(dt.UTC).isoformat(timespec="seconds")

    start = now()
    t = time.monotonic()
    step = 0

    def export(final=False):
        model = {"styles": styles}
        metrics = {
            "started_utc": start,
            "checkpoint_utc": now(),
            "seconds": round(time.monotonic() - t, 3),
            "steps": step,
            "note_decisions": step * 384,
            "pitch_candidates": step * 384 * 7,
            "rhythm_examples": step * 2048,
            "held_out": final,
        }
        for net in networks:
            arrays = [w.astype(float).round(6).tolist() for w in net.best]
            model[net.name] = arrays
            _, values = evaluate(
                net.name,
                [np.array(a, dtype="f") for a in arrays],
                39741 if final else 99017,
            )
            metrics[net.name] = {"step": net.best_step, **values}
        save(
            root / "style-weights.js",
            "// Generated by tools/train_styles.py\nexport default "
            + json.dumps(model, separators=(",", ":"))
            + "\n",
        )
        save(root / "style-metrics.json", json.dumps(metrics, indent=2) + "\n")
        print(json.dumps(metrics), flush=True)

    while True:
        step += 1
        # A warm-up with narrow intervals, followed by octave displacement,
        # conflicts between simultaneous voices and bar transitions.
        stage = int(step > 3000)
        rate = 0.0022 / (1 + step / 8300) ** 0.64
        x, y, _ = notes(rng, 384, stage)
        networks[0].fit(x, y, step, rate)
        x, y, _ = rhythms(rng, 2048, stage)
        networks[1].fit(x, y, step, rate)
        elapsed = time.monotonic() - t
        done = step >= args.steps if args.steps else elapsed >= args.seconds
        if step % 2000 == 0 or step in (250, 1000) or done:
            for net in networks:
                net.check(step)
            export(done)
            if done:
                break


if __name__ == "__main__":
    main()
