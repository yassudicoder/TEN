"""Blind listening experiment for the local VoxCPM2 candidate catalogue."""
import argparse,csv,json,random,time
from pathlib import Path
from ten_audio.casting import VOICE_BANK
from ten_audio.providers import create_provider
from ten_audio.audio import inspect_wav

SAMPLES={
 "en":[
 ("brief","Global manufacturers are reviewing their production networks as demand shifts. The board should assess the implications for operating costs, supply resilience, and long-term competitiveness."),
 ("thinking","Growth is not always a sign of strategic clarity. When priorities become fragmented, the real cost is often hidden in delayed decisions and missed opportunities. Consider which decisions genuinely require executive attention."),
 ("dialogue","That is an important distinction. What evidence would change your recommendation? We should consider the trade-offs before reaching a conclusion.")],
 "hi":[
 ("brief","दुनिया भर की कंपनियाँ अपनी उत्पादन रणनीतियों की समीक्षा कर रही हैं। नेतृत्व को लागत, आपूर्ति और दीर्घकालिक प्रतिस्पर्धा के प्रभावों को समझना चाहिए।"),
 ("thinking","तेज़ विकास हमेशा सही रणनीति का संकेत नहीं होता। जब प्राथमिकताएँ स्पष्ट न हों, तो निर्णय लेने में देरी और अवसरों का नुकसान हो सकता है।"),
 ("dialogue","यह एक महत्वपूर्ण सवाल है। हमें निर्णय लेने से पहले सभी विकल्पों और उनके प्रभावों पर विचार करना चाहिए।")]
}
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--locale",choices=["en-US","en-GB","en-IN","en-AU","hi-IN"],default="en-US")
    ap.add_argument("--limit",type=int,default=4,help="Number of candidates, 0 for all")
    ap.add_argument("--out",default="data/benchmarks")
    args=ap.parse_args()
    if args.limit<0:ap.error("--limit cannot be negative")
    selected=[v for v in VOICE_BANK if v["locale"]==args.locale]
    if args.limit:selected=selected[:args.limit]
    root=Path(args.out)/f"{args.locale}-{time.time_ns()}";root.mkdir(parents=True)
    lang="en" if args.locale.startswith("en") else "hi"
    tasks=[(v,kind,text) for v in selected for kind,text in SAMPLES[lang]]
    random.Random(2026).shuffle(tasks)
    key=[];scores=[]
    model=create_provider()
    try:
        for i,(v,kind,text) in enumerate(tasks,1):
            name=f"sample_{i:03d}.wav";start=time.perf_counter()
            try:
                model.synthesize(text,v["id"],v["lang_code"],1.0,root/name,direction="natural editorial delivery")
                qc=inspect_wav(root/name)
                key.append({"file":name,"voice":v["id"],"locale":v["locale"],"script_type":kind,
                            "script":text,"generation_seconds":round(time.perf_counter()-start,3),"technical_checks":qc})
                scores.append({"file":name,"naturalness_1_5":"","accent_authenticity_1_5":"","pronunciation_1_5":"",
                               "clarity_1_5":"","suitable_for_TEN_yes_no":"","reviewer_notes":""})
                print("Generated",name)
            except Exception as e:
                key.append({"file":name,"voice":v["id"],"script_type":kind,"error":str(e)})
                print("FAILED",name,type(e).__name__)
                # Stop after a dependency or model failure rather than repeatedly downloading.
                break
    finally:
        model.close()
        (root/"answer_key.json").write_text(json.dumps(key,ensure_ascii=False,indent=2),encoding="utf-8")
        with (root/"review_scores.csv").open("w",encoding="utf-8-sig",newline="") as f:
            fields=["file","naturalness_1_5","accent_authenticity_1_5","pronunciation_1_5","clarity_1_5","suitable_for_TEN_yes_no","reviewer_notes"]
            w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(scores)
    if len(scores)!=len(tasks):
        print("Incomplete benchmark. Resolve failure before comparing voices.")
        raise SystemExit(1)
    print("Completed",len(scores),"clips in",root)
    print("Share WAVs and review_scores.csv with native reviewers; keep answer_key.json separate until scores are recorded.")
if __name__=="__main__":main()
