"""Original quiet SFX and portable synthesized backing music (no reference audio)."""
import math
import numpy as np
from .core import SR


def noise(n, low, high, seed):
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(n)
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) * np.exp(-(f/high)**4) * (1-np.exp(-(f/low)**4)), n)


def sound(kind):
    duration = {"tap":.13,"pop":.18,"swish":.25,"chime":.72,"page":.23}[kind]
    t = np.arange(round(duration*SR))/SR
    if kind == "tap":
        y = .64*np.sin(2*np.pi*820*t)*np.exp(-t*65)+.28*noise(len(t),1500,4500,14)*np.exp(-t*95)
    elif kind == "pop":
        y = np.sin(2*np.pi*(420*t-460*t*t))*np.exp(-t*38)+.12*noise(len(t),2200,5000,15)*np.exp(-t*90)
    elif kind == "swish":
        y = noise(len(t),650,5200,16)*np.sin(np.pi*t/duration)**2
    elif kind == "page":
        y = noise(len(t),500,4300,17)*np.sin(np.pi*t/duration)**1.8*(.8+.2*np.sin(2*np.pi*37*t))
    else:
        y = np.sin(2*np.pi*1318.5*t)*np.exp(-t*7.5)+.43*np.sin(2*np.pi*1977.75*t)*np.exp(-t*11)+.15*np.sin(2*np.pi*2637*t)*np.exp(-t*16)
    y *= np.minimum(t/.006,1)*np.minimum((duration-t)/.035,1)
    return y / max(float(np.abs(y).max()),1e-8)


def music(samples, bpm=92):
    """Same chord/melody pattern as the Mac composition, with a new portable synth."""
    duration = samples/SR
    y = np.zeros(samples, dtype=np.float64)
    beat = 60/bpm
    chords = [[60,64,67,71,74],[57,60,64,67,71],[53,57,60,64,67],[55,59,62,65,69]]
    roots = [36,33,29,31]
    melody = [0,2,1,3,2,4,3,1,2,0,3,2,4,1,2,0]
    def note(pitch, start, length, velocity, instrument):
        offset = round(start*SR)
        n = min(round(length*SR), samples-offset)
        if n <= 0:
            return
        t = np.arange(n)/SR
        f = 440*2**((pitch-69)/12)
        envelope = np.minimum(t/.012,1)*np.minimum((n/SR-t)/.08,1)
        if instrument == "mallet":
            a = (np.sin(2*np.pi*f*t)+.23*np.sin(2*np.pi*f*3*t)*np.exp(-t*9))*np.exp(-t*4)
        elif instrument == "bass":
            a = (np.sin(2*np.pi*f*t)+.12*np.sin(2*np.pi*f*2*t))*np.exp(-t*1.8)
        else:
            a = (np.sin(2*np.pi*f*t)+.20*np.sin(2*np.pi*f*2*t)+.06*np.sin(2*np.pi*f*4*t))*np.exp(-t*1.4)
        y[offset:offset+n] += a*envelope*(velocity/127)*(.45 if instrument=="bass" else .25)
    for bar in range(math.ceil(duration/(4*beat))):
        chord = chords[bar%4]
        st = bar*4*beat
        for i,p in enumerate(chord):
            note(p,st+i*.012,2.9*beat,44+(bar+i)%7,"piano")
            note(p,st+2.5*beat+i*.008,1.25*beat,34+i%3*3,"piano")
        note(roots[bar%4],st,1.7*beat,57,"bass")
        note(roots[bar%4]+7,st+2*beat,1.4*beat,45,"bass")
        for step in range(4):
            if (bar+step)%5 != 3:
                note(chord[melody[(bar*4+step)%16]%5]+12,st+(step+.5)*beat,.66*beat,44+(bar*7+step*3)%13,"mallet")
    t = np.arange(samples)/SR
    y *= np.minimum(t/.25,1)*np.minimum((duration-t)/.8,1)
    # Stable conservative level; unlike the Mac GM bank this is not the same timbre.
    y *= .20/max(np.sqrt(np.mean(y*y))*3, .20)
    return np.column_stack([y,y])


def mix(voice, profile):
    count = profile["frames"]*1600
    out = np.zeros((count,2), dtype=np.float64)
    mode = profile["audio"]
    if mode != "music":
        out[:min(count,len(voice))] = voice[:count]
    if mode in {"music","speech-music"}:
        m = music(count)
        if mode == "speech-music":
            m *= 10**(-13/20)
        out += m
    for e in profile.get("accents",[]):
        offset = round(e["audio_start"]*SR)
        s = sound(e["sound"])*10**(e["sfx_peak_dbfs"]/20)
        n = min(len(s), count-offset)
        if n <= 0:
            continue
        pan = np.clip((e["x"]-540)/540,-1,1)*.2
        out[offset:offset+n,0] += s[:n]*(1-pan)
        out[offset:offset+n,1] += s[:n]*(1+pan)
    peak = float(np.abs(out).max())
    if peak >= .999:
        raise ValueError(f"Audio would clip ({peak:.4f}); adjust recipe gains before rendering")
    return out
