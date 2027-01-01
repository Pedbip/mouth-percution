"""Create controlled overlaps without moving a recording across data splits."""

from math import gcd

import numpy as np
import soundfile as sf
from ensemble_sources import INDEX, D, json
from scipy.signal import butter, resample_poly, sosfilt

SR = 11025
LENGTH = SR * 32


def clip(k, at, shift=0):
    with sf.SoundFile(D / f"jukebox-{k}_1.mp3") as f:
        sr = f.samplerate
        rate = round(SR * 2 ** (-shift / 12))
        n = int((LENGTH + 10) * sr / rate)
        f.seek(int(max(0, len(f) - n) * at))
        x = f.read(n, dtype="float32", always_2d=True).mean(axis=1)
    g = gcd(rate, sr)
    x = resample_poly(x, rate // g, sr // g)[:LENGTH]
    x = sosfilt(butter(3, [90, 3700], fs=SR, btype="bandpass", output="sos"), x)
    x = np.resize(x, LENGTH)
    return (0.070 / (np.std(x) + 1e-7) * x).astype("<f4")


def prepare():
    rows = json.loads(INDEX.read_text(encoding="utf8"))["jukebox"]
    pairs = []
    for j, (split, key, role, *_) in enumerate(rows):
        rng = np.random.default_rng(202601 + j)
        singers = [
            k for s, k, r, *_ in rows if s == split and r == "singer" and k != key
        ]
        for take in range(2):
            index = len(pairs)
            source = rng.choice(singers)
            singer = clip(
                source, rng.uniform(0.05, 0.95), rng.choice([-3, 0, 0, 3, 5, 7, 10])
            )
            backing = clip(key, 0.22 + 0.56 * take)
            gain = rng.uniform(0.36, 0.94) if take == 0 else rng.uniform(0.9, 1.55)
            # The untreated sources are only used as references. Inputs to
            # the classifier are computed on the summed waveform in JavaScript.
            np.stack([singer * gain, backing]).astype("<f4").tofile(
                D / f"pair-{index}.f32"
            )
            pairs.append([split, role, key, str(source)])
    (D / "pairs.json").write_text(json.dumps(pairs))


if __name__ == "__main__":
    prepare()
