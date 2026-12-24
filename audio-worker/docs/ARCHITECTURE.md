# TEN audio architecture (v0.2)

TEN CMS/backend -> authenticated queue/API -> local Voice Director -> VoxCPM2 -> 48 kHz WAV segments -> loudness-normalised MP3 -> human review -> future storage upload -> frontend player.

- Rule-based script direction, default locale policy, recent-voice diversity, stable speaker assignments for up to six labelled speakers per locale. Voice design prompts and reference audio are candidate assets, not validated accents.
- Synthetic voice reference is generated once per profile/model/settings fingerprint, then reused for all segments. Do not independently regenerate references across workers if identical identity matters. Cache can be copied privately to other workers only after output/voice review and matching profile/model configuration. No support for importing real-person references through the public API in this prototype.
- One local SQLite queue, serial inference, bounded text chunks with natural gap assembly, async job status. Model loads lazily and unloads after each article to release RAM. For later performance optimisation, measure the impact of retaining a model.
- Exact supplied narrative text or explicitly labelled dialogue, without inventing dialogue or purported expert quotes. No text translation, no unlabelled speaker extraction.
- Audio produces technical validity metrics, not verified transcript correspondence, speaker identity or accent authenticity.
- Future: editorial-approved voice catalog and provenance, local/remote LLM director with constrained structured output, pronunciation glossary, transcript validation, secure publishing, authenticated central jobs and multi-device worker coordination. Existing prototype does not implement these.

Keep the local service on 127.0.0.1. A production frontend must communicate with its own authenticated backend, not a public laptop endpoint. Use pre-generated/cached audio instead of generating anew per listener. Never put a worker token in frontend JavaScript.
