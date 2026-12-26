#!/usr/bin/env bash
# Fetches what the film is made with, beside this file. Meant for a copy of this folder, see README.md. Ubuntu, no root needed.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p tmp ref out/{opening,ending,intro,sound/bus,clips} takes/look tmp/sheet deps/{debs,root,wgpu-29,fonts} music/takes

# Bloodshot, and the headers and libraries it wants to be built with
[ -d bloodshot ] || git clone -q https://github.com/anomalyco/bloodshot.git
git -C bloodshot checkout -q d3585dc2473cb2bb86b89c405bec1aa82001fc01
(cd bloodshot && ./scripts/install-toolchain.sh)
mkdir -p bloodshot/src/examples/studies && cp blood/*.blood bloodshot/src/examples/studies/
(cd deps/debs && apt-get download -qq libavcodec-dev libavformat-dev libavfilter-dev libavutil-dev libswscale-dev libswresample-dev libavdevice-dev glslc libshaderc1 \
  libwayland-dev libwayland-bin wayland-protocols libxkbcommon-dev libxkbcommon-x11-dev libharfbuzz-dev libfribidi-dev libcairo2-dev libexif-dev libxcb-xkb-dev libxcb-cursor-dev libxcb-keysyms1-dev libxcb-image0-dev libxcb-util-dev)
for d in deps/debs/*.deb; do dpkg-deb -x "$d" deps/root; done
# the packages link to libraries that the system has in its own folder
for l in deps/root/usr/lib/x86_64-linux-gnu/*.so; do t=/usr/lib/x86_64-linux-gnu/$(readlink "$l" || true); [ -e "$l" ] || { [ -f "$t" ] && ln -sfn "$t" "$l"; } || echo "missing: $l"; done
curl -sSfL -o deps/wgpu.zip https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1/wgpu-linux-x86_64-release.zip && unzip -qo deps/wgpu.zip -d deps/wgpu-29

# takes the grain out of path-traced pictures
curl -sSfL -o deps/oidn.tar.gz https://github.com/RenderKit/oidn/releases/download/v2.5.1/oidn-2.5.1.x86_64.linux.tar.gz && mkdir -p deps/oidn && tar xzf deps/oidn.tar.gz -C deps/oidn --strip-components=1

for f in outfit/Outfit figtree/Figtree; do curl -sSfL -o "deps/fonts/${f#*/}.ttf" "https://raw.githubusercontent.com/google/fonts/main/ofl/$f%5Bwght%5D.ttf"; done
curl -sSfL -A Mozilla/5.0 -o ref/Meta_Horizon_logo.svg https://upload.wikimedia.org/wikipedia/commons/7/7f/Meta_Horizon_logo.svg

uv venv -q --python 3.12 model/venv
uv pip install -q --python model/venv/bin/python fast-simplification fonttools mapbox-earcut numpy pillow scikit-image scipy shapely trimesh uharfbuzz networkx opencv-python-headless

# the game that is filmed
[ -d game ] || git clone -q "$(git rev-parse --show-toplevel)" game
git -C game sparse-checkout set --no-cone '/*' '!/test/'          # or the project's own test run would find a second set of tests in here
(cd game && npm ci --silent)
echo "ready"
