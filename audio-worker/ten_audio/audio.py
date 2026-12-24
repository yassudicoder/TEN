"""Lossless per-turn WAV assembly and MP3 mastering at the model's native sample rate."""
from pathlib import Path
import re
import shutil
import subprocess
import wave
import time
from .quality import inspect_wav
from .models import Plan

def split_text(text, limit=360):
    """Prefer punctuation and whitespace. Preserve every non-whitespace character."""
    chunks=[]
    remaining=text.strip()
    while remaining:
        if len(remaining)<=limit:
            chunks.append(remaining)
            break
        part=remaining[:limit]
        ends=[m.end() for m in re.finditer(r"[.!?।！？؟؛]\s+",part)]
        cut=ends[-1] if ends else max(part.rfind(" "),part.rfind("\n"))
        if cut<=0: cut=limit
        chunks.append(remaining[:cut].strip())
        remaining=remaining[cut:].lstrip()
    return [c for c in chunks if c]

def render(plan: Plan,directory: Path,provider,progress=lambda p:None):
    directory.mkdir(parents=True,exist_ok=True)
    if not shutil.which("ffmpeg"): raise RuntimeError("FFmpeg missing from PATH")
    tracks,checks=[],[]
    cast={c.speaker:c for c in plan.cast}
    segments=[(t.speaker,chunk,j) for j,t in enumerate(plan.turns) for chunk in split_text(t.text)]
    started=time.perf_counter()
    try:
        for i,(speaker,text,turn_index) in enumerate(segments):
            c=cast[speaker]
            path=directory/f"segment_{i:05d}.wav"
            provider.synthesize(text,c.voice_id,c.lang_code,c.speed,path,direction=plan.turns[turn_index].direction or c.direction)
            checks.append(inspect_wav(path))
            tracks.append((path,turn_index))
            if checks[-1]["sample_rate"]!=checks[0]["sample_rate"]:
                raise RuntimeError("Inconsistent sample rates")
            progress(10+int(75*(i+1)/len(segments)))
        rate=checks[0]["sample_rate"]
        raw=directory/"combined.wav"
        with wave.open(str(raw),"wb") as out:
            out.setnchannels(1);out.setsampwidth(2);out.setframerate(rate)
            for i,(p,turn_index) in enumerate(tracks):
                with wave.open(str(p),"rb") as inp: out.writeframes(inp.readframes(inp.getnframes()))
                if i<len(tracks)-1:
                    gap=.24 if tracks[i+1][1]!=turn_index else .12
                    out.writeframes(b"\0"*int(rate*gap)*2)
        mp3=directory/"audio.mp3"
        tmp=directory/"audio.tmp.mp3"
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(raw),
                        "-af","loudnorm=I=-16:TP=-1.5:LRA=11","-ar",str(rate),"-ac","1",
                        "-codec:a","libmp3lame","-b:a","128k",str(tmp)],check=True,capture_output=True,timeout=600)
        if not tmp.exists() or tmp.stat().st_size<100: raise RuntimeError("MP3 encoding failed")
        tmp.replace(mp3)
        with wave.open(str(raw),"rb") as f: duration=f.getnframes()/f.getframerate()
        elapsed=time.perf_counter()-started
        progress(95)
        return {"duration_seconds":round(duration,3),"generation_seconds":round(elapsed,2),
                "real_time_factor":round(elapsed/duration,3),"sample_rate":rate,
                "format":"mp3","provider":getattr(provider,"name",None),"speaker_count":len(plan.cast),"language":plan.language,
                "resolved_locale":plan.resolved_locale,"device":getattr(provider,"device",None),
                "technical_checks":checks,"director_version":plan.director_version,
                "quality_gate":provider.quality_summary() if hasattr(provider,"quality_summary") else None,
                "style_guidance":{"mode":provider.style_mode,"prompted_segments":provider.prompted_segments,
                                  "reference_only_segments":provider.reference_only_segments} if hasattr(provider,"style_mode") else None,
                "review_status":"pending_editor_review",
                "limitations":["PCM and heuristic impulse checks only; noise, accent, identity and transcript require human review.",
                               "Audio is not automatically approved for publication."] + (["GGUF style instructions are advisory; not guaranteed acoustic controls. Numeric speed is not enforced. Non-reviewed locales default to reference-only."] if getattr(provider,"name",None)=="voxcpm2_gguf" else [])}
    finally:
        provider.close()
