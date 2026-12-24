"""VoxCPM2 adapter. Lazy loading and cached synthetic references; never fake audio."""
import gc
import hashlib
import importlib.util
import json
import os
import time
import wave
from pathlib import Path
import numpy as np
from .runtime import MODEL_ID, resolve_device

class VoxCPMProvider:
    name = "voxcpm2"
    def __init__(self, reference_dir=None, *, model_factory=None):
        self.reference_dir = Path(reference_dir or os.getenv("TEN_VOICE_DIR", "data/v2/voices"))
        self.model = None
        self.device = None
        self.model_factory = model_factory
        self.model_id = os.getenv("TEN_MODEL_PATH", MODEL_ID)
        self.steps = int(os.getenv("TEN_INFERENCE_STEPS", "10"))
        if not 4 <= self.steps <= 30:
            raise ValueError("TEN_INFERENCE_STEPS must be between 4 and 30")
    @staticmethod
    def installed():
        return importlib.util.find_spec("voxcpm") is not None

    def load(self):
        if self.model is not None:
            return
        if self.model_factory is not None:
            self.model = self.model_factory()
            self.device = "fixture"
            return
        # MPS fallback for unsupported PyTorch ops only; device errors remain visible.
        os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
        import torch
        from voxcpm import VoxCPM
        self.device = resolve_device(torch_module=torch)
        if self.device == "cpu":
            threads = int(os.getenv("TEN_CPU_THREADS", "4"))
            if threads < 1:
                raise ValueError("TEN_CPU_THREADS must be positive")
            torch.set_num_threads(threads)
        self.model = VoxCPM.from_pretrained(self.model_id, device=self.device,
                                           optimize=False, load_denoiser=False)

    def _generate(self, text, **kwargs):
        self.load()
        audio = self.model.generate(text=text, cfg_value=2.0,
                                    inference_timesteps=self.steps, **kwargs)
        a = np.asarray(audio, dtype=np.float32).reshape(-1)
        if not a.size or not np.isfinite(a).all() or np.max(np.abs(a)) < 1e-5:
            raise RuntimeError("Empty, silent or non-finite model output")
        return a, int(self.model.tts_model.sample_rate)

    @staticmethod
    def write_wav(destination, audio, rate):
        destination = Path(destination)
        destination.parent.mkdir(parents=True, exist_ok=True)
        pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2")
        tmp = destination.with_suffix(".tmp.wav")
        with wave.open(str(tmp), "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(rate)
            out.writeframes(pcm.tobytes())
        tmp.replace(destination)

    def reference(self, profile):
        # Cache key changes if profile/anchor/model/steps change. Share the same
        # actual reference asset across machines; do not independently regenerate it.
        digest = hashlib.sha256(json.dumps(
            [profile, self.model_id, self.steps, "voxcpm-2.0.3"],
            sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
        path = self.reference_dir / f"{profile['id']}-{digest}.wav"
        if path.is_file():
            with wave.open(str(path), "rb") as ref:
                if ref.getnframes() > 0:
                    return path
            raise RuntimeError(f"Empty cached voice reference: {path}")
        audio, rate = self._generate(f"({profile['description']}){profile['anchor_text']}")
        self.write_wav(path, audio, rate)
        return path

    def synthesize(self, text, voice, lang_code, speed, destination, direction=""):
        from .casting import VOICE_BY_ID
        profile = VOICE_BY_ID[voice]
        if lang_code != profile["lang_code"]:
            raise ValueError("Voice language mismatch")
        ref = self.reference(profile)
        # Delivery and accent are instructions, not guaranteed acoustic controls.
        style = f"{profile['accent']}, {direction}, natural pronunciation"
        a, rate = self._generate(f"({style}){text}", reference_wav_path=str(ref))
        self.write_wav(destination, a, rate)

    def close(self):
        self.model = None
        gc.collect()
        if self.device == "mps":
            import torch
            torch.mps.empty_cache()
        elif self.device == "cuda":
            import torch
            torch.cuda.empty_cache()


def create_provider(reference_dir=None, *, backend=None):
    """Select the configured provider before a job; failures never fall back silently."""
    from .runtime import select_backend
    if select_backend(backend) == "gguf":
        from .gguf_provider import GGUFProvider
        return GGUFProvider(reference_dir=reference_dir)
    return VoxCPMProvider(reference_dir=reference_dir)
