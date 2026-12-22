"""Speaks a list of narration lines with Chatterbox (Resemble AI, MIT), loading the model once.
With a reference recording, it speaks in that voice (the voice-clone option).

Called by tools/lib/tts.ts with the Python of .local/venvs/chatterbox:

    python chatterbox_batch.py job.json

job.json: {"model": "standard" | "turbo", "reference": null | "path/to/voice.wav",
           "params": {"exaggeration": 0.5, "cfg_weight": 0.5, "temperature": 0.8},
           "items": [{"text": "...", "out": "path.wav", "seed": 123}]}
"""

import json
import sys
import time

import soundfile as sf
import torch


def main() -> None:
    job = json.loads(open(sys.argv[1], encoding="utf-8").read())
    if torch.cuda.is_available():
        device = "cuda"
    elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        device = "mps"
    else:
        device = "cpu"
    started = time.time()
    if job.get("model") == "turbo":
        from chatterbox.tts_turbo import ChatterboxTurboTTS as Model
    else:
        from chatterbox.tts import ChatterboxTTS as Model
    model = Model.from_pretrained(device=device)
    params = dict(job.get("params") or {})
    if job.get("reference"):
        model.prepare_conditionals(job["reference"], exaggeration=params.get("exaggeration", 0.5))
    print(f"chatterbox: {job.get('model', 'standard')} on {device}, loaded in {time.time() - started:.0f}s", flush=True)

    for n, item in enumerate(job["items"], 1):
        t0 = time.time()
        # A fixed seed per line: the same text gives the same take on every build.
        torch.manual_seed(item["seed"])
        if device == "cuda":
            torch.cuda.manual_seed_all(item["seed"])
        wav = model.generate(item["text"], **params)
        audio = wav.squeeze(0).detach().cpu().numpy()
        sf.write(item["out"], audio, model.sr, subtype="PCM_16")
        print(f"chatterbox: {n}/{len(job['items'])} {len(audio) / model.sr:.1f}s audio in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
