"""Real model smoke test. Downloads VoxCPM2 on first use; no mock fallback."""
import argparse
import json
import time
from pathlib import Path
from ten_audio.audio import render
from ten_audio.models import Request
from ten_audio.casting import analyse
from ten_audio.voice_review import excluded_voices
from ten_audio.providers import create_provider
from ten_audio.runtime import diagnostics

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--locale", default="en-IN")
    ap.add_argument("--dialogue", action="store_true")
    ap.add_argument("--backend", choices=["auto", "gguf", "pytorch"], default=None)
    args=ap.parse_args()
    if args.backend:
        import os
        os.environ["TEN_BACKEND"] = args.backend
    from ten_audio.casting import eligible
    profile=eligible(args.locale)[0]
    script=profile["anchor_text"]
    if args.dialogue:
        script=f"Host: {script}\nAnalyst: {script}"
    req=Request(article_id="smoke-"+args.locale,title="TEN voice test",library="room" if args.dialogue else "brief",
                language=args.locale,script=script)
    plan=analyse(req,excluded=excluded_voices())
    print(json.dumps(diagnostics(),indent=2),flush=True)
    out=Path("data/v2/smoke")/f"{args.locale}-{time.time_ns()}"
    print("Rendering real speech; uncached voice references may be generated.",flush=True)
    result=render(plan,out,create_provider(),lambda p:print(f"Progress {p}%",flush=True))
    out.joinpath("report.json").write_text(json.dumps({"plan":plan.model_dump(),"result":result},ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(result,indent=2))
    print("Listen to:",out/"audio.mp3")

if __name__=="__main__":main()
