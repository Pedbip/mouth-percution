"""Read only the historical recordings already present in the local corpus."""

import json
from math import gcd
from pathlib import Path
from collections import Counter

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly, butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / ".tmp/real"
DEST = ROOT / ".tmp/parts"
SR = 11025


def split_artists(ids):
    # One connected component per set of overlapping performer credits.
    credits = {}
    for line in (DATA / "metadata.jsonl").open(encoding="utf8"):
        meta = json.loads(line)
        k = meta["Id"].split("-")[-1].strip("/")
        if k in ids:
            credits[k] = {
                row["Name"].lower().strip()
                for row in meta["Contributors"]
                if row["Role"].startswith(
                    ("Vocal", "Musical Group", "Instrumentalist", "Conductor")
                )
            }
    assert set(credits) == set(ids)
    groups = []
    for key in sorted(ids):
        people, songs = credits[key], {key}
        for old, tracks in groups.copy():
            if old & people:
                people = people | old
                songs |= tracks
                groups.remove((old, tracks))
        groups.append((people, songs))
    partitions = ["train", "validation", "test"]
    targets = [0.68, 0.14, 0.18]
    used = np.zeros(3)
    sets = [set() for _ in partitions]
    assigned = {}
    for people, songs in sorted(groups, key=lambda pair: -len(pair[1])):
        lane = int(np.argmax(len(ids) * np.array(targets) - used))
        used[lane] += len(songs)
        sets[lane].update(people)
        for k in songs:
            assigned[k] = partitions[lane]
    assert all(not a & b for i, a in enumerate(sets) for b in sets[:i])
    print(
        "performers",
        [len(s) for s in sets],
        "uncredited",
        sum(not x for x in credits.values()),
    )
    return assigned


def excerpt(key):
    with sf.SoundFile(DATA / f"jukebox-{key}_1.mp3") as f:
        rate = f.samplerate
        f.seek(max(0, (len(f) - 32 * rate) // 2))
        x = f.read(32 * rate, dtype="float32", always_2d=True).mean(axis=1)
    g = gcd(SR, rate)
    x = resample_poly(x, SR // g, rate // g)
    x = sosfilt(butter(3, [80, 3900], fs=SR, btype="bandpass", output="sos"), x)
    return (x * (0.075 / (np.std(x) + 1e-8))).astype("<f4")


if __name__ == "__main__":
    DEST.mkdir(parents=True, exist_ok=True)
    rows = json.loads((ROOT / "tools/ensembles.json").read_text(encoding="utf8"))[
        "jukebox"
    ]
    split = split_artists({r[1] for r in rows})
    print(Counter(split.values()))
    for row in rows:
        row[0] = split[row[1]]
        excerpt(row[1]).tofile(DEST / (row[1] + ".f32"))
    (DEST / "tracks.json").write_text(json.dumps(rows))
