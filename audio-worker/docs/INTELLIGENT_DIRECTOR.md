# TEN v0.4.0 automatic editorial audio direction

## Scope and evidence

On the M2 MacBook the user approved reference-only Indian English (1/2/4/6 speakers), Hindi (2), Arabic (2), and heard all three manual Indian English style auditions (natural, documentary, podcast) positively. Generation succeeded for all ten candidate locales as reported. This release integrates the manually tested prompting method, not a guarantee that every style or accent is validated. The new integrated path has automated fixture tests only until the owner runs the real demo.

## Installation and real acceptance

Stop any existing worker API before applying the source-only v0.4.0 update. Do not reinstall dependencies or models. Existing cache identities, SQLite data, settings and original model weights are preserved.

```bash
bash test.sh
TEN_GGUF_STYLE=auto .venv/bin/python -m scripts.director_demo
```

The demo produces separate Brief, Deep Dive, and Room MP3 and JSON reports under `data/v2/smoke/director-en-IN-*/`. Confirm natural voice identity, accent, no spoken control instructions, no lost words, appropriate library style, and consistent speakers. Reports record the planned instructions and successfully prompted segment count; this is not proof of perceived style. Compare against reference-only mode if needed:

```bash
TEN_GGUF_STYLE=off .venv/bin/python -m scripts.director_demo
```

## Automatic director behavior

- Locale comes from the user's selected language/region (or existing locale default); it does not assume accent from names or topic. The script must already be in the requested language. No translation is included.
- Select candidate identities with library and speaker-role affinity, deterministic article-specific tie-breaking, and stronger penalties for repeated recent use. Same speaker retains one reference across the entire script. Identity profiles and reference hashing are unchanged.
- Select curated style instruction by library: factual brief, documentary deep dive, reflective thinking, composed decisions, structured playbook, conversational room.
- Individual labelled turns receive role guidance, question intonation, precise numerical/technical articulation, and restrained treatment of sensitive topics. Content keyword heuristics directly cover English and a small Hindi vocabulary; other locales use library, role and punctuation rules. These rules are not a multilingual semantic model or LLM. Long unlabelled narration is still one turn, with its instruction shared across the generated segments.
- Original script text is not altered by the director or inserted into control instructions. GGUF prepends the curated prompt to the CLI text argument. Human checks must still establish that the model did not speak the instruction or change/omit the script. Numeric speed is metadata, not an enforced parameter. Style instructions are advisory.
- `TEN_GGUF_STYLE=auto` (default): en-IN receives prompt-based expressive guidance, other locales use reference-only. `on` enables experimental guidance for all candidate locales; `off` disables it. New references are generated using existing voice-design descriptions and reused; no retraining or paid APIs.

## Backwards compatibility and limits

API endpoints are unchanged. Plan turns gain `direction` and `delivery`; plans gain `director_version`. Existing stored plans deserialize with legacy defaults. Existing completed job results are returned unchanged; increment `revision` for regenerated articles. Pending old plans may use their recorded cast direction on a newer worker, so finish or cancel queued jobs before updating. Audio results add `style_guidance` with attempted mode and successful prompted/reference-only segment counts. Keep editor review status pending until listening/transcript, rights, voice identity, pronunciation and locale authenticity have been verified.

No bundled third-party executable/model, no automatic completed-job republishing, no LLM, no cross-machine dispatch, no Windows inference claim. Production use still requires licensing and deployment review.
