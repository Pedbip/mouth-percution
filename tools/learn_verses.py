"""Train small ensembles without retaining any lyrics or recordings.

python tools/learn_verses.py --seconds 3600
python tools/learn_verses.py --seconds 3600 --pairs .tmp/verse/pair-examples.json
"""

import os

for var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ[var] = "1"

import argparse
import datetime
import json
import time
import unicodedata
from pathlib import Path

import numpy as np
from repertoire import CACHE, ROOT, parse

RATIOS = np.array([0.50, 0.75, 1.0, 1.5, 2.0, 3.0])
GROUPS = ["train", "validation", "test"]


def shape(text):
    plain = unicodedata.normalize("NFD", text.casefold())
    letters = "".join(c for c in plain if c.isalpha())
    return [
        min(1, len(letters) / 5),
        int(letters.endswith(tuple("aeiouyæœ"))),
        int(any(c in "aou" for c in letters)),
    ]


def song(rows):
    # A tie or melisma with no new words extends the preceding syllable.
    notes = []
    for t, d, _, syll, text in sorted(rows, key=lambda x: x[0]):
        if not syll and notes and abs(notes[-1][0] + notes[-1][1] - t) < 0.001:
            notes[-1][1] += d
        elif syll and text and (not notes or t > notes[-1][0]):
            notes.append([t, d, syll in ("single", "begin"), *shape(text)])
    start = 0
    for k, (t, dur, *_) in enumerate(notes):
        if k + 1 < len(notes) and notes[k + 1][0] - t - dur < 0.25:
            continue
        phrase = notes[start : k + 1]
        start = k + 1
        if len(phrase) < 3:
            continue
        # A phrase's allotted time and syllable count are known at inference.
        unit = sum(n[1] for n in phrase) / (len(phrase) + 0.75)
        for j, (on, d, *_) in enumerate(phrase):
            v = [
                int(j == 0),
                int(j == len(phrase) - 1),
                j / (len(phrase) - 1),
                min(1, len(phrase) / 16),
                int(abs(on - round(on)) < 0.001),
                int(abs(2 * on - round(2 * on)) < 0.001),
            ]
            for a in range(j - 2, j + 3):
                v.extend(phrase[a][2:] if 0 <= a < len(phrase) else [0] * 4)
            yield v, int(np.argmin(np.abs(np.log(unit * RATIOS / d))))


def sources():
    data = {k: [] for k in GROUPS}
    for split, num, _, path in json.loads(
        (ROOT / "tools/repertoire.json").read_text(encoding="utf8")
    ):
        if not (CACHE / f"{num}.mscx").is_file():
            raise FileNotFoundError(num)
        rows = []
        parse(num, path, vocal=rows, with_text=True)
        examples = list(song(rows))
        if examples:
            data[split].append(examples)
    return data


def pack(sets):
    x, y = zip(*(r for group in sets for r in group))
    return np.array(x, dtype=np.float32), np.asarray(y)


def forward(x, model):
    w, b, u, c = model
    h = np.tanh(x @ w + b)
    out = h @ u + c
    p = np.exp(out - out.max(axis=1, keepdims=True))
    return h, p / p.sum(axis=1, keepdims=True)


def loss(p, y):
    return float(-np.log(np.maximum(p[np.arange(len(y)), y], 1e-12)).mean())


def train(x, y, valid, classes, rng, width, epochs, batch, lr):
    d = x.shape[1]
    theta = [
        rng.normal(0, 1 / np.sqrt(d), (d, width)).astype("f"),
        np.zeros(width, "f"),
        rng.normal(0, 1 / np.sqrt(width), (width, classes)).astype("f"),
        np.zeros(classes, "f"),
    ]
    m, v = [[np.zeros_like(a) for a in theta] for _ in range(2)]
    penalty = 10 ** rng.uniform(-5, -2.7)
    drop = rng.uniform(0.015, 0.18)
    best, weights = np.inf, None
    step = 0
    for ep in range(epochs):
        order = rng.permutation(len(x))
        for a in range(0, len(x), batch):
            subset = order[a : a + batch]
            if len(subset) < 4:
                continue
            step += 1
            features = x[subset]
            # Mask shape flags to generalize between orthography and IPA.
            features = features * (rng.random(features.shape, dtype="f") > drop) / (1 - drop)
            h, error = forward(features, theta)
            error[np.arange(len(h)), y[subset]] -= 1
            error /= len(h)
            delta = (error @ theta[2].T) * (1 - h * h)
            grad = [features.T @ delta, delta.sum(0), h.T @ error, error.sum(0)]
            scale = lr * np.sqrt(1 - 0.999**step) / (1 - 0.9**step)
            for i, g in enumerate(grad):
                g += penalty * theta[i]
                m[i] = 0.9 * m[i] + 0.1 * g
                v[i] = 0.999 * v[i] + 0.001 * g * g
                theta[i] -= scale * m[i] / (np.sqrt(v[i]) + 1e-8)
        score = loss(forward(valid[0], theta)[1], valid[1])
        if score < best:
            best, weights = score, [a.copy() for a in theta]
    return best, weights, step


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seconds", type=int, default=3600)
    parser.add_argument("--pairs", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / ".tmp/verse")
    args = parser.parse_args()
    if args.pairs and args.pairs.resolve() == (args.output / "pairs.json").resolve():
        parser.error(
            "Input and output must be different files. Use pair-examples.json for the training data."
        )
    rng = np.random.default_rng(20270102)
    args.output.mkdir(exist_ok=True, parents=True)
    data = json.loads(args.pairs.read_text(encoding="utf8")) if args.pairs else sources()
    name = "pairs" if args.pairs else "prosody"
    classes = 2 if args.pairs else len(RATIOS)
    train_set = data["train"]
    _, labels = pack(train_set)
    valid = pack(data["validation"])
    counts = {s: [len(data[s]), sum(map(len, data[s]))] for s in GROUPS}
    print(name, counts, flush=True)
    start = time.monotonic()
    now = datetime.datetime.now(datetime.UTC).isoformat()
    report = {"start": now, "sets": counts}
    pool, steps, rounds, samples, last, active = [], 0, 0, 0, -100, 0
    while active < args.seconds or rounds < 4:
        # Bag at song level. Never use test scores to select models.
        ids = rng.integers(len(train_set), size=len(train_set))
        x, y = pack([train_set[i] for i in ids])
        epochs = int(rng.integers(10, 27))
        before = time.monotonic()
        score, weights, n = train(
            x,
            y,
            valid,
            classes,
            rng,
            int(rng.choice([12, 20, 28, 36, 48, 64])),
            epochs,
            int(rng.choice([96, 160, 224])),
            rng.uniform(0.0025, 0.009),
        )
        active += time.monotonic() - before
        samples += len(x) * epochs
        rounds += 1
        steps += n
        pool.append((score, weights))
        pool.sort(key=lambda z: z[0])
        pool = pool[:8]
        if active - last > 60 or active >= args.seconds or rounds == 4:
            last = active
            report.update(
                trainSeconds=round(active, 2),
                elapsed=round(time.monotonic() - start, 2),
                candidates=rounds,
                steps=steps,
                examples=samples,
                bestValidation=round(pool[0][0], 6),
            )
            print(report, flush=True)
            payload = [[[round(float(e), 5) for e in a.flat] for a in w] for _, w in pool]
            (args.output / f"{name}.json").write_text(json.dumps(payload, separators=(",", ":")))
            (args.output / f"{name}-run.json").write_text(json.dumps(report, indent=2))
    test, y = pack(data["test"])
    probability = np.mean([forward(test, w)[1] for _, w in pool], axis=0)
    prior = np.bincount(labels, minlength=classes) / len(labels)
    report.update(
        testNLL=round(loss(probability, y), 6),
        baselineNLL=round(loss(np.broadcast_to(prior, probability.shape), y), 6),
        accuracy=round(float(np.mean(probability.argmax(1) == y)), 6),
        baselineAccuracy=round(float(np.mean(y == prior.argmax())), 6),
    )
    (args.output / f"{name}-run.json").write_text(json.dumps(report, indent=2))
    print(report, flush=True)


if __name__ == "__main__":
    main()
