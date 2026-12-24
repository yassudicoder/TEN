"""Explicit device choice, with no silent switch after an inference failure."""
import importlib.util
import os
import platform
import shutil
from dataclasses import dataclass
from pathlib import Path

MODEL_ID = "openbmb/VoxCPM2"
ROOT = Path(__file__).resolve().parent.parent

@dataclass(frozen=True)
class GGUFConfig:
    cli: Path
    base: Path
    acoustic: Path
    device: str
    timeout: int = 900

    @property
    def ready(self):
        return (self.cli.is_file() and os.access(self.cli, os.X_OK)
                and self.base.is_file() and self.acoustic.is_file()
                and self.base.stat().st_size > 0 and self.acoustic.stat().st_size > 0)

    def require(self):
        if not self.ready:
            raise RuntimeError(f"GGUF executable/model files missing or invalid: {self.cli}, {self.base}, {self.acoustic}")
        return self

def gguf_config():
    root = Path(os.getenv("TEN_GGUF_ROOT", str(ROOT.parent / "llama.cpp-omni"))).expanduser().resolve()
    name = "voxcpm2-cli.exe" if platform.system() == "Windows" else "voxcpm2-cli"
    candidates = [root / "build" / "bin" / name, root / "build" / "bin" / "Release" / name]
    cli = next((p for p in candidates if p.is_file()), candidates[0])
    device = os.getenv("TEN_GGUF_DEVICE", "auto").lower()
    if device not in {"auto", "cpu", "gpu"}:
        raise ValueError("TEN_GGUF_DEVICE must be auto, cpu or gpu")
    if device == "auto":
        device = "gpu" if platform.system() == "Darwin" and platform.machine() == "arm64" else "cpu"
        if os.getenv("TEN_DEVICE") == "cpu": device = "cpu"
    timeout = int(os.getenv("TEN_GGUF_TIMEOUT", "900"))
    if timeout < 1: raise ValueError("TEN_GGUF_TIMEOUT must be positive")
    def path(key, default):
        return Path(os.getenv(key, str(default))).expanduser().resolve()
    return GGUFConfig(path("TEN_GGUF_CLI", cli),
                      path("TEN_GGUF_BASE", root / "models/voxcpm2/VoxCPM2-BaseLM-Q8_0.gguf"),
                      path("TEN_GGUF_ACOUSTIC", root / "models/voxcpm2/VoxCPM2-Acoustic-F16.gguf"),
                      device, timeout)

def select_backend(requested=None):
    requested = (requested or os.getenv("TEN_BACKEND", "auto")).lower()
    if requested not in {"auto", "gguf", "pytorch"}:
        raise ValueError("TEN_BACKEND must be auto, gguf or pytorch")
    if requested == "pytorch": return "pytorch"
    cfg = gguf_config()
    if requested == "gguf" or any(os.getenv(k) for k in ("TEN_GGUF_ROOT", "TEN_GGUF_CLI", "TEN_GGUF_BASE", "TEN_GGUF_ACOUSTIC")):
        cfg.require()
        return "gguf"
    return "gguf" if cfg.ready else "pytorch"

def resolve_device(requested=None, torch_module=None):
    requested = (requested or os.getenv("TEN_DEVICE", "auto")).lower()
    if requested not in {"auto", "cpu", "mps", "cuda"}:
        raise ValueError("TEN_DEVICE must be auto, cpu, mps or cuda")
    if requested == "cpu":
        return "cpu"
    if torch_module is None:
        import torch as torch_module
    cuda = torch_module.cuda.is_available()
    mps = getattr(torch_module.backends, "mps", None)
    mps = bool(mps and mps.is_available())
    if requested == "auto":
        return "cuda" if cuda else "mps" if mps else "cpu"
    if (requested == "mps" and not mps) or (requested == "cuda" and not cuda):
        raise RuntimeError(f"Requested device {requested} is unavailable")
    return requested

def diagnostics():
    installed = {m: importlib.util.find_spec(m) is not None for m in ("torch", "voxcpm", "soundfile")}
    device, error, backend, cfg = None, None, None, None
    try:
        backend = select_backend()
        if backend == "gguf":
            cfg = gguf_config()
            device = cfg.device
        elif installed["torch"]:
            device = resolve_device()
    except Exception as exc:
        error = str(exc)
    return {"platform": platform.system(), "architecture": platform.machine(),
            "python": platform.python_version(), "requested_device": os.getenv("TEN_DEVICE", "auto"),
            "requested_backend": os.getenv("TEN_BACKEND", "auto"), "resolved_backend": backend,
            "resolved_device": device, "device_error": error, "packages": installed,
            "gguf": {"files_ready": cfg.ready, "cli": str(cfg.cli), "base": str(cfg.base),
                     "acoustic": str(cfg.acoustic)} if cfg else None,
            "ffmpeg_available": bool(shutil.which("ffmpeg")),
            "model_id": MODEL_ID, "local_model_path": bool(os.getenv("TEN_MODEL_PATH")),
            "inference_verified": False, "publication_ready": False}
