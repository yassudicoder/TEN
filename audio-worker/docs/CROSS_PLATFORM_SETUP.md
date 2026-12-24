# Cross-platform setup and acceptance checklist

## Installation

- Python 3.12, uv and FFmpeg on PATH; git for project version control.
- macOS: use native Apple Silicon arm64 Python. Install uv and FFmpeg with Homebrew (or official installers).
- Windows: reopen PowerShell after installing uv/FFmpeg. Prefer CPU-only torch wheels. The setup script targets Windows x64 and macOS arm64; other platforms are not certified.
- Allow sufficient SSD space for Python dependencies, model weights and generated WAV/MP3 files. First run may be several GB; reserve at least 20 GB free as a planning buffer.
- Setup pins the VoxCPM package to 2.0.3. It installs matching torch/torchaudio in one transaction and resolves other dependencies. Dependency lockfiles for both platforms are not yet validated. TorchCodec may require compatible shared FFmpeg libraries, not just the executable; if import fails, capture the complete error and check upstream compatibility before changing versions.
- `TEN_MODEL_PATH` can point to a trusted locally downloaded VoxCPM2 checkpoint. The default Hugging Face identifier is `openbmb/VoxCPM2`; it may resolve newer repository revisions over time. Pin and record the model revision before production use.

## Runtime settings

| Environment variable | Default | Meaning |
|---|---|---|
| TEN_DEVICE | auto | CUDA if available; otherwise MPS; otherwise CPU. Explicit cpu/mps/cuda supported. |
| TEN_CPU_THREADS | 4 | CPU intra-op thread limit; benchmark 2, 4, 6 as needed. |
| TEN_INFERENCE_STEPS | 10 | VoxCPM diffusion steps, 4–30 allowed. Quality vs speed trade-off. |
| TEN_DATA_DIR | data/v2 | Local API job DB, outputs and voice cache. |
| TEN_API_TOKEN | unset | Optional local API token; must be set if accessed beyond trusted local testing. |
| TEN_MODEL_PATH | openbmb/VoxCPM2 | Optional local checkpoint override. |

Set environment variables in the launching shell. Example Windows: `$env:TEN_DEVICE="cpu"`; macOS: `export TEN_DEVICE=cpu`. Device failure is surfaced rather than silently switching the whole model. MPS fallback for unsupported operations is enabled where PyTorch supports it.

## Acceptance on each machine

1. Run setup; record dependency versions (`uv pip freeze --python .venv/bin/python` on macOS; use .venv/Scripts/python.exe on Windows).
2. Run the doctor (`.venv/bin/python -m scripts.doctor` or Windows equivalent). Expect MPS on compatible Apple Silicon, CPU on the Windows i7. This is not proof of real inference.
3. Run the automated test suite.
4. Run one en-IN smoke job and record wall time, resulting seconds, real-time factor, device, peak process memory and whether other applications remain responsive.
5. Listen to the result. Assess accent, naturalness, correctness, cadence and audio artifacts.
6. Run a Hindi or Arabic smoke job with the corresponding locale.
7. Run a two-speaker job with `--dialogue`, then a four-speaker example via API. Confirm distinct voices and stable identities.
8. Repeat one voice using the same cached reference. Transfer the exact reference asset and model revision to the other laptop when comparing users' experience.
9. Try a two-to-five-minute article only after short tests succeed. Do not run multiple model jobs at once until memory and thermal behavior are measured.

If a test fails, collect the terminal traceback and doctor JSON. Do not enable extra models, huge context lengths or unsafe device settings simply to bypass memory failures.

## Recommended v0.5.0 path

The preceding original setup notes describe the optional PyTorch backend. For the now-preferred native GGUF path, use the source-only GGUF setup and acceptance instructions in DEVELOPER_HANDOFF.md and GGUF_INTEGRATION.md. GGUF requires no PyTorch installation. Mac M2 is owner-tested; Windows is not yet hardware-validated.
