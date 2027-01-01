"""Learn aggregate textures from two supplied files without storing audio or notes."""

import argparse
import json
import os
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import itertools

import numpy as np
import soundfile as sf
from scipy.ndimage import gaussian_filter1d, median_filter
from scipy.signal import correlate, find_peaks, resample_poly

RATE, HOP, SIZE = 11025, 128, 1024
hz = np.fft.rfftfreq(SIZE, 1 / RATE)
window = np.hanning(SIZE).astype("f")
features = [
    "tempo",
    "attacks",
    "lows",
    "treble",
    "center",
    "bed",
    "range",
    "tail",
    "stereo",
    "swing",
    "pulse",
    "crisp",
]


def measure(samples, sr, kind):
    mono = samples.mean(axis=1)
    if len(samples) < sr * 4 or np.mean(mono**2) < 1e-8:
        return
    stereo = np.std(samples[:, 0] - samples[:, -1]) / (2 * np.std(mono) + 1e-9)
    x = resample_poly(mono, RATE, sr)
    frames = np.lib.stride_tricks.sliding_window_view(x, SIZE)[::HOP]
    spec = np.abs(np.fft.rfft(frames * window))
    spectrum = spec**2
    envelope = np.sqrt(spectrum.sum(axis=1))
    low, q, top = np.quantile(envelope, [0.12, 0.50, 0.94]) + 1e-6
    floor = low / top
    spread = np.clip(20 * np.log10(top / q), 0, 30)
    # Compression before spectral flux keeps quiet, high notes audible
    # in the presence of a much louder low drum or a central handpan note.
    mag = np.log1p(spec * 75 / top)
    delta = np.maximum(0, np.diff(mag, axis=0))
    flux = gaussian_filter1d(delta.sum(axis=1), 0.9)
    contrast = np.maximum(0, flux - median_filter(flux, 23))
    height = np.quantile(contrast, 0.97)
    hits = find_peaks(
        contrast, distance=7, prominence=0.20 * height, height=0.17 * height
    )[0]
    attacks = len(hits) * sr / len(mono)
    if attacks < 0.15:
        return
    avg = spectrum.mean(axis=0)
    avg = avg / (avg.sum() + 1e-8)
    lows = avg[hz < 150].sum()
    treble = avg[hz > 1950].sum()
    center = (avg * hz).sum()
    crisp = delta[:, hz > 2800].sum() / (delta.sum() + 1e-6)
    # A pulse is an estimate, especially for music in free time.
    fps = RATE / HOP
    ac = correlate(
        contrast - contrast.mean(),
        contrast - contrast.mean(),
        mode="full",
        method="fft",
    )[len(contrast) - 1 :]
    ac = ac / (ac[0] + 1e-6)
    target = 80 if kind == "pan" else 118
    k = np.arange(
        round(60 * fps / (125 if kind == "pan" else 185)),
        round(60 * fps / (48 if kind == "pan" else 71)),
    )
    support = (
        ac[k]
        + 0.58 * ac[2 * k]
        + 0.28 * ac[3 * k]
        - 0.20 * np.log2((fps * 60 / k) / target) ** 2
    )
    period = k[support.argmax()]
    pulse = max(0, ac[period])
    tempo = fps * 60 / period
    swing = max(0, ac[round(period * 0.67)] - ac[round(period * 0.50)])
    tails = []
    for i, j in itertools.pairwise(hits):
        if j - i >= 16:
            tails.append(
                envelope[i + 13 : i + 16].mean() / (envelope[i : i + 6].max() + 1e-6)
            )
    tail = float(np.clip(np.median(tails), 0, 1)) if tails else floor
    return np.array(
        [
            tempo,
            attacks,
            lows,
            treble,
            center,
            floor,
            spread,
            tail,
            stereo,
            swing,
            pulse,
            crisp,
        ]
    )


def analyze(path, kind):
    rows = []
    with sf.SoundFile(path) as f:
        duration = len(f) / f.samplerate
        for i, chunk in enumerate(
            f.blocks(blocksize=f.samplerate * 12, dtype="float32", always_2d=True)
        ):
            row = measure(chunk, f.samplerate, kind)
            if row is not None:
                rows.append([i, *row])
    return duration, np.array(rows)


def fit(data):
    # Blocked split keeps neighbouring 12 s windows in the same minute.
    is_test = (data[:, 0] // 5) % 5 == 3
    x = data[:, 1:]
    if len(x) < 50 or not is_test.any():
        raise ValueError("Use longer reference collections")
    train = x[~is_test]
    low, high = np.quantile(train, [0.02, 0.98], axis=0)
    x = np.clip(x, low, high)
    scale = x[~is_test].std(axis=0) + 0.0001
    weights = np.array([0.8, 1.5, 1, 0.8, 1.1, 1.3, 0.7, 1, 0.42, 0.25, 0.58, 0.6])
    train = x[~is_test] / scale * weights
    test = x[is_test] / scale * weights
    rng = np.random.default_rng(379128)

    def errors(rows, centers):
        return ((rows[:, None] - centers[None]) ** 2).sum(axis=2)

    best = np.inf
    for _ in range(40):
        means = train[rng.choice(len(train), 4, replace=False)]
        for j in range(70):
            labels = errors(train, means).argmin(1)
            newer = np.array(
                [
                    train[labels == i].mean(0)
                    if (labels == i).any()
                    else train[rng.integers(len(train))]
                    for i in range(4)
                ]
            )
            if np.allclose(newer, means):
                break
            means = newer
        cost = errors(train, means).min(1).mean()
        if cost < best:
            best = cost
            centers = means
    error = errors(test, centers).min(1).mean()
    constant = errors(test, train.mean(0, keepdims=True)).mean()
    counts = np.bincount(errors(train, centers).argmin(1), minlength=4)
    profiles = []
    for c, count in zip(centers * scale / weights, counts):
        profiles.append(
            dict(
                weight=round(float(count / len(train)), 4),
                **dict(zip(features, c.round(5).tolist())),
            )
        )
    # Aggregate changes in density and resonance, with no sequence retained.
    # Only count consecutive windows that are both in the same split.
    order = np.argsort(centers[:, 1])
    labels = errors(x / scale * weights, centers[order]).argmin(1)
    prior = counts[order] / len(train)
    consecutive = np.diff(data[:, 0]) == 1

    def pairs(mask):
        ok = mask[:-1] & mask[1:] & consecutive
        return labels[:-1][ok], labels[1:][ok]

    a, b = pairs(~is_test)
    changes = np.tile(prior * 5, (4, 1))
    np.add.at(changes, (a, b), 1)
    changes /= changes.sum(axis=1, keepdims=True)
    src, dst = pairs(is_test)
    if not len(dst):
        raise ValueError("Need consecutive windows in the held-out split")
    return (
        sorted(profiles, key=lambda p: p["attacks"]),
        changes.round(6).tolist(),
        {
            "training": len(train),
            "test": len(test),
            "mean_error": round(float(constant), 4),
            "cluster_error": round(float(error), 4),
            "train_pairs": len(a),
            "test_pairs": len(src),
            "independent_nll": round(float(-np.log(prior[dst]).mean()), 5),
            "transition_nll": round(float(-np.log(changes[src, dst]).mean()), 5),
        },
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("chip", type=Path)
    parser.add_argument("pan", type=Path)
    parser.add_argument("--out", type=Path, default=Path(".tmp/chip25"))
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    presets = {"changes": {}}
    metrics = {}
    for kind in ("chip", "pan"):
        seconds, data = analyze(getattr(args, kind), kind)
        np.save(args.out / (kind + "-reference.npy"), data)
        presets[kind], presets["changes"][kind], report = fit(data)
        report["seconds"] = round(seconds, 2)
        metrics[kind] = report
        print(kind, report, flush=True)
    (args.out / "reference-weights.js").write_text(
        "// Aggregate texture centroids from tools/reference_profiles.py\nexport default "
        + json.dumps(presets, indent=2)
        + "\n"
    )
    (args.out / "reference-metrics.json").write_text(
        json.dumps(metrics, indent=2) + "\n"
    )
