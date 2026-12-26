#!/usr/bin/env bash
# The music model, on the processor only. No account token leaves this machine.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p ../tmp
export HF_HUB_DISABLE_IMPLICIT_TOKEN=1 HF_HUB_DISABLE_TELEMETRY=1 TMPDIR="$PWD/../tmp"
export UV_LINK_MODE=copy
uv venv -q --python 3.12 venv
uv pip install -q --python venv/bin/python --index-url https://download.pytorch.org/whl/cpu "torch==2.10.0" "torchaudio==2.10.0" "torchvision==0.25.0"
uv pip install -q --python venv/bin/python "transformers>=4.51.0,<4.58.0" "diffusers>=0.37.0" "scipy>=1.10.1" "soundfile>=0.13.1" loguru einops "accelerate>=1.12.0" diskcache "numba>=0.63.1" "vector-quantize-pytorch>=1.27.15" toml "pytorch-wavelets>=1.3.0" "pywavelets>=1.9.0" "setuptools<72" "peft>=0.18.0" "librosa>=0.11" pyloudnorm matplotlib huggingface_hub
echo ENV READY
venv/bin/hf download ACE-Music/Ace-Step1.5 --revision 19671f406d603126926c1b7e2adc169acbcade22 --local-dir ace/checkpoints --quiet
echo BASE READY
venv/bin/hf download ACE-Music/acestep-v15-xl-turbo --revision d4a0b288b83ebb7e25a8c0b32c573c22e134e8ee --local-dir ace/checkpoints/acestep-v15-xl-turbo --quiet
echo XL READY
