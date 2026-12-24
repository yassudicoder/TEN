# TEN v0.3.0 native GGUF adapter

## Existing macOS installation

Keep the two sibling folders intact:

```
~/TEN-Audio-Worker/                 # Python API, director, audio assembly, voice cache
~/llama.cpp-omni/                    # native engine and downloaded weights
  build/bin/voxcpm2-cli
  models/voxcpm2/VoxCPM2-BaseLM-Q8_0.gguf
  models/voxcpm2/VoxCPM2-Acoustic-F16.gguf
```

From the worker directory, **do not rerun setup** if your current environment works:

```bash
bash test.sh
.venv/bin/python -m scripts.doctor
bash smoke.sh --backend gguf --locale en-IN --dialogue
```

The smoke report must show `provider: voxcpm2_gguf`, `device: gpu`, two speakers, a completed audio file, and technical checks. Listen to the result. Health reports file/config readiness, not runtime verification. A failed job must not switch engines silently. For explicit original backend: `bash smoke.sh --backend pytorch --locale en-IN`.

## Configuration (environment variables)

- `TEN_BACKEND=auto|gguf|pytorch` (default auto, prefer native if all files are present; if explicitly configured GGUF files are missing, fail rather than silently fallback).
- `TEN_GGUF_ROOT`: default is sibling `llama.cpp-omni` beside worker source. Override if installed elsewhere.
- `TEN_GGUF_CLI`, `TEN_GGUF_BASE`, `TEN_GGUF_ACOUSTIC`: explicit file paths if needed.
- `TEN_GGUF_DEVICE=auto|cpu|gpu`: Apple Silicon defaults to GPU; Windows/Linux default CPU. Explicit GPU requires a suitable native engine build. `TEN_DEVICE=cpu` is respected when native device is auto.
- `TEN_GGUF_TIMEOUT`: maximum seconds per CLI invocation, default 900. `TEN_INFERENCE_STEPS`: CFM timesteps, default 10; `TEN_GGUF_SEED` default 42. 

## Windows deployment (not yet hardware validated)

Build the upstream `tc-mb/llama.cpp-omni` `voxcpm2-cli` target on Windows x64 using CMake and MSVC C++ Build Tools. Place the same two GGUF weights in `models/voxcpm2` and the binary plus its required build DLLs in the engine's `build/bin` or `build/bin/Release` directory. The adapter automatically looks for `voxcpm2-cli.exe` there. Full GPU setup is not required for CPU execution.

Install Python API dependencies only when using the native backend; in PowerShell from the worker folder:

```powershell
uv run --no-project --python 3.12 scripts/setup.py --api-only
$env:TEN_BACKEND="gguf"
$env:TEN_GGUF_DEVICE="cpu"
.\test.bat
.\smoke.bat --locale en-IN --dialogue
```

Both systems require FFmpeg in PATH for mastering. The executable is platform-specific; source and weights can be shared. Copy the same approved synthetic WAV references privately to `data/v2/voices` on each machine. Do not commit model weights, compiled binaries, voice WAVs, private data, `.venv` or tokens. Independent machines currently use separate SQLite queues; distributed dispatch is a separate task.

## Voice continuity and limits

The exact existing v0.2.0 reference filenames are reused first for matching profiles, original model ID, and 10 CFM steps. Missing references are voice-designed through GGUF and stored in a separately namespaced cache. They need quality review. Locale preference still determines candidate accent; the existing rule-based director assigns library/role and rotates profiles. v0.4.0 adds expressive prompt guidance for en-IN by default; other locales use the validated reference-only path unless explicitly opted in with TEN_GGUF_STYLE=on. Prompts are advisory, not exact acoustic controls, and numeric speed is not applied. See INTELLIGENT_DIRECTOR.md for tests and rollback. English-India was manually approved for short tests, not all scripts/locales. No automatic translation or speech-to-text transcript validation is included. A dialogue requires explicit labelled turns; max distinct speakers equals current candidate count per locale (six).

The native CLI currently launches once per audio segment, so each launch incurs model initialization overhead. A persistent native worker is a future optimization. PCM output is validated before publication to the job directory; the final mastered MP3 remains pending review.

## Licensing and reproducibility

External dependencies are not bundled in this update: https://github.com/tc-mb/llama.cpp-omni and https://huggingface.co/DennisHuang648/VoxCPM2-GGUF (third-party conversion of OpenBMB weights). Record exact engine commit and converted model revision/hash, and review upstream plus converted model licenses and redistribution terms before production. Existing user-installed original PyTorch packages are not changed by this patch. See THIRD_PARTY.md.
