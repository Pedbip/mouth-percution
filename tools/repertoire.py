"""Build private, reproducible calibration data from the curated OpenScore manifest."""
from pathlib import Path
import io
import json
from fractions import Fraction
from urllib.parse import quote
import xml.etree.ElementTree as ET

import numpy as np
import soundfile as sf
import requests

ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / '.tmp'
CACHE = TMP / 'scores'
DATA = TMP / 'calibration'
SOURCE = 'https://raw.githubusercontent.com/OpenScore/Lieder/38c5db510224d9facdc4b08d741fc788cfb58ea8/scores/'
DUR = {s: 4 / 2**i for i,s in enumerate(('whole','half','quarter','eighth','16th','32nd','64th','128th'))}
SR = 22050
bank = json.loads((ROOT/'docs/catalog.json').read_text(encoding='utf8'))
samples = {}


def parse(number, path, *, vocal=None, with_text=False):
    """Quarter-note clock, one vocal staff, two piano staves, independent voices.
    Grace notes and written repeats are not expanded. Ties do not add pitch classes.
    """
    file = CACHE / f'{number}.mscx'
    if not file.exists():
        r = requests.get(SOURCE + quote(path) + f'/lc{number}.mscx', timeout=40)
        r.raise_for_status()
        if b'<museScore' not in r.content:
            raise ValueError(path)
        file.write_bytes(r.content)
    root = ET.parse(file).getroot()
    staves = root.findall('Score/Staff')
    assert len(staves)==3 and root.get('version').startswith('3.')
    parts = [s.findall('Measure') for s in staves]
    assert len(set(map(len,parts))) == 1
    start, bar = 0, 4
    notes=[]
    for measures in zip(*parts):
        for m in measures:
            sig = m.find('voice/TimeSig')
            if sig is not None:
                bar = 4*int(sig.findtext('sigN'))/int(sig.findtext('sigD'))
                break
        length = float(Fraction(measures[0].get('len')))*4 if 'len' in measures[0].attrib else bar
        for staff, m in enumerate(measures):
            for lane in m.findall('voice'):
                t = start
                ratios=[1.]
                for el in lane:
                    if el.tag=='Tuplet':
                        ratios.append(ratios[-1]*int(el.findtext('normalNotes'))/int(el.findtext('actualNotes')))
                    elif el.tag=='endTuplet':
                        ratios.pop()
                    elif el.tag=='location':
                        t += 4*float(Fraction(el.findtext('fractions','0')))
                    elif el.tag in ('Chord','Rest'):
                        if any(n.tag.startswith('grace') or n.tag in ('acciaccatura','appoggiatura') for n in el):
                            continue
                        name=el.findtext('durationType')
                        d=length if name=='measure' else DUR[name]*(2-2**-int(el.findtext('dots','0')))*ratios[-1]
                        for n in el.findall('Note'):
                            notes.append([round(t,5),round(d,5),int(n.findtext('pitch')),staff])
                        if staff == 0 and vocal is not None and el.find('Note') is not None:
                            # The timing-only caller still receives no words.
                            lyric = el.find("Lyrics")
                            syllable = lyric.findtext("syllabic", "single") if lyric is not None else None
                            row = (round(t,5),round(d,5),int(el.findtext("Note/pitch")),syllable)
                            if with_text:
                                row += (lyric.findtext("text", "") if lyric is not None else "",)
                            vocal.append(row)
                        t+=d
        start += length
    return np.array(sorted(notes),dtype=float)


def labels(notes, times, width):
    # Ground truth comes only from the notation. Ambiguous extensions and
    # non-triad sonorities stay unlabelled rather than forcing a major/minor answer.
    w = np.zeros((len(times),12))
    for t,d,p,staff in notes:
        lo,hi = times.searchsorted([t-width/2, t+d+width/2], side='left')
        win = times[lo:hi]
        overlap = np.maximum(0,np.minimum(win+width/2,t+d)-np.maximum(win-width/2,t))
        w[lo:hi,int(p)%12]+=overlap*(1 if staff else .72)
    order=np.argsort(-w,axis=1)
    ranked=np.take_along_axis(w,order,axis=1)
    out=np.full(len(times),-1)
    out[ranked[:,1] < .04*width]=24
    clear=(ranked[:,2]>.135*width)&(ranked[:,3]<ranked[:,2]*.55)
    pcs=np.sort(order[:,:3],axis=1)
    for root in range(12):
        for i,third in enumerate([4,3]):
            tones=sorted([root,(root+third)%12,(root+7)%12])
            out[clear & (pcs==tones).all(1)]=root*2+i
    return out.tolist()


def sample(name, midi, length):
    if name not in samples:
        key=name.rstrip('0123456789')
        root=bank[key][int(name[len(key):])][1]
        x,s=sf.read(ROOT/'docs/bank'/(name+'.mp3'))
        samples[name]=(root,x,s)
    root,x,s=samples[name]
    pos=np.arange(length)*(s/SR)*2**((midi-root)/12)
    span=int(.38*len(x))
    pos=np.where(pos>=2*span,span+pos%span,pos)
    i=pos.astype(int)
    return x[i]+(x[i+1]-x[i])*(pos-i)


def performances(score,number):
    rng=np.random.default_rng(number)
    v=score[score[:,3]==0]
    assert len(v)>0
    # Different songs have distinct splits, including every transposition or sound.
    for take in range(4):
        beat=rng.uniform(.42,.69)
        offset=v[int(len(v)*[.0,.24,.49,.68][take]),0]-.18
        notes=score.copy()
        notes[:,0]=(notes[:,0]-offset)*beat
        notes[:,1]*=beat
        notes[:,2]+=rng.integers(-5,6)
        notes=notes[(notes[:,0]>=0)&(notes[:,0]<24)]
        if take==3:
            notes=notes[(notes[:,3]==0)|(notes[:,0]>=7)]
        sounds=[rng.choice(['sea2','ota1','air6','omni24','ota0','sty2','sea6']),
                rng.choice(['omni6','sea9','omni4','pan0','omni8','sea8','ota2']),
                rng.choice(['sea18','omni6','sea9','omni12','sty0','ota5'])]
        if take==1:
            notes=notes[notes[:,3]!=0]  # instrumental stem
        yield notes, sounds, rng.uniform(.7,1.,len(notes))


def clips(score,number):
    for take,(notes,sounds,levels) in enumerate(performances(score,number)):
        audio=np.zeros(SR*24)
        for (t,d,p,staff),level in zip(notes,levels,strict=True):
            j=int(t*SR)
            n=min(len(audio)-j,max(1,int(d*SR*.96)))
            x=sample(sounds[int(staff)],p,n)
            env=np.minimum(1,np.minimum(np.arange(n)/110,np.arange(n,0,-1)/320))
            audio[j:j+n]+=x*env*level*[1.04,.49,.66][int(staff)]
        audio*=.8/max(.01,abs(audio).max())
        buf=io.BytesIO()
        sf.write(buf,audio,SR,format='MP3',compression_level=.55)
        buf.seek(0)
        decoded,_=sf.read(buf,dtype='float32')
        decoded.astype('<f4').tofile(DATA/f'{number}-{take}.pcm')
        yield labels(notes,np.arange(120)*.2+.1,.36)


def prepare():
    CACHE.mkdir(parents=True,exist_ok=True)
    DATA.mkdir(exist_ok=True)
    meta=[]
    for split,number,edition,path in json.loads((ROOT/'tools/repertoire.json').read_text(encoding='utf8')):
        score=parse(number,path)
        vocal=score[score[:,3]==0]
        blocks=[]
        for span in (1,2,4):
            start=vocal[0,0]
            ends=np.arange(start,max(vocal[:,0]+vocal[:,1])-.01,span)
            truth=labels(score,ends+span/2,span)
            blocks.append([span,truth])
        meta.append(dict(split=split,id=number,voice=vocal[:,:3].tolist(),blocks=blocks,clips=list(clips(score,number))))
        if len(meta)%20==0: print(len(meta),flush=True)
    (DATA/'references.json').write_text(json.dumps(meta))


if __name__=='__main__':
    prepare()
