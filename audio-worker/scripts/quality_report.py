"""Summarise local attempt telemetry and optionally exclude/restore candidate voices."""
import argparse
import json
import os
from collections import defaultdict, Counter
from pathlib import Path
from ten_audio.voice_review import excluded_voices,set_excluded


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--data-dir",type=Path,default=Path(os.getenv("TEN_DATA_DIR","data/v2")))
    group=p.add_mutually_exclusive_group()
    group.add_argument("--exclude",metavar="VOICE_ID")
    group.add_argument("--restore",metavar="VOICE_ID")
    args=p.parse_args()
    if args.exclude or args.restore:
        set_excluded(args.exclude or args.restore,bool(args.exclude),args.data_dir)
    blocked=excluded_voices(args.data_dir)
    ledger=args.data_dir/"quality-events.jsonl"
    results=defaultdict(Counter)
    invalid=0
    if ledger.exists():
        with ledger.open(encoding="utf-8") as f:
            for line in f:
                try:
                    event=json.loads(line)
                    stats=results[event["voice_id"]]
                    stats[event["status"]]+=1
                    stats["segments"]+=1
                    stats["attempts"]+=len(event["attempts"])
                    stats["retries"]+=max(0,len(event["attempts"])-1)
                except (ValueError,KeyError,TypeError):invalid+=1
    print(json.dumps({"excluded_from_new_casting":sorted(blocked),"voice_telemetry":results,"malformed_rows":invalid,
                      "note":"Technical indicators only. Exclusion is an editorial decision, not a proof of poor voice quality."},indent=2))

if __name__=="__main__":main()
