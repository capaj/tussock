import sys
import numpy as np, soundfile as sf, librosa
f, a, b = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
x, sr = sf.read(f); m = x.mean(1).astype(np.float32)
hop = sr // 1000
S = np.abs(librosa.stft(m, n_fft=512, hop_length=hop)) ** 0.5
on = np.maximum(0, np.diff(S, axis=1, prepend=S[:, :1])).sum(0); on = np.convolve(on, np.hanning(7) / np.hanning(7).sum(), "same"); on /= on.max()
i = int(a * 1000)
while i < int(b * 1000):
    if on[i] > 0.28 and on[i] == on[max(0, i - 40):i + 41].max(): print("%.3f s  strength %.2f  grid %.2f beats  level %.1f dB" % (i / 1000, on[i], (i / 1000 - 0.04) / 0.4, 20 * np.log10(np.sqrt((m[int(i * hop):int((i + 60) * hop)] ** 2).mean()))))
    i += 1
