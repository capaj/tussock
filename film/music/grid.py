"""The grid of a song: how exactly its beats sit, and what happens in every bar (strength of every eighth, loudness, brightness)."""
import sys
import numpy as np
import soundfile as sf
import librosa
for f in sys.argv[1:]:
    x, sr = sf.read(f)
    m = x.mean(1).astype(np.float32)
    # onsets: energy that suddenly arrives, at 1 ms
    hop = sr // 1000
    S = np.abs(librosa.stft(m, n_fft=1024, hop_length=hop, center=True)) ** 0.5
    on = np.maximum(0, np.diff(S, axis=1, prepend=S[:, :1])).sum(0)
    on = np.convolve(on, np.hanning(9) / np.hanning(9).sum(), "same")
    best = None
    for bpm in np.arange(149.8, 150.21, 0.02):
        p = 60 / bpm
        for ph in np.arange(0, p, 0.004):
            t = np.arange(ph, len(m) / sr - 4, p)
            s = on[(t * 1000).astype(int)].mean()
            if best is None or s > best[0]: best = (s, bpm, ph)
    s, bpm, ph = best
    print(f.split("/")[-1], "bpm %.2f  first beat %.3f  strength on the beat %.2f of the mean" % (bpm, ph, s / on.mean()))
    p = 60 / bpm
    for b in range(int((len(m) / sr - ph) / (4 * p)) + 1):
        a = ph + b * 4 * p
        e = [on[int((a + k * p / 2) * 1000) - 25:int((a + k * p / 2) * 1000) + 45].max(initial=0) / on.max() for k in range(8)]
        seg = m[int(max(0, a) * sr):int((a + 4 * p) * sr)]
        if len(seg) < sr * 0.2: break
        F = np.abs(np.fft.rfft(seg)) ** 2
        fr = np.fft.rfftfreq(len(seg), 1 / sr)
        print("bar %2d %6.2f s " % (b + 1, a), " ".join("%3d" % (v * 100) for v in e), "  %6.1f dB  low %4.1f high %5.1f" % (20 * np.log10(np.sqrt((seg ** 2).mean()) + 1e-9), 10 * np.log10(F[fr < 120].sum() / F.sum()), 10 * np.log10(F[fr > 3000].sum() / F.sum())))
