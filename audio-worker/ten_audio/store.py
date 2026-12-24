import sqlite3,json,hashlib,time
from contextlib import contextmanager
from pathlib import Path
from .models import Request, Plan

class Store:
    def __init__(self,path:Path):
        self.path=path
        path.parent.mkdir(parents=True,exist_ok=True)
        with self.connect() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS jobs(
               id TEXT PRIMARY KEY, request TEXT NOT NULL, plan TEXT NOT NULL,
               status TEXT NOT NULL, progress INTEGER NOT NULL, result TEXT,
               error TEXT, created REAL NOT NULL)""")
    @contextmanager
    def connect(self):
        c=sqlite3.connect(self.path,timeout=30)
        try:
            c.row_factory=sqlite3.Row
            with c:
                yield c
        finally:
            c.close()
    @staticmethod
    def job_id(req):
        return hashlib.sha256(("v0.2.0|"+req.model_dump_json()).encode()).hexdigest()[:32]
    def enqueue(self,req:Request,plan:Plan):
        jid=self.job_id(req)
        with self.connect() as db:
            db.execute("INSERT OR IGNORE INTO jobs VALUES(?,?,?,?,?,?,?,?)",
                       (jid,req.model_dump_json(),plan.model_dump_json(),"queued",0,None,None,time.time()))
        return self.get(jid)
    def get(self,jid):
        with self.connect() as db: row=db.execute("SELECT * FROM jobs WHERE id=?",(jid,)).fetchone()
        return dict(row) if row else None
    def recent_voices(self):
        with self.connect() as db:
            rows=db.execute("SELECT plan FROM jobs WHERE status IN ('queued','running','completed') ORDER BY created DESC LIMIT 3").fetchall()
        return [c["voice_id"] for r in rows for c in json.loads(r["plan"])["cast"]]
    def recover(self):
        with self.connect() as db: db.execute("UPDATE jobs SET status='failed',error='Interrupted by worker restart; submit a new revision to retry.' WHERE status='running'")
    def claim(self):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row=db.execute("SELECT * FROM jobs WHERE status='queued' ORDER BY created LIMIT 1").fetchone()
            if not row:return None
            db.execute("UPDATE jobs SET status='running',progress=5 WHERE id=?",(row["id"],))
            return dict(row)
    def progress(self,jid,p):
        with self.connect() as db:db.execute("UPDATE jobs SET progress=? WHERE id=? AND status='running'",(p,jid))
    def complete(self,jid,result):
        with self.connect() as db:db.execute("UPDATE jobs SET status='completed',progress=100,result=? WHERE id=?",(json.dumps(result),jid))
    def fail(self,jid,error):
        with self.connect() as db: db.execute("UPDATE jobs SET status='failed',error=? WHERE id=?",(error[:1500],jid))
    def cancel(self,jid):
        with self.connect() as db:
            c=db.execute("UPDATE jobs SET status='cancelled' WHERE id=? AND status='queued'",(jid,))
            return c.rowcount==1
