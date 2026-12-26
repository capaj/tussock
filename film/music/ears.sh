# The two listening models, at fixed revisions
cd "$(dirname "$0")" && mkdir -p ears/clap ears/ast && cd ears || exit 1
C=https://huggingface.co/laion/larger_clap_music/resolve/a0b4534a14f58e20944452dff00a22a06ce629d1
A=https://huggingface.co/MIT/ast-finetuned-audioset-10-10-0.4593/resolve/f826b80d28226b62986cc218e5cec390b1096902
for f in config.json merges.txt preprocessor_config.json special_tokens_map.json tokenizer.json tokenizer_config.json vocab.json pytorch_model.bin; do curl -sfL -o clap/$f $C/$f || echo "missing $f"; done
for f in config.json preprocessor_config.json model.safetensors; do curl -sfL -o ast/$f $A/$f || echo "missing $f"; done
echo EARS READY
