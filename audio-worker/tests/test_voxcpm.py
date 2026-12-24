import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
from ten_audio.runtime import resolve_device
from ten_audio.providers import VoxCPMProvider
from ten_audio.casting import analyse, VOICE_BANK
from ten_audio.models import Request
from ten_audio.audio import split_text, inspect_wav

def torch_fixture(cuda=False,mps=False):
    return SimpleNamespace(cuda=SimpleNamespace(is_available=lambda:cuda),
                           backends=SimpleNamespace(mps=SimpleNamespace(is_available=lambda:mps)))

class TestDevice(unittest.TestCase):
    def test_mps(self): self.assertEqual(resolve_device("auto",torch_fixture(mps=True)),"mps")
    def test_cpu(self): self.assertEqual(resolve_device("auto",torch_fixture()),"cpu")
    def test_cuda(self): self.assertEqual(resolve_device("auto",torch_fixture(cuda=True)),"cuda")
    def test_explicit_cpu(self): self.assertEqual(resolve_device("cpu",torch_fixture(mps=True)),"cpu")
    def test_unavailable_mps(self):
        with self.assertRaises(RuntimeError):resolve_device("mps",torch_fixture())
    def test_invalid(self):
        with self.assertRaises(ValueError):resolve_device("invalid",torch_fixture())

class FakeModel:
    # Unit-test fixture only; production adapter never substitutes synthetic tones.
    tts_model=SimpleNamespace(sample_rate=48000)
    def __init__(self):self.calls=[]
    def generate(self, **kw):
        self.calls.append(kw)
        return np.sin(np.arange(4800,dtype=np.float32)*.1)*.1

class TestAdapter(unittest.TestCase):
    def test_reference_reused_with_direction(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d);m=FakeModel();provider=VoxCPMProvider(p/"refs",model_factory=lambda:m)
            voice=VOICE_BANK[0]
            provider.synthesize("First.",voice["id"],voice["lang_code"],1,p/"a.wav",direction="sober")
            provider.synthesize("Second.",voice["id"],voice["lang_code"],1,p/"b.wav",direction="warm")
            self.assertEqual(len(m.calls),3)
            self.assertNotIn("reference_wav_path",m.calls[0])
            self.assertEqual(m.calls[1]["reference_wav_path"],m.calls[2]["reference_wav_path"])
            self.assertIn("sober",m.calls[1]["text"])
            self.assertIn("First.",m.calls[1]["text"])
            self.assertEqual(inspect_wav(p/"a.wav")["sample_rate"],48000)
            provider.close()
    def test_invalid_output_fails(self):
        with tempfile.TemporaryDirectory() as d:
            m=FakeModel();m.generate=lambda **kw:np.zeros(100)
            p=VoxCPMProvider(d,model_factory=lambda:m)
            with self.assertRaises(RuntimeError):p.reference(VOICE_BANK[0])
    def test_language_guard(self):
        with tempfile.TemporaryDirectory() as d:
            p=VoxCPMProvider(d,model_factory=FakeModel)
            with self.assertRaises(ValueError):p.synthesize("Test",VOICE_BANK[0]["id"],"xx",1,Path(d)/"x.wav")
    def test_chunks_preserve_non_whitespace(self):
        s="A long article about decisions. "*50+"नमस्ते। "*100
        chunks=split_text(s)
        self.assertTrue(all(len(c)<=360 for c in chunks))
        self.assertEqual("".join("".join(chunks).split()),"".join(s.split()))

class TestLocale(unittest.TestCase):
    def request(self,**kw):
        opts={"article_id":"test","title":"Market uncertainty","library":"brief","script":"The market is uncertain.","language":"en"}
        opts.update(kw);return Request(**opts)
    def test_default_and_locale_hint(self):
        self.assertEqual(analyse(self.request()).resolved_locale,"en-US")
        self.assertEqual(analyse(self.request(locale_hint="en-IN")).resolved_locale,"en-IN")
    def test_conflict(self):
        with self.assertRaises(ValueError):analyse(self.request(language="hi",locale_hint="en-IN"))
    def test_six_voices(self):
        req=self.request(language="en-IN",script="\n".join(f"Speaker {i}: Speech." for i in range(6)),library="room")
        plan=analyse(req)
        self.assertEqual(len({c.voice_id for c in plan.cast}),6)
        self.assertEqual({c.locale for c in plan.cast},{"en-IN"})
    def test_technical_sober_direction(self):
        plan=analyse(self.request(script="Semiconductor earnings fell due to a crisis."))
        self.assertIn("technical",plan.direction);self.assertIn("sober",plan.direction)
