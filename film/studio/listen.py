"""A picture of the sound, since nobody here can hear it: python studio/listen.py out/film.wav out.png [from to]"""
import sys
import numpy as np, soundfile as sf, librosa, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt
sys.path.insert(0, 'studio'); from cut import *
x, sr = sf.read(sys.argv[1]); a, b = (float(v) for v in sys.argv[3:5]) if len(sys.argv) > 4 else (0, len(x) / sr)
x = x[int(a * sr):int(b * sr)]; m = x.mean(1).astype(np.float32); h = 480
S = librosa.power_to_db(librosa.feature.melspectrogram(y=m, sr=sr, n_fft=4096, hop_length=h, n_mels=160, fmin=25, fmax=16000), ref=np.max)
f, ax = plt.subplots(2, 1, figsize=(24, 9), sharex=True, gridspec_kw={'height_ratios': [2.5, 1]})
ax[0].imshow(S, origin='lower', aspect='auto', extent=(a, b, 0, 160), vmin=-70, vmax=0, cmap='magma')
k = int(.02 * sr); r = np.sqrt((x[:len(x) // k * k] ** 2).mean(1).reshape(-1, k).mean(1)); ax[1].plot(a + np.arange(len(r)) * .02, 20 * np.log10(r + 1e-5), lw=.8); ax[1].set_ylim(-60, 0); ax[1].grid(alpha=.3)
for s, p, q in CUT:
    if a <= SECONDS(p) <= b: [z.axvline(SECONDS(p), color='cyan', lw=.6) for z in ax]; ax[0].text(SECONDS(p) + .03, 150, s, color='white', fontsize=8)
plt.tight_layout(); plt.savefig(sys.argv[2], dpi=70)
