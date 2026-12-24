"""Native VoxCPM2 subprocess adapter. No PyTorch import or mock fallback."""
import hashlib
import json
import logging
import os
import subprocess
import tempfile
from pathlib import Path

from .runtime import MODEL_ID, gguf_config
from .quality import AudioQualityError, inspect_wav, require_native_pcm, append_quality_event

log = logging.getLogger(__name__)

class GGUFProvider:
    name = "voxcpm2_gguf"
    def __init__(self, reference_dir=None, *, config=None):
        self.reference_dir = Path(reference_dir or os.getenv("TEN_VOICE_DIR", "data/v2/voices")).resolve()
        self.config = (config or gguf_config()).require()
        self.device = self.config.device
        self.steps = int(os.getenv("TEN_INFERENCE_STEPS", "10"))
        self.seed = int(os.getenv("TEN_GGUF_SEED", "42"))
        self.style_mode = os.getenv("TEN_GGUF_STYLE", "auto").lower()
        if self.style_mode not in {"auto", "on", "off"}:
            raise ValueError("TEN_GGUF_STYLE must be auto, on or off")
        self.prompted_segments = 0
        self.reference_only_segments = 0
        self.max_retries = int(os.getenv("TEN_QUALITY_RETRIES", "1"))
        if not 0 <= self.max_retries <= 2:
            raise ValueError("TEN_QUALITY_RETRIES must be 0, 1 or 2")
        if not 0 <= self.seed <= 2147483647:
            raise ValueError("TEN_GGUF_SEED must be between 0 and 2147483647")
        self.seed_offset = 0
        self.quality_events = []
        self.ledger_ok = True
        self.quality_ledger = self.reference_dir.parent / "quality-events.jsonl"
        if not 4 <= self.steps <= 30:
            raise ValueError("TEN_INFERENCE_STEPS must be between 4 and 30")

    def _generate(self, text, destination, reference=None, *, seed=None):
        destination = Path(destination).resolve()
        destination.parent.mkdir(parents=True, exist_ok=True)
        # Temporary output and validation prevent stale or truncated outputs
        # being accepted as a successful synthesis.
        with tempfile.TemporaryDirectory(prefix="gguf-", dir=destination.parent) as temp:
            wav = Path(temp) / "output.wav"
            cfg = self.config
            args = [str(cfg.cli), "-t", text, "-o", str(wav),
                    "--timesteps", str(self.steps), "--cfg", "2.0", "--seed", str(self.seed if seed is None else seed)]
            if cfg.device == "cpu": args.append("--cpu")
            if reference is not None: args += ["-r", str(Path(reference).resolve())]
            args += [str(cfg.base), str(cfg.acoustic)]
            try:
                result = subprocess.run(args, check=True, capture_output=True, timeout=cfg.timeout)
            except subprocess.CalledProcessError as exc:
                tail = (exc.stderr or exc.stdout or b"").decode("utf-8", errors="replace")[-4000:]
                log.error("GGUF synthesis failed (exit %s): %s", exc.returncode, tail)
                raise RuntimeError(f"VoxCPM2 GGUF CLI failed (exit {exc.returncode}); see worker logs") from exc
            except subprocess.TimeoutExpired as exc:
                raise RuntimeError(f"VoxCPM2 GGUF CLI exceeded {cfg.timeout}s") from exc
            checks = require_native_pcm(inspect_wav(wav))
            wav.replace(destination)
            log.debug("GGUF segment completed: %.2fs; CLI tail: %s", checks["duration_seconds"],
                      result.stdout.decode("utf-8", errors="replace")[-500:])
            return checks

    def reference(self, profile):
        # Reuse the exact original v0.2.0 references from the user's approved runs.
        legacy_hash = hashlib.sha256(json.dumps([profile, MODEL_ID, 10, "voxcpm-2.0.3"],
                            sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
        legacy = self.reference_dir / f"{profile['id']}-{legacy_hash}.wav"
        if legacy.is_file():
            inspect_wav(legacy)
            return legacy
        # New references have a separate cache namespace. Never overwrite the
        # existing Python voice bank or implicitly pick an unrelated reference.
        cfg = self.config
        key = [profile, "gguf-v1", self.steps, self.seed, cfg.base.name, cfg.base.stat().st_size,
               cfg.acoustic.name, cfg.acoustic.stat().st_size]
        digest = hashlib.sha256(json.dumps(key, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
        path = self.reference_dir / f"{profile['id']}-gguf-{digest}.wav"
        if path.is_file():
            inspect_wav(path)
            return path
        self._generate(f"({profile['description']}){profile['anchor_text']}", path)
        return path

    def synthesize(self, text, voice, lang_code, speed, destination, direction=""):
        from .casting import VOICE_BY_ID
        profile = VOICE_BY_ID[voice]
        if lang_code != profile["lang_code"]:
            raise ValueError("Voice language mismatch")
        # Prompted cloning was listening-tested for en-IN only. Preserve the
        # reference-only behavior elsewhere unless deliberately opted in.
        style_enabled = self.style_mode == "on" or (self.style_mode == "auto" and profile["locale"] == "en-IN")
        # The director produces controlled instructions, not free-form CMS text.
        # Remove delimiters and bound the instruction length as a second guard.
        instruction = " ".join(direction.replace("(", " ").replace(")", " ").split())[:280]
        prompted = bool(style_enabled and instruction)
        spoken = f"({instruction}){text}" if prompted else text
        reference = self.reference(profile)
        self._synthesize_checked(spoken, destination, voice, reference)
        if prompted: self.prompted_segments += 1
        else: self.reference_only_segments += 1

    def _synthesize_checked(self, text, destination, voice, reference):
        destination = Path(destination).resolve()
        destination.parent.mkdir(parents=True,exist_ok=True)
        attempts = []
        best = None
        with tempfile.TemporaryDirectory(prefix="quality-",dir=destination.parent) as temp:
            for i in range(self.max_retries+1):
                seed = (self.seed + self.seed_offset + i) % 2147483648
                candidate = Path(temp) / f"attempt-{i}.wav"
                try:
                    checks = self._generate(text,candidate,reference=reference,seed=seed)
                except AudioQualityError as exc:
                    attempt = {"seed":seed,"outcome":"rejected_pcm","reason":exc.code,"metrics":exc.metrics}
                    attempts.append(attempt)
                    continue
                except RuntimeError:
                    attempts.append({"seed":seed,"outcome":"engine_error","reason":"engine_or_timeout"})
                    self._record_quality({"voice_id":voice,"status":"engine_error","attempts":attempts,"selected_seed":None})
                    raise
                # Isolated impulse candidates trigger bounded retries; quieter
                # voices are advisory-only, and high-frequency energy is never
                # treated as proof of unwanted noise.
                suspect = checks["impulse_candidates"] > 0
                attempt = {"seed":seed,"outcome":"review_suspect" if suspect else "technical_pass","metrics":checks}
                attempts.append(attempt)
                if best is None or checks["impulse_candidates"] < best[0]["impulse_candidates"]:
                    best = (checks,candidate,seed)
                if not suspect:
                    break
            if best is None:
                event = {"voice_id":voice,"status":"failed_pcm","attempts":attempts,"selected_seed":None}
                self._record_quality(event)
                raise AudioQualityError("All native PCM quality attempts failed",code="quality_exhausted")
            checks,path,seed = best
            path.replace(destination)
            status = "review_required" if checks["warnings"] else "technical_pass"
            self._record_quality({"voice_id":voice,"status":status,"attempts":attempts,"selected_seed":seed})

    def _record_quality(self,event):
        self.quality_events.append(event)
        if not append_quality_event(self.quality_ledger,event): self.ledger_ok = False

    def quality_summary(self):
        return {"status":("not_checked" if not self.quality_events else "review_required" if any(e["status"]!="technical_pass" for e in self.quality_events) else "technical_checks_passed"),
                "max_retries_per_segment":self.max_retries,
                "attempts_total":sum(len(e["attempts"]) for e in self.quality_events),
                "retries_total":sum(max(0,len(e["attempts"])-1) for e in self.quality_events),
                "ledger_written":self.ledger_ok,"segments":self.quality_events,
                "limitations":"Potential impulse indicators are conservative heuristics, not calibrated crackle/noise or speech verification."}

    def close(self):
        # The CLI process exits after each segment; no model persists in RAM.
        pass
