"""Looks at a piece of music, since nobody here can hear it: beats, loudness over time, bands, sections. Writes a picture and a line of facts."""
import json
import sys
import numpy as np
import librosa
import pyloudnorm
import soundfile as sf
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

out, files = sys.argv[1], sys.argv[2:]
fig, axes = plt.subplots(len(files) * 2, 1, figsize=(22, 4.6 * len(files)), gridspec_kw={"height_ratios": [2.4, 1] * len(files)})
for k, f in enumerate(files):
    x, sr = sf.read(f)
    mono = x.mean(1).astype(np.float32)
    y = librosa.resample(mono, orig_sr=sr, target_sr=22050, res_type="polyphase")
    hop = 256
    S = librosa.feature.melspectrogram(y=y, sr=22050, n_fft=2048, hop_length=hop, n_mels=128, fmax=11000)
    on = librosa.onset.onset_strength(S=librosa.power_to_db(S), sr=22050, hop_length=hop)
    tempo, beats = librosa.beat.beat_track(onset_envelope=on, sr=22050, hop_length=hop, start_bpm=148, tightness=400)
    t = librosa.frames_to_time(beats, sr=22050, hop_length=hop)
    gaps = np.diff(t)
    # how well one steady pulse explains the beats
    n = np.arange(len(t))
    fit = np.polyfit(n, t, 1) if len(t) > 4 else (np.nan, np.nan)
    err = np.abs(np.polyval(fit, n) - t)
    meter = pyloudnorm.Meter(sr)
    lufs = meter.integrated_loudness(x)
    # short loudness
    win = int(0.4 * sr)
    r = np.array([np.sqrt(np.mean(mono[i:i + win] ** 2) + 1e-12) for i in range(0, len(mono) - win, win // 4)])
    db = 20 * np.log10(r)
    F = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop)) ** 2
    fr = librosa.fft_frequencies(sr=22050, n_fft=2048)
    band = lambda a, b: float(10 * np.log10(F[(fr >= a) & (fr < b)].sum() / F.sum()))
    # is there a voice? harmonic energy between 300 and 3400 Hz whose pitch glides
    flat = librosa.feature.spectral_flatness(y=y)[0]
    chroma = librosa.feature.chroma_cqt(y=y, sr=22050)
    keys = "C C# D D# E F F# G G# A A# B".split()
    facts = {
        "file": f.split("/")[-1], "bpm": round(float(60 / fit[0]), 2), "beats": len(t), "beat error ms": [round(float(err.mean() * 1000), 1), round(float(err.max() * 1000), 1)], "first beat": round(float(t[0]), 3),
        "lufs": round(lufs, 1), "crest db": round(float(20 * np.log10(np.abs(x).max()) - 20 * np.log10(np.sqrt((x ** 2).mean()))), 1), "width": round(float(np.sqrt(((x[:, 0] - x[:, 1]) ** 2).mean() / ((x[:, 0] + x[:, 1]) ** 2).mean())), 2),
        "bands db (<120, -500, -2k, -6k, >6k)": [round(band(a, b), 1) for a, b in ((0, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 11025))], "strongest notes": [keys[i] for i in np.argsort(-chroma.mean(1))[:4]], "flatness": round(float(flat.mean()), 4),
        "quiet": [round(float(i * 0.1), 1) for i in np.where(db < db.max() - 14)[0]][:12],
    }
    print(json.dumps(facts))
    a = axes[2 * k]
    librosa.display.specshow(librosa.power_to_db(S, ref=np.max, top_db=70), sr=22050, hop_length=hop, x_axis="time", y_axis="mel", fmax=11000, ax=a, cmap="magma")
    for i, b in enumerate(t):
        a.axvline(b, color="w", lw=0.8 if i % 4 == 0 else 0.25, alpha=0.6)
    a.set_title(f"{facts['file']}  {facts['bpm']} bpm  {facts['lufs']} LUFS  {facts['strongest notes']}")
    a.set_xlabel("")
    b = axes[2 * k + 1]
    b.plot(np.arange(len(db)) * 0.1 + 0.2, db, "k", lw=1)
    b.plot(np.arange(len(on)) * hop / 22050, on / on.max() * 20 + db.min(), "r", lw=0.4)
    b.set_xlim(0, len(mono) / sr)
    b.set_xticks(range(0, int(len(mono) / sr) + 1, 2))
    b.grid(alpha=0.4)
plt.tight_layout()
plt.savefig(out, dpi=62)
