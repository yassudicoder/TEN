import math, os, tempfile, time, unittest, wave, struct, sqlite3
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from ten_audio.models import Request
from ten_audio.casting import analyse
from ten_audio.main import create_app
from ten_audio.audio import inspect_wav
from ten_audio.store import Store

def req(**kw):
    d=dict(article_id="test-id",title="Strategy",library="room",language="en",script="A strategic priority is clear ownership.")
    d.update(kw)
    return Request(**d)

class TestCasting(unittest.TestCase):
    def test_single(self):
        p=analyse(req()); self.assertEqual(p.format,"narration"); self.assertEqual(len(p.cast),1)
    def test_distinct_and_stable(self):
        r=req(script="Host: Welcome to TEN.\nAnalyst: Here is my view.\nLeader: Here is another view.\nAdvisor: One more perspective.\nHost: Thank you.")
        p=analyse(r)
        self.assertEqual(p.format,"dialogue");self.assertEqual(len(set(c.voice_id for c in p.cast)),4)
        self.assertEqual(len(p.turns),5);self.assertEqual(p.cast,analyse(r).cast)
    def test_indian_english_candidate(self):
        p=analyse(req(language="en-IN")); self.assertEqual(p.resolved_locale,"en-IN"); self.assertTrue(p.needs_editor_review)
    def test_arabic_candidate(self):
        self.assertEqual(analyse(req(language="ar",script="مرحبا بكم")).resolved_locale,"ar")
    def test_same_locale(self):
        p=analyse(req(language="en-GB",script="A: Hello there.\nB: Thanks for inviting me."))
        self.assertEqual({c.locale for c in p.cast},{"en-GB"})
    def test_hindi_four_speakers(self):
        p=analyse(req(language="hi",script="A: नमस्ते।\nB: धन्यवाद।\nC: यह स्पष्ट है।\nD: सही है।"))
        self.assertEqual(len(set(c.voice_id for c in p.cast)),4)
    def test_exhaustion(self):
        with self.assertRaises(ValueError):
            analyse(req(language="hi",script="\n".join(f"S{i}: hello" for i in range(7))))
    def test_no_fabricated_conversation(self):
        p=analyse(req(script="An original article, without speaker labels.\nAnother paragraph."))
        self.assertEqual(p.turns[0].text,"An original article, without speaker labels.\nAnother paragraph.")
    def test_explicit_invalid_dialogue(self):
        with self.assertRaises(ValueError): analyse(req(production_mode="dialogue",script="Unlabelled text."))
    def test_rotation(self):
        a=analyse(req())
        b=analyse(req(article_id="different-id"),[a.cast[0].voice_id])
        self.assertNotEqual(a.cast[0].voice_id,b.cast[0].voice_id)
    def test_overrides(self):
        p=analyse(req(production_mode="narration",script="A: Hello.\nB: Hello."))
        self.assertEqual(p.format,"narration")

class TestStore(unittest.TestCase):
    def test_connection_closed_after_transaction(self):
        with tempfile.TemporaryDirectory() as d:
            s=Store(Path(d)/"db.sqlite")
            with s.connect() as db:
                db.execute("SELECT 1")
            with self.assertRaises(sqlite3.ProgrammingError):
                db.execute("SELECT 1")
            with self.assertRaises(RuntimeError):
                with s.connect() as db:
                    db.execute("DELETE FROM jobs")
                    raise RuntimeError("rollback")
            with self.assertRaises(sqlite3.ProgrammingError):
                db.execute("SELECT 1")

    def test_idempotency_and_recovery(self):
        with tempfile.TemporaryDirectory() as d:
            s=Store(Path(d)/"db.sqlite")
            r=req();a=s.enqueue(r,analyse(r));b=s.enqueue(r,analyse(r))
            self.assertEqual(a["id"],b["id"])
            self.assertEqual(s.claim()["id"],a["id"])
            self.assertIsNone(s.claim())
            s.recover();self.assertEqual(s.get(a["id"])["status"],"failed")
    def test_cancel(self):
        with tempfile.TemporaryDirectory() as d:
            s=Store(Path(d)/"db.sqlite")
            r=req();a=s.enqueue(r,analyse(r));self.assertTrue(s.cancel(a["id"]))
            self.assertIsNone(s.claim())

class TestFixtureProvider:
    """Test-only deterministic sine waveform; never used by the production app."""
    name="test_fixture"
    def synthesize(self,text,voice,lang_code,speed,destination,direction=""):
        with wave.open(str(destination),"wb") as w:
            w.setnchannels(1);w.setsampwidth(2);w.setframerate(24000)
            w.writeframes(b"".join(struct.pack("<h",int(4000*math.sin(2*math.pi*440*i/24000))) for i in range(4800)))
    def close(self):pass

class TestAPI(unittest.TestCase):
    def test_health_analyse_idempotence_cancel(self):
        with tempfile.TemporaryDirectory() as d, TestClient(create_app(d,run_worker=False)) as c:
            self.assertEqual(c.get("/api/v1/health").status_code,200)
            self.assertEqual(c.post("/api/v1/analyse",json=req(language="xx").model_dump()).status_code,422)
            a=c.post("/api/v1/jobs",json=req().model_dump());self.assertEqual(a.status_code,202)
            jid=a.json()["id"]
            b=c.post("/api/v1/jobs",json=req().model_dump());self.assertEqual(jid,b.json()["id"])
            self.assertEqual(c.get(f"/api/v1/jobs/{jid}/audio").status_code,409)
            self.assertEqual(c.post(f"/api/v1/jobs/{jid}/cancel").json()["status"],"cancelled")
    def test_auth(self):
        with tempfile.TemporaryDirectory() as d, patch.dict(os.environ,{"TEN_API_TOKEN":"test-secret"}), TestClient(create_app(d,run_worker=False)) as c:
            self.assertEqual(c.get("/api/v1/health").status_code,401)
            self.assertEqual(c.get("/api/v1/health",headers={"X-TEN-Token":"test-secret"}).status_code,200)
    @unittest.skipUnless(__import__("shutil").which("ffmpeg"),"FFmpeg missing")
    def test_end_to_end_fixture(self):
        with tempfile.TemporaryDirectory() as d, TestClient(create_app(d,TestFixtureProvider)) as c:
            a=c.post("/api/v1/jobs",json=req(script="Host: Hello.\nGuest: Thanks.").model_dump()).json()
            jid=a["id"]
            for _ in range(100):
                j=c.get(f"/api/v1/jobs/{jid}").json()
                if j["status"] in ("completed","failed"):break
                time.sleep(.05)
            self.assertEqual(j["status"],"completed",j)
            self.assertEqual(j["result"]["speaker_count"],2)
            self.assertEqual(j["result"]["review_status"],"pending_editor_review")
            audio=c.get(j["result"]["audio_url"])
            self.assertEqual(audio.status_code,200);self.assertEqual(audio.headers["content-type"],"audio/mpeg")
            self.assertGreater(len(audio.content),100)
if __name__=="__main__":unittest.main()
