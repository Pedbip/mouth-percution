"""Prepare isolated notes from nbrosowsky/tonejs-instruments, CC BY 3.0.

See CALIBRACAO.md for the source revision and the expected directory layout.
"""

import json
from pathlib import Path
import re

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

root = Path(__file__).resolve().parents[1] / ".tmp/source24"
out = []
for path in sorted(root.glob("samples/*/*.mp3"), key=lambda p: p.as_posix().lower()):
    key = path.stem
    if not re.fullmatch(r"[A-G]s?\d", key):
        continue
    x, s = sf.read(path, dtype="float32", always_2d=True)
    x = resample_poly(x.mean(axis=1), 22050, s)
    if not len(x) or not np.isfinite(x).all() or np.max(abs(x)) == 0:
        raise ValueError(path)
    m = (
        (int(key[-1]) + 1) * 12
        + dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)[key[0]]
        + int("s" in key)
    )
    x = x[np.argmax(abs(x) > np.max(abs(x)) * 0.022) :][:44100]
    x = x / np.max(abs(x)) * 0.5
    x.astype("float32").tofile(root / f"{len(out)}.pcm")
    out.append([path.parent.name, key, m])
if not out:
    raise SystemExit(f"Missing note samples in {root / 'samples'}")
(root / "notes.json").write_text(json.dumps(out))
print(len(out), "isolated notes")
