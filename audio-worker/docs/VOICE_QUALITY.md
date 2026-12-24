# Voice quality lab

The 60 profiles are proposed synthetic voice descriptions, not pre-existing voices or confirmed accents. VoxCPM2 can generate voice design samples from descriptive text and clone using reference input while receiving delivery instructions. Prompt compliance varies; a language being supported does not guarantee its regional accent.

Start with `en-IN` using the smoke command. Listen to actual generated files rather than assuming Indian English from labels. The benchmark script generates several samples per voice and a blind-review CSV for English variants and Hindi; run it with a low limit first because each sample may be slow. Example: `.venv/bin/python -m scripts.benchmark --locale en-IN --limit 2`.

For each sample, assess pronunciation (including names, acronyms, figures, currency), accent authenticity by native speakers, naturalness, clarity, pace, voice similarity across turns, absence of missing/added words, and suitability for the editorial category. Review real speaker diversity within a dialogue, not just distinct voice IDs. Technical PCM measurements do not establish voice quality.

Use generated originals or fully consented reference recordings only. This version generates synthetic reference recordings on demand; external voice import is not provided. Keep commercial permissions and model revision review separate from quality review. Do not use outputs commercially before the editorial and licensing checks are complete.
