"""Render isolated notes from neighboring Composer checkouts. No user audio."""
from pathlib import Path
import json, sys, subprocess
base = Path(__file__).resolve().parents[1]
work = base / ".tmp"
work.mkdir(exist_ok=True)
folders = dict(pan="Handpan", omni="Omnichord", sea="Seaboard", sty="Stylophone",
               air="Theremin", live="LivenAmbient", body="HandMusic", xy="Kaossilator", chip="HandMusic", ota="Otamatone")
if __name__ == "__main__" and len(sys.argv)==1:
    result = {}
    for f, folder in folders.items():
        repo = next((base.parent / folder).glob("*-composer"))
        py = next(repo.glob(".venv-*/Scripts/python.exe"), Path(sys.executable))
        subprocess.run([str(py), "-B", __file__, f], cwd=base, check=True)
        result[f]=json.loads((work/(f+".json")).read_text(encoding="utf8"))
    (base/"docs/catalog.json").write_text(json.dumps(result, ensure_ascii=False, indent=1),encoding="utf8")
    sys.exit()
key = sys.argv[1]
src = next((base.parent/folders[key]).glob("*-composer/skills/*-composer"))
sys.path.insert(0,str(src/"scripts"))
import numpy as np
import soundfile as sf
rows=[]
def add(name, audio, rate=44100, root=60, hit=False):
    x = np.asarray(audio,dtype=float)
    if x.ndim>1: x=x.mean(axis=1)
    x=x[:int(2.6*rate)].copy()
    peak=np.max(abs(x))
    assert peak>1e-6 and np.isfinite(peak), name
    nz=np.flatnonzero(abs(x)>peak*.002)
    x=x[max(0,nz[0]-100):nz[-1]+400]
    n=min(len(x)//2,int(rate*.035))
    x[-n:]*=np.linspace(1,0,n)
    # Bound the peak on transients and equalize sustained power.
    x*=min(.91/peak, .165/max(1e-6,np.std(x[:int(.4*rate)])))
    sf.write(base/f"docs/bank/{key}{len(rows)}.mp3",x,rate,compression_level=.56)
    rows.append([name,int(root),bool(hit)])
if key=="chip":
    subprocess.run(["node","tools/chips.cjs"],check=True)
    for i,(name,n,drum) in enumerate(json.loads((work/"chips.json").read_text(encoding="utf8"))):
        add(name,np.fromfile(work/f"{i}.raw",dtype=np.float32),44100,n,drum)
if key=="pan":
    from handpan import patch
    from metal import strike, SR, PATCHES
    for family, tones in PATCHES.items():
        for tone in tones:
            p=patch(dict(instrument=family,tone=tone),440)
            i=np.argmin(abs(np.array(p["fields"])-60))
            add(f"{family} · {tone}",strike(p["hz"][i],p["hz"][0],.77,"open",i,p,np.random.default_rng(11)),SR,p["fields"][i])
if key=="omni":
    import omni
    for name in dict.fromkeys(["pulse","trem","steady","fm",*omni.BANK]):
        add(name,omni.tone(name,60,1.9,1,440,0),omni.SR)
if key=="sea":
    from seaboard import PATCHES,compile_score,render
    for name in PATCHES:
        s=dict(model="rise-2",tone=name,bpm=60,room=0,tail=.45,notes=[[0,"C4",1.8,.74]])
        add(name,render(compile_score(s),s,base,44100)[0])
if key=="sty":
    from make_bank import generate,LOW,PATCHES,SR,recipe
    for name in [*LOW,*PATCHES]:
        n=LOW.get(name,53)+7
        args=next(recipe({"voices":{name:{"low":n,"high":n}}}))
        add(name,generate(*args),SR,n)
if key=="ota":
    from engine import render
    from score import validate, TONES
    labels=["Clássico Deluxe","Clássico v1","Veludo","Nasal","Bala","Basso",
            "Junco","Rádio","Sopro","Pato","Lata","Coral","Pulso"]
    patches=[(tone,label,60,"mid",.48) for tone,label in zip(TONES,labels,strict=True)]
    patches.extend([("classic","Deluxe grave",40,"low",.48),
                    ("classic","Deluxe agudo",84,"high",.48),
                    ("classic","Deluxe · uá",60,"mid",[[0,.1],[.085,.95],[.31,.48]])])
    for tone,label,root,register,mouth in patches:
        pitch=root-{"low":-12,"mid":0,"high":12}[register]
        s=dict(tone=tone,register=register,room=0,tail=0,bpm=60,mouth=mouth,
               phrases=[[0,pitch,1.8,.8]])
        add(label,render(validate(s)[1],s,44100)[0],44100,root)
    import shutil
    shutil.copyfile(src/"assets/samples/CREDIT.txt",base/"docs/otamatone-CREDIT.txt")
if key=="air":
    from engine import render
    from score import validate, TONES
    for name in TONES:
        s=dict(tone=name,room=0,tail=0,bpm=60,phrases=[dict(at=0,dur=2,hz=261.625565,volume=.8)])
        add(name,render(validate(s)[1],s,44100)[0])
if key=="live":
    from benchmark import WAVES,probe
    for wave in WAVES:
        for mode in ["pad1","drone1","pad2","drone2"]:
            add(f"{wave} · {mode}",probe(mode,wave,"C4","measured",41),32000)
if key=="body":
    import body, voices
    for name in body.TAKES:
        add(name[1:],body.sample(name,44100),hit=True)
    for name in sorted(voices.VOICES):
        add("synth · "+name,voices.synth(name),hit=True)
if key=="xy":
    from panel import PANEL, register_shift
    from voices import render
    for i,p in enumerate(PANEL["programs"]):
        t=np.arange(88200)/44100
        v=np.full_like(t,.5)
        a=render(i,t,v,v,np.full_like(t,60-register_shift(i)),44100,120,1.9,np.random.default_rng(i))
        add(p["id"]+" · "+p["name"],a,hit=not p["scale"] or i>=90)
print(key,len(rows),rows[:2])
(work/(key+".json")).write_text(json.dumps(rows),encoding="utf8")
