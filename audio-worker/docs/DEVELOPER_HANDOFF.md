# TEN Audio Worker — developer handoff (v0.5.0)

The source-only handoff contains the worker, examples, tests, and a server-side Node example. It contains no model weights, generated recordings, approved voice-reference files, databases, credentials, or virtual environments. The native runtime remains an external dependency. Keep the TEN source repository private unless the owners choose a redistribution license; review third-party licenses and model terms separately before production or distributing native binaries/weights.

## 1. Directory layout and native setup

```
workspace/
  TEN-Audio-Worker/      # your private Git repository
  llama.cpp-omni/        # external native engine, built separately
    build/bin/voxcpm2-cli  # .exe on Windows (possibly bin/Release)
    models/voxcpm2/
      VoxCPM2-BaseLM-Q8_0.gguf
      VoxCPM2-Acoustic-F16.gguf
```

Install Git, CMake, uv, FFmpeg and a C++ build toolchain. On Apple Silicon, use native Terminal and Xcode Command Line Tools; for Windows x64, use Visual Studio C++ Build Tools with the Windows SDK and a developer shell. Leave room for compiler builds and several GB of model/audio assets. The owner has already successfully built and used the native engine on M2. Skip the build/download on a machine where it already works.

Run from the parent of the worker checkout:

```sh
git clone https://github.com/tc-mb/llama.cpp-omni.git
cd llama.cpp-omni
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --target voxcpm2-cli -j 2
```

On Windows use the x64 developer PowerShell; if the upstream build does not succeed, collect the configure/build log rather than claiming Windows support. GPU offload is not necessary for Windows CPU testing. Record the exact engine commit from the owner's already-working Mac checkout; use the same revision for collaborators. These commands otherwise clone the default branch, which can change.

Download only the two weights to the engine folder (third-party GGUF conversion):

```sh
uvx --from huggingface-hub hf download DennisHuang648/VoxCPM2-GGUF VoxCPM2-BaseLM-Q8_0.gguf VoxCPM2-Acoustic-F16.gguf --local-dir models/voxcpm2
```

The two model files total around 3.56 GB in decimal units. Record the exact Hugging Face revision and file hashes; verify equality across machines. Sources: https://github.com/tc-mb/llama.cpp-omni/tree/master/tools/omni/voxcpm2 ; https://huggingface.co/DennisHuang648/VoxCPM2-GGUF ; https://huggingface.co/docs/huggingface_hub/guides/cli ; https://docs.astral.sh/uv/guides/tools/ .

### macOS worker setup

```sh
cd ../TEN-Audio-Worker
bash setup.sh --api-only
bash test.sh
.venv/bin/python -m scripts.doctor
bash smoke.sh --backend gguf --locale en-IN --dialogue
```

### Windows worker setup

```powershell
cd ..\TEN-Audio-Worker
uv run --no-project --python 3.12 scripts/setup.py --api-only
$env:TEN_BACKEND="gguf"
$env:TEN_GGUF_DEVICE="cpu"
.\test.bat
.venv\Scripts\python.exe -m scripts.doctor
.\smoke.bat --backend gguf --locale en-IN --dialogue
```

If auto-detection fails, set `TEN_GGUF_ROOT` to the native engine folder and `TEN_GGUF_CLI`, `TEN_GGUF_BASE`, `TEN_GGUF_ACOUSTIC` explicitly as necessary. See GGUF_INTEGRATION.md. Do not rerun the heavy PyTorch setup to fix a native path. Windows CPU speed and compatibility must be measured on the i7 laptop; Mac benchmarks do not imply Windows performance.

## 2. Privately transfer voice identities

Same code/model weights do not guarantee that independently generated references sound identical. Privately copy the approved WAV reference files from the owner's `data/v2/voices/` into the same relative directory in the collaborator's clone. Preserve filenames and model/seed settings. Copy `data/v2/voice-review.json` if it exists and you want to reproduce editorial exclusions. Do not commit references, telemetry, databases, model binaries, audio or secrets. Do not enable excluded profiles without reviewer approval. Revalidate every reference and target locale before production.

## 3. Run the local API

Start in worker folder. The default host is loopback and port is 8768. For optional authentication, set `TEN_API_TOKEN` to a locally provisioned strong secret in the server process, and to the same secret in the calling backend process. Do not store the token in Git or a browser environment.

```sh
TEN_BACKEND=gguf TEN_GGUF_STYLE=auto bash start.sh
```

Windows PowerShell:

```powershell
$env:TEN_BACKEND="gguf"
$env:TEN_GGUF_DEVICE="cpu"
.\start.bat
```

In a separate terminal, test with Python or Node 20+:

```sh
.venv/bin/python -m scripts.run_example examples/roundtable.json --timeout 1800
node integrations/node/demo.mjs examples/roundtable.json
```

On Windows use `.venv\Scripts\python.exe` for the first command. Open API documentation at http://127.0.0.1:8768/docs. This is a local developer API, not a hosted multi-tenant service. Keep loopback binding for local development. No public port forwarding or direct exposing of the worker. For remote testing, use an approved private authenticated transport with TLS and a properly scoped backend client. The Node example intentionally rejects insecure non-loopback HTTP.

## 4. Integration responsibilities

**TEN CMS/backend:** supply final localized scripts and locale; submit once; persist the job ID; poll; download the draft; obtain editorial and rights approval; upload the approved MP3 to TEN-controlled object storage; store the approved URL per article revision and language. Implement proper user/admin authorization, quotas and retention. **Frontend:** display language selection and play approved audio, not direct inference or private worker tokens. **Worker:** cast voices, synthesize, master, return a draft and technical report. See INTEGRATION_GUIDE.md and integrations/node/ten-client.mjs.

An unsupported locale should produce an explicit error, not a silent accent substitution. The worker does not translate articles or turn arbitrary prose into invented podcast dialogue. A labelled script such as `Host: ...` and `Analyst: ...` provides multiple turns; the same speaker label gets the same cast identity. The number of distinct eligible profiles in a locale bounds the speaker count. Long articles are split into synthesis segments; the model might omit or mispronounce words, so review the full result.

## 5. Deployment and acceptance gates

- Python tests: 72 passing in the build environment. Node sample test: 2 passing with a fake local HTTP service. Owner's real native API output and long-form narration were approved by listening on M2.
- Generation succeeded or was reported across ten candidate locales. Not every voice, accent, style, language or transcript has native-listener approval.
- The quality heuristic does not reliably detect buzzing/crackle; the owner's problematic advisor/script combination required recasting. No auto-publication. Use review-triggered retries or editorial voice exclusion.
- Windows x64 native build and CPU inference, sustained job throughput, exact dependency lockfiles, model/engine pinning, real CMS integration, publishing/storage, authorization, secure cross-machine orchestration and production licensing checks are still open.
- Deploy one worker process per laptop for now, each with its own local SQLite queue. Do not point multiple computers at the same SQLite DB file over a network share. A central authenticated dispatcher and storage-backed publishing workflow are separate work.
