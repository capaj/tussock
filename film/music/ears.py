"""Listens to music in place of somebody with ears: says how close it is to descriptions (CLAP) and which of the sounds of AudioSet it hears (AST).
   venv/bin/python -I ears.py ears-dir take.wav ..."""
import json
import sys
import numpy as np
import soundfile as sf
import librosa
import torch
from transformers import ASTFeatureExtractor, ASTForAudioClassification, ClapModel, ClapProcessor

torch.set_num_threads(6)
home, files = sys.argv[1], sys.argv[2:]
clap, proc = ClapModel.from_pretrained(f"{home}/clap2").eval(), ClapProcessor.from_pretrained(f"{home}/clap2")
ast, feat = ASTForAudioClassification.from_pretrained(f"{home}/ast").eval(), ASTFeatureExtractor.from_pretrained(f"{home}/ast")
WANT = ["This is an energetic hard rock song with crunchy electric guitar riffs", "This is an 80s arena rock anthem with big stadium drums", "This is epic, fun, triumphant movie trailer rock music", "This is a professionally recorded and mixed rock band", "This is heroic glam metal with a guitar solo"]
NOT = ["This is a cheap MIDI rock demo with fake instruments", "This is a noisy, distorted, low quality recording", "This is electronic dance music", "This is boring, repetitive background music", "This is dark, brutal death metal", "This is a chaotic mess of instruments out of time"]
with torch.no_grad():
    t = clap.get_text_features(**proc(text=WANT + NOT, return_tensors="pt", padding=True))
    t = t if torch.is_tensor(t) else t.pooler_output
    t = t / t.norm(dim=-1, keepdim=True)
    for f in files:
        x, sr = sf.read(f)
        y = librosa.resample(x.mean(1).astype(np.float32), orig_sr=sr, target_sr=48000) if sr != 48000 else x.mean(1).astype(np.float32)
        end = len(y) - int(np.argmax(np.abs(y[::-1]) > 0.02))
        y = y[:end]
        cut = [y[i:i + 480000] for i in range(0, max(1, len(y) - 240000), 240000)]
        a = clap.get_audio_features(**proc(audio=cut, sampling_rate=48000, return_tensors="pt"))
        a = a if torch.is_tensor(a) else a.pooler_output
        a = a / a.norm(dim=-1, keepdim=True)
        s = (a @ t.T).numpy()
        z = librosa.resample(y, orig_sr=48000, target_sr=16000)
        p = torch.sigmoid(ast(**feat([z[i:i + 163840] for i in range(0, max(1, len(z) - 80000), 80000)], sampling_rate=16000, return_tensors="pt")).logits)
        top = p.mean(0)
        names = [ast.config.id2label[int(i)] for i in top.argsort(descending=True)[:14]]
        voice = max(float(p[:, ast.config.label2id[n]].max()) for n in ("Singing", "Speech", "Shout", "Screaming", "Choir"))
        print(json.dumps({"file": f.split("/")[-1], "seconds": round(end / 48000, 1), "wanted": round(float(s[:, :len(WANT)].mean()), 3), "unwanted": round(float(s[:, len(WANT):].mean()), 3), "gap": round(float(s[:, :len(WANT)].mean() - s[:, len(WANT):].mean()), 3),
                          "each": [round(float(v), 2) for v in s.mean(0)], "voice": round(voice, 2), "heard": [f"{n} {float(top[ast.config.label2id[n]]):.2f}" for n in names]}), flush=True)
