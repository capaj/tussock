"""Do the cuts sit on the blows of the song? Compares both, in milliseconds.  music/venv/bin/python studio/onbeat.py out/film.mp4 out/sound/bus/song.wav"""
import subprocess, sys
import numpy as np, soundfile as sf, librosa
from cut import *
r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', sys.argv[1], '-vf', 'scale=96:54:flags=area,format=gray', '-f', 'rawvideo', '-'], capture_output=True).stdout
x = np.frombuffer(r, np.uint8).reshape(-1, 54, 96).astype(float); d = np.r_[0, np.abs(np.diff(x, axis=0)).mean((1, 2))]
y, sr = sf.read(sys.argv[2]); m = y.mean(1).astype(np.float32); hop = sr // 1000
S = np.abs(librosa.stft(m, n_fft=512, hop_length=hop)) ** .5; on = np.maximum(0, np.diff(S, axis=1, prepend=S[:, :1])).sum(0); on = np.convolve(on, np.hanning(7) / np.hanning(7).sum(), 'same')
off = []
for s, a, b in CUT[1:]:
    t = SECONDS(a); f = int(round(t * 60)); cut = f - 3 + int(np.argmax(d[f - 3:f + 4])); i = int(t * 1000); near = on[i - 60:i + 61]; k = int(np.argmax(near)) - 60
    off.append(cut / 60 * 1000 - (t * 1000 + k)); print(f'{s:8s} beat {a:<6} picture changes at {cut / 60:7.3f} s, nearest blow of the song {k:+4d} ms, picture minus sound {off[-1]:+5.0f} ms')
print('middle', np.median(off), 'ms, widest', max(off, key=abs), 'ms')
