"""Fit relative syllable durations from local OpenScore annotations.

Run python tools/train_vocal.py --voice LOCAL_ISOLATED_VOCAL.wav
Requires the existing score cache. No audio, words or melodies are serialized.
"""
import argparse
import json
from collections import Counter

import numpy as np
import soundfile as sf
from scipy.signal import find_peaks, resample_poly
from repertoire import ROOT, CACHE, parse

# Relative note lengths in units of the local syllable pulse.
CENTRES = np.array([.50, .75, 1., 1.5, 2., 3.])
TAGS = ["open", "inside", "close", "word", "accent"]


def examples(vocal):
    anchors = []
    for t, d, pitch, syllable in sorted(vocal, key=lambda x: x[0]):
        if not syllable and anchors and abs(anchors[-1][0] + anchors[-1][1] - t) < .001:
            anchors[-1][1] += d
        elif syllable and (not anchors or t > anchors[-1][0]):
            anchors.append([t, d, pitch, syllable])
    for i, (t, d, _, syllable) in enumerate(anchors):
        before = anchors[i-1]
        first = i == 0 or t - before[0] - before[1] > .24
        gap = anchors[i+1][0]-t-d if i+1 < len(anchors) else 10
        last = gap > .24
        accent = abs(t-round(t)) < .001
        tag = ("close" if last else "open" if first else "inside"
               if syllable in ("middle", "end") else "accent" if accent else "word")
        # Leave the target out when estimating the local syllable pulse.
        window = anchors[max(i-6, 0):i] + anchors[i+1:i+7]
        if len(window) >= 4 and d > .05:
            ref = np.median([x[1] for x in window])
            yield TAGS.index(tag), int(np.argmin(abs(np.log(CENTRES * ref / d))))


def performance(file):
    """Aggregate voiced stretches from a single, user-provided isolated track."""
    data, sr = sf.read(file, always_2d=True)
    y = resample_poly(data.mean(axis=1), 8000, sr)
    frames = np.lib.stride_tricks.sliding_window_view(y, 400)[::80]
    levels = np.sqrt(np.mean(frames ** 2, axis=1))
    f0 = np.full(len(frames), np.nan)
    for i in np.flatnonzero(levels > np.quantile(levels, .9)*.1):
        s = frames[i] - frames[i].mean()
        ac = np.correlate(s,s,'full')[399:]
        ac /= max(ac[0],1e-6)
        peaks = find_peaks(ac[12:114], height=.6)[0]+12
        if not len(peaks):
            continue
        p = peaks[np.argmax(ac[peaks])]
        offset = .5*(ac[p-1]-ac[p+1])/(ac[p-1]+ac[p+1]-2*ac[p])
        f0[i] = 12*np.log2(8000/(p+offset))
    # Split on unvoiced frames, slides and sustained pitch changes.
    tones = []
    start = 0
    for i, note in enumerate(f0):
        if i == start:
            continue
        if (not np.isfinite(f0[start]) or not np.isfinite(note)
                or abs(note - np.mean(f0[max(i-7,start):i])) > .8):
            if i-start >= 22 and np.isfinite(f0[start]):
                tones.append((f0[start:i], levels[start:i]))
            start = i if np.isfinite(note) else i+1
    if len(tones) < 8:
        raise ValueError("Insufficient isolated singing for calibration")
    attacks, drift, depth, rate, fade = [], [], [], [], []
    for notes, rms in tones:
        mid = np.median(notes[5:-5])
        attacks.append(abs(notes[:3].mean()-mid))
        drift.append(abs(notes[-3:].mean()-mid))
        fade.append(rms[-4:].mean()/np.median(rms[5:-5]))
        if len(notes) >= 35:
            secs = np.arange(len(notes))*.01
            dev = notes-np.polyval(np.polyfit(secs,notes,1),secs)
            hz = np.arange(4,7,.05)
            spectrum = np.abs(np.exp(-2j*np.pi*np.outer(hz,secs))@dev)*2/len(dev)
            rate.append(hz[spectrum.argmax()])
            depth.append(spectrum.max())
    if len(rate)<3:
        raise ValueError("Need longer held notes for vibrato")
    return {k:round(float(np.median(v)),4) for k,v in
            dict(attack=attacks, release=drift, decay=fade, vibrato=depth, hz=rate).items()}, len(tones), len(rate)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--voice", required=True)
    args=parser.parse_args()
    rows = {group: np.zeros((len(TAGS), len(CENTRES))) for group in ["train","validation","test"]}
    works=Counter()
    for group, number, _, path in json.loads((ROOT/"tools/repertoire.json").read_text(encoding="utf8")):
        if not (CACHE/f"{number}.mscx").is_file():
            raise FileNotFoundError(f"Missing local score {number}")
        vocal=[]
        parse(number, path, vocal=vocal)
        data=list(examples(vocal))
        if not data:
            continue
        works[group]+=1
        for context, length in data:
            rows[group][context,length]+=1
    counts=rows["train"]
    base=(counts.sum(0)+1)/(counts.sum()+len(CENTRES))
    def estimate(k):
        return (counts+k*base)/(counts.sum(1,keepdims=True)+k)
    def nll(p,group):
        return -np.sum(np.log(p)*rows[group])/rows[group].sum()
    smoothing=min([1, 5, 20, 50, 100, 200], key=lambda k:nll(estimate(k),"validation"))
    prob=estimate(smoothing)
    voice, holds, vibratos = performance(args.voice)
    profile=dict(ratios=CENTRES.tolist(), timing=dict(zip(TAGS,prob.round(5).tolist())),voice=voice)
    report=dict(scores=dict(works),syllables={k:int(v.sum()) for k,v in rows.items()},
                held=holds,longHolds=vibratos,smoothing=smoothing,
                testLoss=round(nll(prob,"test"),5),baselineLoss=round(nll(base,"test"),5))
    print(report,profile)
    (ROOT/"docs/vocal-profile.js").write_text(
        "// Generated by tools/train_vocal.py. Relative durations and aggregate expression only.\n"
        + "export default "+json.dumps(profile,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    (ROOT/"tools/vocal-metrics.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")


if __name__=="__main__":
    main()
