"""Real three-format audition of the automatic director, using local GGUF."""
import json
import time
from pathlib import Path
from ten_audio.models import Request
from ten_audio.casting import analyse
from ten_audio.voice_review import excluded_voices
from ten_audio.providers import create_provider
from ten_audio.audio import render

SAMPLES = {
    "brief": "Global businesses are reviewing their technology budgets as artificial intelligence changes the way teams work. Leaders are focusing on measurable outcomes and clear accountability.",
    "deep_dive": "Technology is only part of the story. The deeper question is how an organisation translates new capabilities into lasting strategic advantage. Leaders must balance innovation with sound judgment.",
    "room": "Host: Welcome to The Executive Narrative. What should leaders focus on first?\nAnalyst: Start by identifying a measurable business outcome and evaluating the evidence.\nHost: That is a valuable perspective for the next executive discussion.",
}

def main():
    root = Path("data/v2/smoke") / f"director-en-IN-{time.time_ns()}"
    recent = []
    for library, script in SAMPLES.items():
        req = Request(article_id=f"director-v040-{library}", title="Business and technology",
                      library=library, script=script, language="en-IN")
        plan = analyse(req, recent, excluded=excluded_voices())
        print(f"\n--- {library} ---",flush=True)
        for member in plan.cast:
            print(f"{member.speaker}: {member.voice_id}",flush=True)
        for turn in plan.turns:
            print(f"{turn.delivery}: {turn.direction}",flush=True)
        out = root / library
        result = render(plan, out, create_provider(backend="gguf"), lambda p: print(f"Progress: {p}%",flush=True))
        (out / "report.json").write_text(json.dumps({"plan":plan.model_dump(),"result":result},ensure_ascii=False,indent=2),encoding="utf-8")
        print(json.dumps(result,indent=2),flush=True)
        recent.extend(c.voice_id for c in plan.cast)
    print(f"Listen to the three samples in: {root}")

if __name__ == "__main__": main()
