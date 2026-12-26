"""Makes candidates for the music of the launch film with ACE-Step 1.5, on the processor.
   venv/bin/python gen.py jobs.json out-dir [model]"""
import json, os, sys, time, pathlib
import torch
torch.set_num_threads(int(os.environ.get('THREADS', '16')))
here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here / 'ace'))
os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1', TOKENIZERS_PARALLELISM='false')
from acestep.handler import AceStepHandler
from acestep.llm_inference import LLMHandler
from acestep.inference import GenerationParams, GenerationConfig, generate_music

jobs, out = json.load(open(sys.argv[1])), pathlib.Path(sys.argv[2])
model = sys.argv[3] if len(sys.argv) > 3 else 'acestep-v15-turbo'
out.mkdir(parents=True, exist_ok=True)
dit, lm = AceStepHandler(), LLMHandler()
t = time.time()
print(dit.initialize_service(project_root=str(here / 'ace'), config_path=model, device='cpu', use_mlx_dit=False)[1], 'dit', round(time.time() - t), 's', flush=True)
if any(j.get('thinking', True) for j in jobs):
    print(lm.initialize(checkpoint_dir=str(here / 'ace' / 'checkpoints'), lm_model_path='acestep-5Hz-lm-1.7B', backend='pt', device='cpu')[1], 'lm', round(time.time() - t), 's', flush=True)
for j in jobs:
    name, j = j['name'], {k: v for k, v in j.items() if k != 'name'}
    for seed in j.pop('seeds'):
        to = out / f'{name}-{seed}.wav'
        if to.exists(): continue
        t = time.time()
        p = GenerationParams(**{'task_type': 'text2music', 'instrumental': True, 'lyrics': '[Instrumental]', 'timesignature': '4', 'inference_steps': 8, 'shift': 3.0, 'seed': seed, **j})
        r = generate_music(dit, lm if lm.llm is not None else None, p, GenerationConfig(batch_size=1, use_random_seed=False, seeds=[seed], audio_format='wav32'), save_dir=str(out / 'raw'))
        if not r.success: print('FAILED', name, seed, r.error, flush=True); continue
        a = r.audios[0]
        os.replace(a['path'], to)
        meta = {k: v for k, v in (r.extra_outputs.get('lm_metadata') or {}).items()} if isinstance(r.extra_outputs, dict) else {}
        json.dump({'name': name, 'seed': seed, 'model': model, 'params': j, 'lm': meta}, open(to.with_suffix('.json'), 'w'), indent=1, default=str)
        print(to.name, round(time.time() - t), 's', {k: meta.get(k) for k in ('bpm', 'keyscale')}, flush=True)
