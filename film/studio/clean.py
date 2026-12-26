"""Takes the grain out of path-traced pictures, on the processor: model/venv/bin/python studio/clean.py in.rgb.mov out.rgb.mov [--along N] [--only first last]
   Grain is another one in every picture. With --along, N pictures before and after are laid over each picture along the motion between them and averaged, wherever they show the same thing.
   Then Intel's Open Image Denoise takes out what is left."""
import argparse, ctypes as C, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np
A = argparse.ArgumentParser(); A.add_argument('src'); A.add_argument('out'); A.add_argument('--along', type=int, default=0); A.add_argument('--only', type=int, nargs=2, default=(0, 10 ** 9)); A = A.parse_args()
W, H, N = 2560, 1440, A.along; cv2.setNumThreads(2)
o = C.CDLL('deps/oidn/lib/libOpenImageDenoise.so'); P, Z = C.c_void_p, C.c_size_t
for f, back, *a in (('NewDevice', P, C.c_int), ('CommitDevice', None, P), ('NewFilter', P, P, C.c_char_p), ('SetSharedFilterImage', None, P, C.c_char_p, P, C.c_int, Z, Z, Z, Z, Z), ('SetFilterBool', None, P, C.c_char_p, C.c_bool), ('CommitFilter', None, P), ('ExecuteFilter', None, P), ('GetDeviceError', C.c_int, P, C.POINTER(C.c_char_p))):
    g = getattr(o, 'oidn' + f); g.restype, g.argtypes = back, a
def well():
    m = C.c_char_p()
    if o.oidnGetDeviceError(d, C.byref(m)): sys.exit(m.value.decode())
d = o.oidnNewDevice(1); o.oidnCommitDevice(d); well()                          # 1: the processor
a, b = np.zeros((H, W, 3), np.float32), np.zeros((H, W, 3), np.float32); f = o.oidnNewFilter(d, b'RT')
for n, x in ((b'color', a), (b'output', b)): o.oidnSetSharedFilterImage(f, n, x.ctypes.data, 3, W, H, 0, 0, 0)   # 3: three floats
o.oidnSetFilterBool(f, b'srgb', True); o.oidnCommitFilter(f); well()
grid = np.stack(np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)), -1)

def small(p):
    """What flow is measured on: a quarter of the size, without grain."""
    q = cv2.GaussianBlur(cv2.resize(p, (W // 4, H // 4), interpolation=cv2.INTER_AREA), (0, 0), 1.6); return q, cv2.cvtColor(q, cv2.COLOR_RGB2GRAY)
def laid(here, there):
    """Another picture in the place of this one, and how far it can be trusted."""
    (_, (q0, g0)), (p1, (q1, g1)) = here, there
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); flow = cv2.GaussianBlur(dis.calc(g0, g1, None), (0, 0), 1.5)
    s = np.stack(np.meshgrid(np.arange(W // 4, dtype=np.float32), np.arange(H // 4, dtype=np.float32)), -1) + flow
    off = np.abs(cv2.remap(q1, s, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(999, 999, 999)).astype(np.float32) - q0).max(2)
    trust = cv2.resize(cv2.GaussianBlur(np.exp(-(off / 5) ** 2), (0, 0), 1), (W, H)); m = grid + cv2.resize(flow, (W, H)) * 4
    return cv2.remap(p1, m, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32) * trust[..., None], trust

def pictures():
    q = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', A.src, '-vf', f'trim=start_frame={max(0, A.only[0] - N)}:end_frame={A.only[1] + N},setpts=PTS-STARTPTS', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    while len(p := q.stdout.read(W * H * 3)) == W * H * 3: p = np.frombuffer(p, np.uint8).reshape(H, W, 3); yield p, small(p) if N else None
w = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '60', '-i', '-', '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', A.out], stdin=subprocess.PIPE)
def one(i, near):
    here = near[i]; s, k = here[0].astype(np.float32), np.ones((H, W), np.float32)
    for x, t in pool.map(lambda j: laid(here, near[j]), [j for j in near if j != i]): s += x; k += t
    a[:] = s / k[..., None] / 255; o.oidnExecuteFilter(f); well()
    w.stdin.write((np.clip(b, 0, 1) * 255 + .5).astype(np.uint8).tobytes())
pool, near, done, first, t = ThreadPoolExecutor(8), {}, 0, max(0, A.only[0] - N), time.time()
want = A.only[0]
for i, p in enumerate(pictures(), first):
    near[i] = p
    while want + N <= i and want < A.only[1]: one(want, {j: near[j] for j in near if abs(j - want) <= N}); want += 1; done += 1; near.pop(want - N - 1, None)
while near and want <= max(near) and want < A.only[1]: one(want, {j: near[j] for j in near if abs(j - want) <= N}); want += 1; done += 1
w.stdin.close(); w.wait(); print(f'{A.out}: {done} pictures, {(time.time() - t) / max(done, 1):.2f} s each')
