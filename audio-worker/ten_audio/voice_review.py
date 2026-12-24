"""Local editorial exclusion list affects only new voice casting."""
import json
import os
import tempfile
from pathlib import Path


def review_file(data_dir=None):
    return Path(data_dir or os.getenv("TEN_DATA_DIR", "data/v2")) / "voice-review.json"


def excluded_voices(data_dir=None):
    path = review_file(data_dir)
    if not path.exists(): return set()
    data = json.loads(path.read_text(encoding="utf-8"))
    excluded = data.get("excluded", [])
    if not isinstance(excluded,list) or not all(isinstance(x,str) for x in excluded):
        raise ValueError("Invalid voice-review.json exclusion list")
    return set(excluded)


def set_excluded(voice_id, exclude, data_dir=None):
    from .casting import VOICE_BY_ID
    if voice_id not in VOICE_BY_ID:
        raise ValueError(f"Unknown voice profile: {voice_id}")
    path = review_file(data_dir)
    current = excluded_voices(data_dir)
    if exclude: current.add(voice_id)
    else: current.discard(voice_id)
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w",encoding="utf-8",dir=path.parent,delete=False) as out:
        tmp=Path(out.name)
        json.dump({"excluded":sorted(current)},out,indent=2)
    try: tmp.replace(path)
    finally: tmp.unlink(missing_ok=True)
    return current
