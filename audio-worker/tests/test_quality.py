import json
import os
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch
import numpy as np
from fastapi.testclient import TestClient
from ten_audio.quality import AudioQualityError, inspect_wav, require_native_pcm
from ten_audio.gguf_provider import GGUFProvider
from ten_audio.runtime import GGUFConfig
from ten_audio.casting import analyse, VOICE_BANK
from ten_audio.models import Request
from ten_audio.voice_review import excluded_voices, set_excluded
from ten_audio.main import create_app


def write_pcm(path, data, rate=48000):
    with wave.open(str(path),"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(rate)
        w.writeframes(np.asarray(data,dtype="<i2").tobytes())


def voice_pcm():
    return (np.sin(np.arange(48000)*2*np.pi*160/48000)*5000).astype(np.int16)


def impulse_pcm():
    x=voice_pcm();x[10000:10100]=0;x[10050]=24000
    return x


class TestQuality(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name).resolve()

    def test_clean_pcm(self):
        p=self.root/"clean.wav";write_pcm(p,voice_pcm())
        q=require_native_pcm(inspect_wav(p))
        self.assertEqual(q["clipped_samples"],0)
        self.assertEqual(q["impulse_candidates"],0)
        self.assertEqual(q["warnings"],[])

    def test_isolated_impulse(self):
        p=self.root/"impulse.wav";write_pcm(p,impulse_pcm())
        q=inspect_wav(p)
        self.assertGreater(q["impulse_candidates"],0)
        self.assertIn("possible_isolated_clicks",q["warnings"])

    def test_high_band_not_rejected(self):
        p=self.root/"high.wav";write_pcm(p,np.sin(np.arange(48000)*2*np.pi*9000/48000)*13000)
        q=require_native_pcm(inspect_wav(p))
        self.assertGreater(q["high_band_ratio_p95"],.8)
        self.assertEqual(q["impulse_candidates"],0)

    def test_clipped_pcm(self):
        p=self.root/"clip.wav";a=voice_pcm();a[40]=32767;write_pcm(p,a)
        with self.assertRaisesRegex(AudioQualityError,"clipped"):
            require_native_pcm(inspect_wav(p))

    def test_silent_pcm(self):
        p=self.root/"silence.wav";write_pcm(p,np.zeros(3000))
        with self.assertRaises(AudioQualityError) as cm: inspect_wav(p)
        self.assertEqual(cm.exception.code,"silent_pcm")

    def test_truncated_pcm(self):
        p=self.root/"truncated.wav";write_pcm(p,voice_pcm());p.write_bytes(p.read_bytes()[:-400])
        with self.assertRaisesRegex(AudioQualityError,"Truncated"): inspect_wav(p)

    def test_missing_pcm(self):
        with self.assertRaises(AudioQualityError):inspect_wav(self.root/"missing.wav")


class TestQualityRetries(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name).resolve()
        paths=[self.root/name for name in ("cli","base","acoustic")]
        for p in paths:p.write_bytes(b"fixture");p.chmod(0o755)
        self.env=patch.dict(os.environ,{"TEN_QUALITY_RETRIES":"1","TEN_GGUF_SEED":"42","TEN_INFERENCE_STEPS":"10"})
        self.env.start();self.addCleanup(self.env.stop)
        self.provider=GGUFProvider(self.root/"voices",config=GGUFConfig(*paths,"cpu"))
        self.ref=self.root/"reference.wav";write_pcm(self.ref,voice_pcm())
        self.dest=self.root/"out.wav";self.calls=[]

    def fake_generate(self,outputs):
        def run(text,path,reference=None,*,seed=None):
            self.calls.append((text,reference,seed))
            output=outputs[len(self.calls)-1]
            if isinstance(output,Exception):raise output
            write_pcm(path,output)
            return require_native_pcm(inspect_wav(path))
        return run

    def run_gate(self,outputs):
        with patch.object(self.provider,"_generate",side_effect=self.fake_generate(outputs)):
            self.provider._synthesize_checked("text",self.dest,"en-in-host",self.ref)

    def test_clean_no_retry(self):
        self.run_gate([voice_pcm()]);self.assertEqual(len(self.calls),1)
        self.assertEqual(self.provider.quality_summary()["retries_total"],0)
        self.assertTrue(self.dest.is_file())

    def test_retry_same_reference_new_seed(self):
        self.run_gate([impulse_pcm(),voice_pcm()])
        self.assertEqual(self.calls,[("text",self.ref,42),("text",self.ref,43)])
        self.assertEqual(self.provider.quality_summary()["status"],"technical_checks_passed")
        self.assertEqual(self.provider.quality_events[0]["selected_seed"],43)
        event=json.loads(self.provider.quality_ledger.read_text().strip())
        self.assertEqual(event["voice_id"],"en-in-host")
        self.assertNotIn("text",event)
        self.assertEqual(inspect_wav(self.dest)["impulse_candidates"],0)

    def test_hard_pcm_failure_retried(self):
        self.run_gate([AudioQualityError("bad",code="clipped_pcm"),voice_pcm()])
        self.assertEqual(len(self.calls),2)
        self.assertEqual(self.provider.quality_events[0]["attempts"][0]["reason"],"clipped_pcm")

    def test_all_suspect_pending_review(self):
        self.run_gate([impulse_pcm(),impulse_pcm()])
        self.assertEqual(self.provider.quality_summary()["status"],"review_required")
        self.assertEqual(self.provider.quality_events[0]["selected_seed"],42)
        self.assertTrue(self.dest.is_file())

    def test_all_bad_no_output(self):
        err=AudioQualityError("bad")
        with self.assertRaisesRegex(AudioQualityError,"All native PCM"):
            self.run_gate([err,err])
        self.assertFalse(self.dest.exists())
        self.assertEqual(self.provider.quality_events[0]["status"],"failed_pcm")

    def test_engine_error_no_retry(self):
        with self.assertRaisesRegex(RuntimeError,"engine stopped"):
            self.run_gate([RuntimeError("engine stopped")])
        self.assertEqual(len(self.calls),1)
        self.assertEqual(self.provider.quality_events[0]["status"],"engine_error")
        self.assertFalse(self.dest.exists())

    def test_review_offset_only_changes_synthesis_seed(self):
        self.provider.seed_offset=7
        self.run_gate([voice_pcm()])
        self.assertEqual(self.calls[0][2],49)
        self.assertEqual(self.provider.seed,42)
        self.assertEqual(self.calls[0][1],self.ref)

    def test_zero_retries_honoured(self):
        self.provider.max_retries=0
        self.run_gate([impulse_pcm()])
        self.assertEqual(len(self.calls),1)
        self.assertEqual(self.provider.quality_summary()["status"],"review_required")


class TestVoiceReview(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        self.req=Request(article_id="quality-casting",title="Market update",script="Markets are changing.",library="brief",language="en-IN")

    def test_exclusion_and_restore(self):
        selected=analyse(self.req).cast[0].voice_id
        set_excluded(selected,True,self.root)
        p=analyse(self.req,excluded=excluded_voices(self.root))
        self.assertNotEqual(p.cast[0].voice_id,selected)
        self.assertEqual(p.resolved_locale,"en-IN")
        set_excluded(selected,False,self.root)
        self.assertEqual(excluded_voices(self.root),set())

    def test_exhaustion_fails_instead_of_locale_switch(self):
        ids=[v["id"] for v in VOICE_BANK if v["locale"]=="en-IN"]
        with self.assertRaisesRegex(ValueError,"eligible voice profiles"):
            analyse(self.req,excluded=ids)

    def test_api_exclusion_respects_existing_job(self):
        with TestClient(create_app(self.root,run_worker=False)) as client:
            initial=client.post("/api/v1/analyse",json=self.req.model_dump()).json()
            old=initial["cast"][0]["voice_id"]
            job=client.post("/api/v1/jobs",json=self.req.model_dump()).json()
            set_excluded(old,True,self.root)
            repeat=client.post("/api/v1/jobs",json=self.req.model_dump()).json()
            self.assertEqual(job["id"],repeat["id"])
            newer=self.req.model_copy(update={"revision":"2"})
            nextplan=client.post("/api/v1/analyse",json=newer.model_dump()).json()
            self.assertNotEqual(nextplan["cast"][0]["voice_id"],old)
            info=client.get("/api/v1/voices").json()["voices"]
            self.assertTrue(next(v for v in info if v["id"]==old)["excluded_from_new_casting"])

    def test_unknown_profile_refused(self):
        with self.assertRaises(ValueError):set_excluded("unknown",True,self.root)
