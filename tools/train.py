"""Train the local arranger from generated exercises. Python 3.12, numpy 2.x."""
import os
os.environ["OPENBLAS_NUM_THREADS"] = "1"
import json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
rng = np.random.default_rng(271828)
scales = np.array([[0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10]])


def phrases(n, length=8, stress=False):
    """Generate entire independent phrases before splitting into context windows."""
    mode = rng.integers(2, size=(n, 1))
    # Relative degrees. Include repetitions, plagal and dominant motion,
    # deceptive resolutions and changes to the relative major/minor.
    movement = np.array([
        [4, 2, 1, 6, 6, 6, 2], [2, 3, 2, 2, 9, 2, 2],
        [3, 2, 3, 6, 3, 7, 3], [6, 3, 2, 4, 8, 3, 4],
        [10, 2, 1, 3, 3, 5, 3], [3, 5, 3, 8, 5, 4, 4],
        [8, 1, 6, 4, 4, 5, 3]], dtype=float)
    y = np.empty((n, length), dtype=int)
    for i in range(length):
        prob = movement[y[:, i-1]] if i else np.tile([14.,1,3,4,3,5,3], (n,1))
        if i % 2: prob[np.arange(n), y[:,i-1]] *= 2.1
        if i == length-2: prob[:,[3,4]] *= 1.6
        if i == length-1: prob[:,[0,4]] *= [3.2,2.4]
        prob[np.arange(n), np.where(mode[:,0],1,6)] = 0
        y[:,i] = (np.cumsum(prob,1)<rng.random((n,1))*prob.sum(1,keepdims=True)).sum(1)
    count = rng.choice([1,2,3,4], size=y.shape,p=[.26,.41,.21,.12])
    hist = np.zeros((n,length,12))
    attack = np.zeros_like(hist)
    row, col = np.indices(y.shape)
    for k in range(4):
        degree = (y + rng.choice([0,2,4], size=y.shape, p=[.37,.36,.27]))%7
        passing = rng.random(y.shape) < ((.09 if k==0 else .24) + (.08 if stress else 0))
        pitch = scales[mode, (degree + passing*rng.choice([1,-1],y.shape))%7]
        jitter = rng.random(y.shape)<(.085 if stress else .035)
        pitch = (pitch + jitter*rng.choice([1,-1],y.shape))%12
        length_weight = rng.uniform(.4,1.4,y.shape) * np.where(passing,.64,1)
        hist[row,col,pitch] += (k<count)*length_weight
        if not k: attack[row,col,pitch] = 1
    hist /= hist.sum(2,keepdims=True)
    silence = rng.random(y.shape) < .045
    hist[silence] = attack[silence] = 0
    blank = np.zeros_like(hist[:,:1])
    inputs = [np.concatenate((blank,hist[:,:-1]),1),hist,
              np.concatenate((hist[:,1:],blank),1),attack,
              np.stack([mode+col*0,col==0,col==length-1,col%2],2)]
    x = np.concatenate(inputs,2)
    return x.reshape(-1,52), y.flatten()


def polyphony(n,stress=False):
    """Triad evidence with inversions, melody, noise, partials and bass errors."""
    y = rng.integers(24,size=n)
    root, third = y//2, 4-y%2
    row = np.arange(n)
    x = rng.exponential(.028 if not stress else .045,(n,12))
    bass = np.zeros_like(x)
    for k,offset in enumerate([0,third,7]):
        tone = (root+offset)%12
        x[row,tone] += rng.uniform(.18,1,n)
        x[row,(tone+7)%12] += rng.uniform(0,.13,n)
    for i in range(3):
        x[row,rng.integers(12,size=n)] += rng.random(n)**2 * [.95,.46,.26][i]
    low = np.where(rng.random(n)<.76,root,
          np.where(rng.random(n)<.5, (root+7)%12, rng.integers(12,size=n)))
    bass[row,low] = rng.uniform(.18,1,n)*(rng.random(n)>.22)
    bass[row,rng.integers(12,size=n)] += rng.uniform(0,.2,n)
    return np.concatenate([np.sqrt(x/x.max(1,keepdims=True)),bass],1),y


def texture(n,stress=False):
    """Conditional training examples for six types of accompaniment."""
    # level, density, syncopation, sustain, tempo, position in phrase,
    # last, before gap, space, chip, electronic. Values are distribution means.
    centers = np.array([
        [.63,.25,.17,.75,.32,.32,.01,.18,.63,.07,.05], # spacious
        [.80,.51,.18,.51,.54,.42,.01,.04,.09,.29,.18], # pulse
        [.85,.65,.59,.32,.66,.54,.01,.04,.03,.32,.43], # syncopated
        [.72,.37,.43,.62,.40,.44,.01,.12,.16,.14,.14], # lilting
        [.87,.59,.32,.42,.60,.88,.01,.69,.05,.31,.28], # fill
        [.76,.34,.24,.68,.47,.92,.96,.87,.14,.22,.19], # release
    ])
    labels = rng.choice(len(centers),n,p=[.21,.28,.17,.15,.09,.10])
    mu = centers[labels]
    sigma = np.array([.095,.19,.21,.19,.23,.26])*(1.15 if stress else 1)
    x = np.clip(rng.normal(mu[:,:6],sigma),0,1)
    flags = rng.random((n,2)) < mu[:,6:8]
    style = np.sum(rng.random((n,1)) > np.cumsum(mu[:,8:],1),1)
    return np.concatenate([x,flags,np.eye(4)[style,:3]],1),labels


def synchrony(n, stress=False):
    """Was a detected attack intended to coincide with a nearby beat marker?"""
    # The spectral windows have different time resolutions. Chords are
    # measured every 200ms, unlike drum hits (10ms) and pitch frames (20ms).
    role = rng.integers(5,size=n)  # drums, bass, chords, lead, voice
    unit = 15/rng.uniform(68,184,n)
    together = rng.random(n) < .56
    offset = rng.choice([.333,.5,.667,1,1.5,2],size=n,p=[.07,.22,.12,.43,.09,.07])
    target = np.where(together,0,unit*offset*rng.choice([-1,1],n))
    quality=rng.uniform(.28,1,n)
    spread = np.array([.006,.017,.018,.019,.026])[role] * (1.22 if stress else 1)
    timing = rng.normal(0,spread,n) + np.where(role==2,rng.uniform(-.10,.10,n),0)
    anchor = rng.normal(0,.004+.020*(1-quality),n)
    delta = np.abs(target+timing-anchor)
    return np.column_stack([delta*10,delta/unit,unit*6,quality,np.eye(5)[role]]),together.astype(int)


def review(n, stress=False):
    """Good events mixed with errors, sampled independently of user recordings.
    Class 0 = crosstalk, tracker dropouts, octave flips or duplicate attacks.
    Class 1 = a musically independent event. Include tricky real gestures.
    """
    # length relative to pulse, level, density, leap and return, voice overlap,
    # proximity to beat, repeated pitch class, overlap with foreground pitch
    templates = np.array([
        [.62,.72,.38,.09,.27,.74,.23,.22], # phrase
        [.18,.68,.78,.21,.27,.53,.39,.25], # rapid ornament
        [.75,.39,.22,.13,.27,.62,.26,.27], # quiet passage
        [.23,.72,.62,.10,.61,.85,.81,.25], # rhythm ostinato
        [.85,.65,.47,.23,.88,.78,.25,.86], # deliberate doubling
        [.08,.32,.68,.76,.46,.33,.31,.42], # tracking glitch
        [.17,.39,.79,.21,.85,.51,.36,.91], # leakage
        [.09,.43,.94,.16,.36,.19,.86,.24], # double trigger
        [.19,.52,.69,.89,.42,.44,.35,.36], # octave jump
        [.25,.48,.94,.42,.93,.41,.24,.58], # competing layers
    ])
    classes=rng.integers(len(templates),size=n)
    deviation=np.array([.13,.15,.21,.19,.23,.24,.27,.19])*(1.2 if stress else 1)
    features=np.clip(rng.normal(templates[classes],deviation),0,1)
    return features,(classes<5).astype(int)


def otamatone(n, stress=False):
    """Phrase contacts: plain, mouth accent, delayed vibrato, connected slide.
    Train on performance intent, then perturb measured timing and velocity.
    Columns match docs/otamatone.js. Include quiet holds and fast repeated notes.
    """
    pulse = 60 / rng.uniform(65, 171, n)
    dur = pulse * rng.choice([.25,.5,.75,1,1.5,2,3],n,p=[.12,.2,.16,.2,.12,.13,.07])
    dur *= rng.uniform(.68,1.12,n)
    velocity = rng.uniform(.25, 1, n)
    step = rng.choice([0,1,2,3,4,5,7,9,12],n)
    gap = rng.exponential(.065,n)
    gap[rng.random(n)<.25] += .24
    dense = rng.random(n)<.38
    vocal = rng.random(n)<.48
    y = np.zeros(n, dtype=int)
    y[(velocity>.69+.12*dense) & (dur>.115)] = 1
    y[(dur>.53+.15*dense-.09*vocal) & (dur>.74*pulse)] = 2
    y[(gap<.064+.026*vocal) & (step>0) & (step<=5) &
      (dur>.21) & (~dense | vocal) & (dur<.84)] = 3
    x=np.column_stack([dur/1.2,dur/pulse/3,velocity,step/12,gap/.24,dense,vocal])
    noise = [.015,.02,.025,0,.035,0,0]
    return np.clip(x+rng.normal(size=x.shape)*noise*(1.9 if stress else 1),0,1), y


def fit(name,source,counts,widths,epochs,regression=False):
    x,y=source(counts[0])
    val,labels=source(counts[1])
    test,truth=source(counts[2],stress=True) if counts[2] else (val[:0], labels[:0])
    x,val,test=[np.asarray(t,dtype='f') for t in (x,val,test)]
    dims=[x.shape[1],*widths,y.shape[1] if regression else int(y.max()+1)]
    params=[]
    for a,b in zip(dims,dims[1:]):
        params.extend([(rng.normal(size=(a,b))*np.sqrt(2/a)).astype('f'), np.zeros(b,'f')])
    first=[np.zeros_like(w) for w in params]
    second=[np.zeros_like(w) for w in params]
    def run(inp):
        layers=[inp]
        for w,b in zip(params[::2],params[1::2]):
            z=layers[-1]@w+b
            layers.append(np.maximum(z,0))
        if regression:
            layers[-1]=z
            return layers
        out=np.exp(z-z.max(1,keepdims=True))
        layers[-1]=out/out.sum(1,keepdims=True)
        return layers
    best=np.inf
    step=0
    for epoch in range(epochs):
        order=rng.permutation(len(y))
        lr=.00015+.0023*.5*(1+np.cos(np.pi*epoch/epochs))
        for i in range(0,len(y),1024):
            idx=order[i:i+1024]
            layers=run(x[idx])
            grad=layers.pop()
            if regression: grad-=y[idx]
            else: grad[np.arange(len(idx)),y[idx]]-=1
            grad/=len(idx)
            step+=1
            for k in range(len(params)-2,-1,-2):
                prev=layers.pop()
                dw,db=prev.T@grad,grad.sum(0)
                if k: grad=(grad@params[k].T)*(prev>0)
                for j,g in [(k,dw),(k+1,db)]:
                    first[j]=.9*first[j]+.1*g
                    second[j]=.999*second[j]+.001*g*g
                    params[j]-=lr*((first[j]/(1-.9**step))/(np.sqrt(second[j]/(1-.999**step))+1e-8)+.0001*params[j])
        scores=run(val)[-1]
        loss=np.mean((scores-labels)**2) if regression else -np.log(scores[np.arange(len(labels)),labels]+1e-8).mean()
        if loss<best:
            best=loss
            weights=[v.copy() for v in params]
            chosen=epoch+1
        if epoch%5==0: print(name,epoch+1,round(float(loss),4),flush=True)
    params=weights
    packed=[np.round(w.astype(float),5).tolist() for w in params]
    params=[np.asarray(w,dtype='f') for w in packed]
    if regression:
        def mae(a,b):
            return np.round(np.abs(np.clip(run(a)[-1],0,1)-b).mean(0).astype(float),5).tolist()
        return packed,dict(train=len(x),validation=len(val),test=len(test),epoch=chosen,
                           validation_mae=mae(val,labels),test_mae=mae(test,truth))
    def measure(a,b):
        return round(float(np.mean(run(a)[-1].argmax(1)==b)),5)
    stats=dict(train=len(x),validation=len(val),test=len(test),epoch=chosen,
               validation_accuracy=measure(val,labels))
    if len(test): stats['stress_accuracy']=measure(test,truth)
    print(name,stats,flush=True)
    return packed,stats


if __name__=='__main__':
    models,report={},{}
    for name,fn,size,width,epochs in [('harmony',phrases,(40000,4000,4000),(80,48),24),
                                    ('chroma',polyphony,(240000,24000,24000),(72,48),22),
                                    ('groove',texture,(96000,9600,9600),(32,16),16),
                                    ('sync',synchrony,(192000,19200,19200),(32,16),20),
                                    ('review',review,(160000,16000,16000),(32,16),16),
                                    ('otamatone',otamatone,(80000,8000,8000),(32,16),36)]:
        models[name],report[name]=fit(name,fn,size,width,epochs)
    (ROOT/'docs/weights.js').write_text('// Generated by tools/train.py with synthetic exercises.\nexport default '+json.dumps(models,separators=(',',':'))+'\n')
    (ROOT/'tools/metrics.json').write_text(json.dumps(report,indent=2)+'\n')
