# TEN Audio Worker — v0.5.0 (cross-platform VoxCPM2 prototype)

An independent local speech-production service for The Executive Narrative, built around OpenBMB VoxCPM2. No paid TTS API, no VoiceStudio dependency. This is a development prototype, not a production-approved service.

## Audio quality gate (v0.5.0)

Native GGUF synthesis validates PCM, records conservative isolated-click indicators, and retries hard audio defects or suspected impulses with a bounded seed change while keeping the same reference. It does not automatically remove noise or assure speech quality. Use `python -m scripts.quality_report` to inspect local telemetry, and `python -m scripts.quality_retry <report.json>` for an editor-triggered fresh rendition. See [quality guide](docs/AUDIO_QUALITY_GATE.md) for limits, exclusion controls and real listening tests.

## Context-aware audio direction (v0.4.0)

The local director assigns a library-specific delivery profile, role-aware per-turn instructions and stronger rotation for recently used identities. Native GGUF defaults to expressive prompts for the manually tested `en-IN` locale; other locales remain reference-only until style control is individually reviewed. `TEN_GGUF_STYLE=off` disables prompts; `TEN_GGUF_STYLE=on` enables experimental prompts for other locales. Run `.venv/bin/python -m scripts.director_demo` on macOS to audition Brief, Deep Dive and Room. See [director guide](docs/INTELLIGENT_DIRECTOR.md). Existing reference hashes are unchanged.

## Native GGUF backend (recommended for the tested Mac)

The default `TEN_BACKEND=auto` selects GGUF when the local CLI and both model files are present; otherwise it selects the original Python adapter. Explicit `TEN_BACKEND=gguf` fails clearly if files are missing. No silent fallback on inference errors. Follow [GGUF integration](docs/GGUF_INTEGRATION.md) for paths, smoke tests, and Windows CPU setup. Existing working installations do not need to rerun dependency setup.

## Start with GGUF (no PyTorch required)

Use the [developer handoff guide](docs/DEVELOPER_HANDOFF.md) to install the native engine and two model files beside this repository. For an existing working installation, do not reinstall anything. A clean GGUF-only installation needs Python 3.12, uv, FFmpeg, Git, and a native C++ engine build. The default API binds to loopback only.

- macOS Apple Silicon: `bash setup.sh --api-only`, followed by `bash test.sh` and `bash smoke.sh --backend gguf --locale en-IN --dialogue`.
- Windows x64: `uv run --no-project --python 3.12 scripts/setup.py --api-only`, followed by `.\test.bat` and `.\smoke.bat --backend gguf --locale en-IN --dialogue`.
- The native Mac build and inference were tested by the project owner; Windows building and inference still require acceptance testing.
- Original PyTorch adapter is optional (`bash setup.sh` or `.\setup.bat` without API-only); fresh PyTorch dependency compatibility is not pinned across platforms.

After the engine is installed and diagnostics pass, run `bash start.sh` or `.\start.bat`. API docs: http://127.0.0.1:8768/docs.

## API and voice direction

- `GET /api/v1/health`: installed dependency/device detection (not a real model check).
- `GET /api/v1/languages`, `GET /api/v1/voices`: candidate inventory.
- `POST /api/v1/analyse`: no model required; director produces a cast and structured script.
- `POST /api/v1/jobs`: asynchronous generation using SQLite, one active job at a time.
- `GET /api/v1/jobs/{id}`: status and result.
- `GET /api/v1/jobs/{id}/audio`: completed MP3 for editorial review.

Ten candidate locales (60 designed identities): en-IN, en-US, en-GB, en-AU, hi-IN, ar, fr-FR, es-ES, de-DE, pt-BR. These are **design briefs**; they are not verified voices or preset voices bundled with VoxCPM2. A reference WAV is generated on first use and reused for consistent identity; actual cloning quality and regional authenticity must be auditioned. The local rule director uses category, topic, explicit speaker roles, supplied locale and recent job history. No LLM or translation is included.

Explicit locale can be set within the script submission, e.g. `language: "en", locale_hint: "en-IN"`. The CMS should supply locale from language preferences when available. English without a locale defaults to US English; do not use topic or ethnicity to infer audience accent. The script must be provided in the intended output language.

## Testing and integration

Try an example after starting the worker:
```bash
# macOS
.venv/bin/python -m scripts.run_example examples/brief.json --timeout 3600
# Windows equivalent: .venv\Scripts\python.exe -m scripts.run_example examples/brief.json --timeout 3600
```

See [integration guide](docs/INTEGRATION_GUIDE.md), [architecture](docs/ARCHITECTURE.md), [voice quality](docs/VOICE_QUALITY.md) and [third party terms](docs/THIRD_PARTY.md).

Current automated tests cover device-selection logic, API/queue lifecycle, MP3 assembly using fixture audio, casting and reference reuse with a mock model. The project owner has successfully exercised integrated GGUF inference, the real local API, Indian English multi-speaker and long-form generation, three expressive styles, and initial generation across ten locales on an M2 Mac. Individual samples had listening approval; one advisor/script combination showed distortion missed by the heuristic quality gate and required alternative casting. This source snapshot passes 72 Python fixture tests and two Node helper tests. Windows builds and actual inference are not verified. No automatic publishing is enabled.

Keep generated audio, reference WAVs, model weights, virtual environments, databases and secrets out of Git. The real TEN frontend repository and CMS/storage API are not provided yet.
