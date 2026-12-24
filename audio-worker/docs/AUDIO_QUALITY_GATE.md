# TEN v0.5.0 conservative audio quality gate

## What is automated

Native GGUF output is inspected for readable, complete mono 16-bit PCM, sample rate, non-silence, and full-scale clipped samples. The new checks record RMS, a high-band energy percentile, and isolated single-sample impulse candidates. High-band energy is reported only; natural sibilance can contain this energy. Isolated impulses are an uncalibrated heuristic, not a general detector of buzzing, crackle or noise. Numeric quality metrics do not verify transcript, accent, speaking style, speaker identity or naturalness.

Default `TEN_QUALITY_RETRIES=1` means at most two synthesis attempts per segment (configurable 0..2 retries). Hard PCM failures or isolated impulse candidates trigger a rerun with a different seed. The same cached reference, script, style and inference timesteps are retained. The first technically acceptable candidate without impulse flags is used; if every valid candidate has flags, the candidate with the fewest impulse indicators remains explicitly pending review. If all outputs have hard PCM faults, the job fails. Native CLI errors/timeouts are infrastructure failures, not audio-content retries, and fail visibly. Existing engine selection and original reference design seed remain unchanged. No model is reloaded into Python memory and no denoising is applied.

The previously uploaded noisy Deep Dive MP3 did **not** trigger the isolated impulse heuristic when decoded and inspected. It also did not exceed full scale. This confirms that the current detectors cannot reliably catch every audible artifact. The earlier sample was a mastered MP3 rather than raw native PCM, and no objective subjective-quality score is implied. Editor listening and the manual retry command remain essential.

## Acceptance on the Mac

Install the source-only update with the existing environment, without rerunning setup. Stop the API and finish or cancel active jobs before applying. Run:

```bash
bash test.sh
.venv/bin/python -m scripts.quality_report
LATEST=$(ls -td data/v2/smoke/director-en-IN-*/ | head -1)
.venv/bin/python -m scripts.quality_retry "$LATEST/deep_dive/report.json" --offset 7
```

The retry publishes a *new local audition directory*, leaving the original files untouched. It reuses the original plan/cast and the applicable reference cache for the current settings. Keep the original model, design seed, and timesteps unchanged to preserve GGUF-reference identity. It restores the previous style mode if recorded and no explicit TEN_GGUF_STYLE override is set. `--offset 7` affects **synthesis only**, so a default seed 42 produces first attempt 49 without changing reference names. Repeat with another offset if the reviewer hears defects, and listen before publication. Example:

```bash
.venv/bin/python -m scripts.quality_retry "$LATEST/deep_dive/report.json" --offset 19
```

`quality_gate.status` describes technical checks, never approval. `review_status` remains `pending_editor_review`. `quality_gate.segments` includes the selected seed and attempt reports per segment, with the same speaker ID. Local `data/v2/quality-events.jsonl` records attempt summaries without source text/audio. File-write problems are made visible in `ledger_written`. Single-machine telemetry is descriptive; it is not an automatically calibrated voice reliability score. Original PyTorch fallback gets expanded PCM reporting but not native seed retries. Existing FFmpeg mastering stays unchanged.

## Editorial voice exclusion (optional)

Inspect repeated problems per profile with `.venv/bin/python -m scripts.quality_report`. If an editor confirms that a voice is repeatedly problematic, exclude that profile from **future** API/smoke/director-demo cast assignments:

```bash
.venv/bin/python -m scripts.quality_report --exclude en-in-analyst
```

The ID above is an example, not an assertion it was your noisy profile. Review the actual cast in report.json. Restore it after review with `--restore en-in-analyst`. The local exclusion list lives in `data/v2/voice-review.json`. If fewer distinct voices remain than the conversation needs, casting fails rather than falling back to the wrong locale. A six-speaker panel needs all six eligible profiles. Existing plans retain the same speakers; increment article `revision` to create a new cast. The system never silently swaps a single speaker mid-conversation. An automated whole-plan recasting strategy is deliberately deferred until acceptance policy and voice reliability can be validated.

## Future quality improvements

Build a native-listener-reviewed dataset of clean and defective raw segments with marked noise times. Evaluate more robust crackle/stationary noise metrics and transcript alignment before automating additional audio restoration. Do not run global denoising just because a spectral metric is high. Cross-platform Windows native inference and distributed jobs still require actual deployment testing. No new model or API dependency is included.
