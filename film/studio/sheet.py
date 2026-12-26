"""Four pictures of every finished take on two sheets: python3 studio/sheet.py"""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from cut import *
jobs = [(k, s, LEAD + f) for k, (s, f) in enumerate((s, f) for s, a, b in CUT for n in [int((b - a) * BEAT)] for f in (0, int(n * .36), int(n * .7), n - 1))]
def go(j):
    i, s, f = j
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', f'{f / 60:.5f}', '-i', f'takes/{s}.mp4', '-frames:v', '1', '-vf', f"scale=480:-2,drawtext=text='{s} {f - LEAD}':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.5", f'tmp/sheet/{i:03d}.png'], check=True)
with ThreadPoolExecutor(4) as e: list(e.map(go, jobs))
for name, first, count in (('a', 0, 52), ('b', 52, 48)):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '1', '-start_number', str(first), '-i', 'tmp/sheet/%03d.png', '-vf', f'tile=4x{count // 4}:padding=3', '-frames:v', '1', '-q:v', '2', f'tmp/sheet/{name}.jpg'], check=True)
print(len(jobs))
