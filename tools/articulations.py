"""Extra role-specific samples for browser arrangements. Run alongside bank.py."""
from pathlib import Path
import subprocess
import os
import sys

BASE = Path(__file__).resolve().parents[1]
out=Path(os.environ.get("MOUTH_DOCS",BASE/"docs")).resolve()
(out/"bank").mkdir(parents=True,exist_ok=True)
SOURCES = dict(omni="Omnichord", pan="Handpan", body="HandMusic")

if len(sys.argv) == 1:
    for name, folder in SOURCES.items():
        checkout = next((BASE.parent / folder).glob("*-composer"))
        py = next(checkout.glob(".venv-*/Scripts/python.exe"), Path(sys.executable))
        subprocess.run([str(py), "-B", __file__, name], check=True)
    sys.exit()

name = sys.argv[1]
src = next((BASE.parent / SOURCES[name]).glob("*-composer/skills/*-composer"))
sys.path.insert(0, str(src / "scripts"))
import numpy as np
import soundfile as sf


def store(label, samples, sr):
    x = np.array(samples, dtype=float)
    if x.ndim > 1:
        x = x.mean(axis=1)
    x = x[:int(sr*2.45)]
    x -= x.mean()
    peak = np.max(abs(x))
    assert np.isfinite(peak) and peak > 1e-6
    x *= min(.93 / peak, .16 / max(1e-6, np.std(x[:int(sr*.32)])))
    n = min(len(x)//8, int(sr*.02))
    x[-n:] *= np.linspace(1, 0, n)
    dest = out / "bank" / f"{name}-{label}.mp3"
    sf.write(dest, x, sr, compression_level=.5)
    print(dest.name, len(x), round(float(np.std(x)), 4))


if name == "omni":
    import omni
    import native84
    import percussion
    cfg = dict(brightness=1, attack=1, decay=1, tremoloDepth=.33, tremoloHz=5.6)
    for kit in ["om84","om108"]:
        for midi, lane in [(36,"kick"),(38,"snare"),(42,"hat")]:
            y = percussion.make_hit(midi,kit,0,131)
            if kit == "om84":
                y = native84.color_hit(midi,y)
            store(f"{kit}-{lane}",y,percussion.SR)
    for tone, midi in [("bass",40),("pulse",64),("trem",64)]:
        store(tone,native84.electronic(tone,midi,1.9,1,440,0,0,cfg),omni.SR)
    store("organ",native84.chord([60],1.8,440,cfg,root=False),omni.SR)
    store("electric",omni.tone("electricbass",40,1.9,1,440,0),omni.SR)
elif name == "pan":
    from handpan import patch
    from metal import strike, SR
    p = patch(dict(instrument="handpan",tone="nitrided"),440)
    for i,tech in enumerate(["gu","slap","chick"]):
        y = strike(p["hz"][0],p["hz"][0],.82,tech,0,p,np.random.default_rng(33+i))
        store(tech,y,SR)
else:
    # The body kit is unpitched. Excite pitched resonances with its own
    # transients so a body-only arrangement can also carry the melody.
    import body
    from scipy.signal import iirpeak, lfilter
    for label, voice, midi, decay in [
        ("snap","@estalo-01",64,.42),("chest","@peito-01",40,.48),
        ("clap","@palma-01",60,.76),("tap","@dedos-01",60,.60)]:
        rate = 44100
        f = 440*2**((midi-69)/12)
        samples = body.sample(voice,rate)
        source = np.zeros(rate*2)
        source[:len(samples)] = samples
        y = np.zeros_like(source)
        for k,weight in [(1,1),(2,.30),(3,.10),(4,.05)]:
            b,a=iirpeak(f*k,np.pi*f*k*decay/(1+.3*k),fs=rate)
            mode=lfilter(b,a,source)
            y += weight * mode / max(1e-9,np.max(abs(mode)))
        store(label,y+.15*source,rate)
