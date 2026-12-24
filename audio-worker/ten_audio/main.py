import json,os,shutil,threading,logging
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.responses import FileResponse
from .models import Request,Plan
from .casting import analyse,VOICE_BANK
from .providers import create_provider
from .runtime import diagnostics
from .audio import render
from .store import Store
from .voice_review import excluded_voices

log=logging.getLogger("ten")
def create_app(data_dir=None, provider_factory=None, run_worker=True):
    data=Path(data_dir or os.getenv("TEN_DATA_DIR","data/v2")).resolve()
    store=Store(data/"jobs.sqlite3")
    if provider_factory is None:
        provider_factory=lambda: create_provider(reference_dir=data/"voices")
    stop=threading.Event()
    def worker():
        while not stop.is_set():
            job=store.claim()
            if not job: stop.wait(.5); continue
            try:
                plan=Plan.model_validate_json(job["plan"])
                result=render(plan,data/"jobs"/job["id"],provider_factory(),
                              lambda p:store.progress(job["id"],p))
                result["audio_url"]=f"/api/v1/jobs/{job['id']}/audio"
                store.complete(job["id"],result)
            except Exception as exc:
                log.exception("audio job failed")
                store.fail(job["id"],f"{type(exc).__name__}: audio generation failed; see local worker logs.")
    @asynccontextmanager
    async def lifespan(app):
        stop.clear()
        if run_worker:
            store.recover()
            thread=threading.Thread(target=worker,name="ten-worker",daemon=True);thread.start()
        yield
        stop.set()
        if run_worker: thread.join(timeout=5)
    app=FastAPI(title="TEN Audio Worker",version="0.5.0",lifespan=lifespan)
    app.state.store=store
    def auth(x_ten_token: str|None=Header(default=None)):
        import hmac
        token=os.getenv("TEN_API_TOKEN")
        if token and not hmac.compare_digest(x_ten_token or "",token):
            raise HTTPException(401,"Invalid worker token")
    def row(jid):
        j=store.get(jid)
        if not j:raise HTTPException(404,"Job not found")
        return j
    def public(j):
        return {k:j[k] for k in ("id","status","progress","error")} | {"result":json.loads(j["result"]) if j["result"] else None}
    @app.get("/api/v1/health",dependencies=[Depends(auth)])
    def health():
        return {"status":"ok","mode":"local_voxcpm2","runtime":diagnostics()}
    @app.get("/api/v1/languages",dependencies=[Depends(auth)])
    def languages():
        return {"candidate_locales":sorted({v["locale"] for v in VOICE_BANK}),
                "production_approved":[], "note":"Candidate locales; accents are not yet validated"}
    @app.get("/api/v1/voices",dependencies=[Depends(auth)])
    def voices():
        blocked=excluded_voices(data)
        return {"voices":[v|{"provider":"voxcpm2","approval":"candidate","excluded_from_new_casting":v["id"] in blocked} for v in VOICE_BANK]}
    @app.post("/api/v1/analyse",dependencies=[Depends(auth)])
    def plan(req:Request):
        existing=store.get(store.job_id(req))
        if existing:return Plan.model_validate_json(existing["plan"])
        try:return analyse(req,store.recent_voices(),excluded=excluded_voices(data))
        except ValueError as exc:raise HTTPException(422,str(exc))
    @app.post("/api/v1/jobs",status_code=202,dependencies=[Depends(auth)])
    def submit(req:Request):
        existing=store.get(store.job_id(req))
        if existing:return public(existing)
        return public(store.enqueue(req,plan(req)))
    @app.get("/api/v1/jobs/{jid}",dependencies=[Depends(auth)])
    def status(jid:str):return public(row(jid))
    @app.post("/api/v1/jobs/{jid}/cancel",dependencies=[Depends(auth)])
    def cancel(jid:str):
        row(jid)
        if not store.cancel(jid):raise HTTPException(409,"Only queued jobs can be cancelled in this release")
        return public(row(jid))
    @app.get("/api/v1/jobs/{jid}/result",dependencies=[Depends(auth)])
    def result(jid:str):
        j=row(jid)
        if j["status"]!="completed": raise HTTPException(409,"Job not complete")
        return json.loads(j["result"])
    @app.get("/api/v1/jobs/{jid}/audio",dependencies=[Depends(auth)])
    def get_audio(jid:str):
        j=row(jid)
        if j["status"]!="completed":raise HTTPException(409,"Job not complete")
        p=data/"jobs"/j["id"]/"audio.mp3"
        if not p.is_file():raise HTTPException(404,"Audio missing from local storage")
        return FileResponse(p,media_type="audio/mpeg",filename="ten-audio.mp3")
    return app

app=create_app()
