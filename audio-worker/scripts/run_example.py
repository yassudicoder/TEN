"""Submit an example and download actual model output from the local API."""
import argparse,json,os,time
from pathlib import Path
import httpx

def main():
    p=argparse.ArgumentParser()
    p.add_argument("request",type=Path)
    p.add_argument("--timeout",type=int,default=1800)
    args=p.parse_args()
    headers={}
    if os.getenv("TEN_API_TOKEN"):headers["X-TEN-Token"]=os.environ["TEN_API_TOKEN"]
    with httpx.Client(base_url="http://127.0.0.1:8768",headers=headers,timeout=15) as c:
        payload=json.loads(args.request.read_text(encoding="utf-8"))
        submitted=c.post("/api/v1/jobs",json=payload)
        submitted.raise_for_status();jid=submitted.json()["id"]
        deadline=time.monotonic()+args.timeout
        while time.monotonic()<deadline:
            r=c.get(f"/api/v1/jobs/{jid}");r.raise_for_status();job=r.json()
            print(job["status"],job["progress"],"%",flush=True)
            if job["status"]=="completed":
                a=c.get(job["result"]["audio_url"]);a.raise_for_status()
                dest=Path("data/v2")/"downloads"/f"{jid}.mp3"
                dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(a.content)
                print("Review required:",dest);return
            if job["status"] in ("failed","cancelled"):
                raise SystemExit(f"Job {job['status']}: {job.get('error')}; check worker console.")
            time.sleep(2)
        raise SystemExit("Client timeout; job may still be running. Query its status before retrying.")
if __name__=="__main__":main()
