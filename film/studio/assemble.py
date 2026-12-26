"""Puts the film together in Bloodshot's editor: python3 studio/assemble.py <out.mp4> [--draft]
   Every take becomes a clip that starts on its beat; big beats get a small push of the picture, the two passages through white are clips of their own."""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from cut import *
OUT, DRAFT = sys.argv[1], '--draft' in sys.argv
CLIPS, P = Path('out/clips'), 60; CLIPS.mkdir(parents=True, exist_ok=True)
frame = lambda beat: round((GAME + beat * 0.4) * P)
END, STOP = frame(119.5), round(68.7 * P)
run = lambda *a: subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *a], check=True)
CODE = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '6', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-r', '60', '-an']

def take(c):
    s, a, b = c; src, out, n = Path(f'takes/{s}.mp4'), CLIPS / f'{s}.mp4', int((b - a) * BEAT)
    if not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
        run('-i', str(src), '-vf', f'trim=start_frame={LEAD}:end_frame={LEAD + n},setpts=PTS-STARTPTS,scale=out_color_matrix=bt709:out_range=tv', *CODE, str(out))
with ThreadPoolExecutor(4) as e: list(e.map(take, CUT))

def pictures(name, frames, spare):
    """A path-traced film as a clip; for a draft its small preview will do."""
    src, out = Path(f'out/{name}.rgb.mov'), CLIPS / f'{name}.mp4'
    if not src.exists(): assert DRAFT, f'{name} is not finished'; src = Path(spare)
    if not out.exists() or out.stat().st_mtime < src.stat().st_mtime or DRAFT:
        run('-i', str(src), '-vf', 'fps=60,scale=2560:1440:out_color_matrix=bt709:out_range=tv', '-frames:v', str(frames), *CODE, str(out))
pictures('opening', 840, 'out/intro/motion.mp4')
pictures('ending', 414, 'out/ending/motion.mp4')

# beats that push the picture, and by how much; then shots that need a little more light, colour
PUSH = {8: .05, 14: .05, 16: .03, 20: .04, 24: .05, 28: .04, 38: .04, 42: .05, 44: .06, 45.5: .06, 47: .06, 48: .04, 52: .05, 58: .04, 61: .04, 63: .05, 65: .04, 67: .05, 69: .05,
        73: .04, 76: .05, 80: .04, 86: .04, 92: .08, 97: .05, 103: .04, 104: .05, 107: .05, 112: .04, 113: .05, 114: .05, 117: .06, 118: .06, 119: .07}
GRADE = dict(ender=dict(stops=.45), horde=dict(stops=.25), faces=dict(stops=.10), slash=dict(stops=.20), melee=dict(stops=.20), warden=dict(stops=.35), nether=dict(stops=.30, saturation=1.10), clash=dict(stops=.45, saturation=1.10), end=dict(stops=.30, saturation=1.08), wake=dict(saturation=1.05), cart=dict(stops=.10))
media, clips = {}, []
def clip(name, src, track, at, frames, start=0, **more): clips.append(dict(id=name, src=src, track=track, at=at, **{'in': start}, duration=frames, **more))
media['opening'] = 'clips/opening.mp4'; clip('opening', 'opening', 0, 0, 840, audio=False)
for s, a, b in CUT:
    media[s] = f'clips/{s}.mp4'; at, n, keys = frame(a), int((b - a) * BEAT), []
    for beat, k in sorted(PUSH.items()):
        if a <= beat < b:
            f = round((beat - a) * BEAT)
            if f and not keys: keys.append(dict(at=0, value=1.0, ease='hold'))
            while keys and keys[-1]['at'] >= f: keys.pop()
            if keys: keys[-1]['ease'] = 'hold' if keys[-1]['value'] == 1.0 else keys[-1]['ease']
            keys += [dict(at=f, value=1 + k, ease='bezier', bezier=[.12, .8, .25, 1]), dict(at=f + 16, value=1.0, ease='hold')]
    more = dict(transform=dict(scale_x=keys, scale_y=keys)) if keys else {}
    if s in GRADE: more['effects'] = [dict(type='grade', **GRADE[s])]
    clip(s, s, 0, at, n, audio=False, **more)
media['ending'] = 'clips/ending.mp4'; clip('ending', 'ending', 0, END, STOP - END, audio=False)
# through white into the game and out of it again
media['white'] = dict(type='solid', color='#FFF6E6')
white = lambda name, at, *keys: clip(name, 'white', 2, at, keys[-1][0] + 1, transform=dict(opacity=[dict(at=f, value=v, ease=e) for f, v, e in keys]))
white('into', 840 - 30, (0, 0, 'smooth'), (27, 1, 'linear'), (31, 1, 'bezier'), (62, 0, 'linear'))
white('outof', END - 12, (0, 0, 'smooth'), (11, 1, 'linear'), (15, 1, 'smooth'), (44, 0, 'linear'))
for c in clips:
    for k in c.get('transform', {}).get('opacity', []):
        if k['ease'] == 'bezier': k['bezier'] = [.05, .75, .35, 1]
# the store comes last
media['store'] = 'store.png'; w, h = 1051, 140
clip('store', 'store', 3, END + 144, STOP - END - 144, rect=[(2560 - w) // 4 * 2, 1130, w // 2 * 2, h], transform=dict(opacity=[dict(at=0, value=0, ease='smooth'), dict(at=26, value=.94), dict(at=STOP - END - 144 - 48, value=.94, ease='smooth'), dict(at=STOP - END - 144 - 8, value=0)], ty=[dict(at=0, value=14, ease='bezier', bezier=[.1, .8, .3, 1]), dict(at=34, value=0)]))
Path('out/edit.json').write_text(json.dumps(dict(version=1, rate='60', size=[2560, 1440], media=media, markers=dict(drums=round(7.6 * P), game=840, quarry=frame(92), logo=END), clips=clips), indent=1))
tool = lambda *a: subprocess.run(['bash', '-c', 'source ./env.sh && cd out && ../bloodshot/target/project "$@"', 'x', *a], capture_output=True, text=True)
r = tool('validate', 'edit.json'); print(r.stdout[:600], r.stderr[-1500:])
if r.returncode: sys.exit(1)
r = tool('render', 'edit.json', '-o', 'picture.mp4', '--replace', *(['--crf', '12'] if '--crf' in tool('render', '--help').stdout else [])); print(r.stdout[-500:], r.stderr[-1500:])
if r.returncode: sys.exit(1)
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', 'out/picture.mp4', '-i', 'out/film.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', '-shortest', OUT], check=True)
