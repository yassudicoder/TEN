"""An editor can request a fresh rendition of an existing cast with a different synthesis seed."""
import argparse
import json
import os
import time
from pathlib import Path
from ten_audio.models import Plan
from ten_audio.providers import create_provider
from ten_audio.audio import render


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("report",type=Path)
    parser.add_argument("--offset",type=int,default=7,help="Offset applied only to synthesis, not reference design")
    args=parser.parse_args()
    if not 1 <= args.offset <= 1000000: parser.error("--offset must be 1..1000000")
    original=json.loads(args.report.read_text(encoding="utf-8"))
    plan=Plan.model_validate(original["plan"])
    out=args.report.parent/f"quality-retry-{time.time_ns()}"
    original_style=(original.get("result",{}).get("style_guidance") or {}).get("mode")
    if original_style in {"auto","on","off"}: os.environ.setdefault("TEN_GGUF_STYLE",original_style)
    provider=create_provider(backend="gguf")
    provider.seed_offset=args.offset
    result=render(plan,out,provider,lambda p:print(f"Progress: {p}%",flush=True))
    (out/"report.json").write_text(json.dumps({"plan":plan.model_dump(),"result":result},ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(result,indent=2));print("Listen to:",out/"audio.mp3")

if __name__=="__main__":main()
