"""Conservative, local PCM checks. Acoustic indicators are not a speech-quality classifier."""
import json
import logging
import time
import wave
from pathlib import Path

import numpy as np

log = logging.getLogger(__name__)


class AudioQualityError(RuntimeError):
    def __init__(self, message, *, code="invalid_pcm", metrics=None):
        super().__init__(message)
        self.code = code
        self.metrics = metrics or {}


def inspect_wav(path: Path):
    """Inspect native mono PCM. Report potential impulses, never infer intelligibility."""
    try:
        with wave.open(str(path), "rb") as f:
            channels, rate, width, frames = f.getnchannels(), f.getframerate(), f.getsampwidth(), f.getnframes()
            if channels != 1 or width != 2 or not 8000 <= rate <= 96000 or frames == 0:
                raise AudioQualityError("Unexpected or empty PCM output")
            raw = f.readframes(frames)
    except (OSError, EOFError, wave.Error) as exc:
        raise AudioQualityError("Missing or unreadable WAV output") from exc
    if len(raw) != frames * width * channels:
        raise AudioQualityError("Truncated PCM output")
    vals = np.frombuffer(raw, dtype="<i2").astype(np.int32)
    peak = int(np.max(np.abs(vals)))
    if peak < 50:
        raise AudioQualityError("Segment is silent", code="silent_pcm")
    x = vals.astype(np.float32) / 32768.0
    rms = float(np.sqrt(np.mean(x * x)))
    # Detect isolated single-sample discontinuities with a nearby quiet/smooth
    # context. Sibilance and other broadband events must never imply clipping.
    impulses = 0
    if len(x) >= 20:
        d = np.diff(x)
        ad = np.abs(d)
        candidates = np.flatnonzero((ad[:-1] >= .20) & (ad[1:] >= .20) &
                                    (d[:-1] * d[1:] < 0) & (np.abs(d[:-1] + d[1:]) <= .055))
        candidates = candidates[(candidates >= 8) & (candidates + 10 < len(d))]
        if candidates.size:
            cs = np.concatenate(([0.], np.cumsum(ad, dtype=np.float64)))
            around = (cs[candidates] - cs[candidates-8] + cs[candidates+10] - cs[candidates+2]) / 16
            strong = candidates[(around < .035) & (ad[candidates] >= 8 * np.maximum(around,.001))]
            impulses = int(strong.size)
    # Spectral high-band ratio is diagnostic only. Normal /s/ and /sh/ can
    # have high ratios; this alone must never fail or trigger retries.
    p95 = None
    n = 1024
    if rate >= 24000 and len(x) >= n:
        frames_x = x[:len(x)//n*n].reshape(-1,n)
        rms_frames = np.sqrt(np.mean(frames_x*frames_x,axis=1))
        active = frames_x[rms_frames >= .005]
        if active.size:
            power = np.abs(np.fft.rfft(active * np.hanning(n), axis=1))**2
            freqs = np.fft.rfftfreq(n,1/rate)
            ratios = power[:,freqs>=8000].sum(axis=1) / np.maximum(power.sum(axis=1),1e-20)
            p95 = round(float(np.percentile(ratios,95)),5)
    warnings = []
    if impulses: warnings.append("possible_isolated_clicks")
    if rms < .002: warnings.append("low_signal_level")
    return {"duration_seconds":frames/rate,"sample_rate":rate,"peak_fraction":peak/32768,
            "clipped_samples":int(np.count_nonzero(np.abs(vals)>=32767)),
            "rms_dbfs":round(float(20*np.log10(max(rms,1e-12))),2),
            "impulse_candidates":impulses,"high_band_ratio_p95":p95,"warnings":warnings}


def require_native_pcm(checks):
    if checks["sample_rate"] != 48000:
        raise AudioQualityError("Expected VoxCPM2 48 kHz output", code="sample_rate", metrics=checks)
    if checks["clipped_samples"]:
        raise AudioQualityError("GGUF synthesis produced clipped PCM", code="clipped_pcm", metrics=checks)
    return checks


def append_quality_event(path, event):
    """Keep local attempt-level diagnostics without article text or reference recordings."""
    try:
        path = Path(path)
        path.parent.mkdir(parents=True,exist_ok=True)
        with path.open("a",encoding="utf-8") as out:
            out.write(json.dumps({"time":time.time(), **event},ensure_ascii=False,allow_nan=False)+"\n")
    except (OSError, ValueError):
        log.warning("Could not append local quality event",exc_info=True)
        return False
    return True
