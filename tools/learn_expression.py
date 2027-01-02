"""Learn variation within a single sustained sound, independent of key or words.

Usage: python tools/learn_expression.py --voice .tmp/vocals.wav
Uses the existing authorized, local National Jukebox cache. No network access.
"""

import os

os.environ["OPENBLAS_NUM_THREADS"] = "1"

import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, resample_poly, sosfilt

ROOT = Path(__file__).resolve().parents[1]
POINTS = 21
T = np.linspace(0, 1, POINTS)


def residual(values, limit):
    n = len(values)
    mid = slice(n // 4, n - n // 4)
    x = gaussian_filter1d(values, 1.25)
    x = np.clip(x - np.median(x[mid]), -limit, limit)
    return np.interp(T, np.linspace(0, 1, n), x)


def gestures(file):
    """Conservative pitch tracks from periodic frames, not a note transcription."""
    samples, sr = sf.read(file, always_2d=True)
    data = resample_poly(samples.mean(axis=1), 8000, sr)
    data = sosfilt(butter(3, [80, 3050], fs=8000, btype="bandpass", output="sos"), data)
    frames = np.lib.stride_tricks.sliding_window_view(data, 400)[::80]
    rms = np.sqrt(np.mean(frames**2, axis=1))
    gate = np.quantile(rms, 0.92) * 0.17
    f0 = np.full(len(rms), np.nan)
    bright = np.log(
        np.maximum(1e-5, np.std(np.diff(frames, axis=1), axis=1) / np.maximum(rms, 1e-6))
    )
    for n in np.flatnonzero(rms > gate):
        win = frames[n]
        ac = np.correlate(win, win, "full")[399:511]
        ac /= max(1e-7, ac[0])
        peak = np.flatnonzero((ac[1:-1] > ac[:-2]) & (ac[1:-1] >= ac[2:])) + 1
        peak = peak[(peak >= 13) & (peak <= 97)]
        if not peak.size or ac[peak].max() < 0.57:
            continue
        lag = peak[np.argmax(ac[peak] >= ac[peak].max() * 0.92)]
        p = lag + 0.5 * (ac[lag - 1] - ac[lag + 1]) / (ac[lag - 1] + ac[lag + 1] - 2 * ac[lag])
        f0[n] = -12 * np.log2(p)
    rows = []
    a = 0
    for b in range(len(frames) + 1):
        if (
            b < len(frames)
            and np.isfinite(f0[b])
            and (b == a or (abs(f0[b] - f0[b - 1]) < 0.95 and abs(f0[b] - f0[a:b].mean()) < 1.3))
        ):
            continue
        if 16 <= b - a <= 150:
            pitch = residual(f0[a:b], 0.9)
            level = residual(np.log(np.maximum(rms[a:b], 1e-7)), 0.95)
            color = residual(bright[a:b], 0.65)
            if np.std(pitch) > 0.03 and np.ptp(pitch) < 1.65:
                rows.append(np.r_[pitch, level, color])
        a = b if b < len(frames) and np.isfinite(f0[b]) else b + 1
    return np.array(rows)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--voice", type=Path, required=True, help="Isolated user-provided vocal")
    args = cli.parse_args()
    files = json.loads((ROOT / "tools/ensembles.json").read_text(encoding="utf8"))["jukebox"]
    data = {key: [] for key in ["train", "validation", "test"]}
    for split, ident, role, year, _ in files:
        if role != "singer" or int(year) > 1915:
            continue
        file = ROOT / ".tmp/real" / f"jukebox-{ident}_1.mp3"
        x = gestures(file)
        if len(x) >= 20:
            data[split].append(x)
    own = gestures(args.voice)
    groups = data["train"]
    # Balance recordings. Keep the modern reference, absent from the
    # historical validation and test sets, at one quarter of the weight.
    weights = np.concatenate(
        [np.full(len(x), 0.75 / (len(groups) * len(x))) for x in groups]
        + [np.full(len(own), 0.25 / len(own))]
    )
    rows = np.vstack([*groups, own])
    mean = weights @ rows
    _, scales, axes = np.linalg.svd((rows - mean) * np.sqrt(weights[:, None]), full_matrices=False)

    def explained(key, k):
        x = np.vstack(data[key]) - mean
        return float(np.sum((x @ axes[:k].T) ** 2) / np.sum(x * x))

    count = next((k for k in range(3, 13) if explained("validation", k) >= 0.75), 12)
    print({key: (len(batch), sum(map(len, batch))) for key, batch in data.items()})
    print(
        "Reference",
        len(own),
        "components",
        count,
        "validation",
        explained("validation", count),
        "test",
        explained("test", count),
    )
    model = {
        "mean": mean.round(5).tolist(),
        "modes": (axes[:count] * scales[:count, None]).round(5).tolist(),
    }
    output = ROOT / "docs/vocal-expression.js"
    output.write_text(
        "// Within-note statistics from tools/learn_expression.py\nexport default "
        + json.dumps(model, separators=(",", ":"))
        + "\n",
        encoding="utf8",
    )


if __name__ == "__main__":
    main()
