"""Lead annotations from the score. Controlled extras add solo voices in
different registers, soft attacks, vibrato, room return and independent drums.
Never uses private recordings or a generator's audio to train the model.
"""
import json
import numpy as np
from repertoire import ROOT, DATA, SR, parse, performances

def enrich(notes, number, band):
    rng=np.random.default_rng(number+int(band))
    signal=np.zeros(SR*24)
    extra=[]
    shift=rng.choice([-12,-7,0,5,12])
    for t,d,m,staff in notes:
        if staff and not band:
            continue
        pitch=m if staff else m+shift
        extra.append([float(t),float(d),float(pitch),float(staff)])
        i=int(t*SR)
        length=min(len(signal)-i,max(1,int(d*SR*.96)))
        a=np.arange(length)/SR
        f=440*2**((pitch-69)/12)
        phase=2*np.pi*f*a
        if not staff:
            phase+=rng.uniform(.1,.65)*np.sin(2*np.pi*rng.uniform(4.3,6.1)*a)
        env=np.minimum(1,np.minimum(a/.014,(length/SR-a)/.032))
        weights=rng.uniform(.1,1.,6)/(1+np.arange(6)*.36)
        if not staff: weights[0]+=.18
        tone=sum(w*np.sin((h+1)*phase) for h,w in enumerate(weights) if (h+1)*f<6000)
        signal[i:i+length]+=env*tone*(.55 if staff else .94)*np.exp(-a*(2.2 if staff else .18))
    if band:
        for j,i in enumerate(range(0,len(signal)-int(SR*.16),int(SR*rng.uniform(.18,.34)))):
            a=np.arange(int(SR*.16))/SR
            sound=rng.standard_normal(len(a))*np.exp(-a*(45 if j%4==2 else 110))*.17
            if not j%4:
                sound+=np.sin(2*np.pi*(54*a+1.8*(1-np.exp(-50*a))))*np.exp(-23*a)
            signal[i:i+len(a)]+=sound
    for lag,level in [(754,.16),(1492,.1),(1912,.067)]:
        signal[lag:]+=level*signal[:-lag]
    signal*=.75/max(.01,np.max(abs(signal)))
    return extra,signal

def prepare():
    items=[]
    manifest=json.loads((ROOT/'tools/repertoire.json').read_text(encoding='utf8'))
    for split,number,_,path in manifest:
        takes=list(performances(parse(number,path),number))
        for take in (0,2,3,4,5):
            if take<4:
                notes=takes[take][0].tolist()
            else:
                notes,x=enrich(takes[0][0],number,take==5)
                x.astype('<f4').tofile(DATA/f'{number}-{take}.pcm')
            items.append([split,number,take,notes])
    (DATA/'stems.json').write_text(json.dumps(items))

if __name__=='__main__':
    prepare()
