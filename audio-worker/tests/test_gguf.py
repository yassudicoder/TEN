import hashlib
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from ten_audio.casting import VOICE_BY_ID
from ten_audio.gguf_provider import GGUFProvider
from ten_audio.providers import VoxCPMProvider, create_provider
from ten_audio.runtime import MODEL_ID, GGUFConfig, gguf_config, select_backend
from ten_audio.audio import inspect_wav

class TestGGUF(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.cli = self.root / "build/bin/voxcpm2-cli"
        self.cli.parent.mkdir(parents=True)
        self.cli.write_text("fixture only")
        self.cli.chmod(0o755)
        self.base = self.root / "models/voxcpm2/VoxCPM2-BaseLM-Q8_0.gguf"
        self.base.parent.mkdir(parents=True)
        self.base.write_bytes(b"fixture")
        self.acoustic = self.base.with_name("VoxCPM2-Acoustic-F16.gguf")
        self.acoustic.write_bytes(b"fixture")
        self.cfg = GGUFConfig(self.cli, self.base, self.acoustic, "cpu", 30)
        self.profile = VOICE_BY_ID["en-in-host"]
        self.calls = []
        self.env = patch.dict(os.environ, {}, clear=True)
        self.env.start(); self.addCleanup(self.env.stop)

    def fake_run(self, args, **kwargs):
        self.calls.append((args, kwargs))
        out = args[args.index("-o") + 1]
        VoxCPMProvider.write_wav(out, np.sin(np.arange(4800) * .1) * .1, 48000)
        return subprocess.CompletedProcess(args, 0, stdout=b"success", stderr=b"")

    def provider(self):
        return GGUFProvider(self.root / "refs", config=self.cfg)

    def legacy(self):
        digest = hashlib.sha256(json.dumps([self.profile, MODEL_ID, 10, "voxcpm-2.0.3"],
                                  sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
        path = self.root / "refs" / f"{self.profile['id']}-{digest}.wav"
        VoxCPMProvider.write_wav(path, np.sin(np.arange(4800)*.1)*.1, 48000)
        return path

    def test_exact_old_reference_reused(self):
        ref = self.legacy()
        self.assertEqual(ref.name, "en-in-host-3a42fb6e62b18850.wav")
        p = self.provider()
        with patch("ten_audio.gguf_provider.subprocess.run", side_effect=self.fake_run):
            p.synthesize("First sentence.", self.profile["id"], self.profile["lang_code"], 1, self.root/"one.wav")
            p.synthesize("Second sentence.", self.profile["id"], self.profile["lang_code"], 1, self.root/"two.wav")
        self.assertEqual(len(self.calls), 2)
        for args, kw in self.calls:
            self.assertEqual(args[args.index("-r")+1], str(ref))
            self.assertIn("--cpu", args)
            self.assertEqual(args[-2:], [str(self.base), str(self.acoustic)])
            self.assertEqual(kw["timeout"], 30)
            self.assertTrue(kw["check"])
            self.assertNotIn("shell", kw)
        self.assertEqual(inspect_wav(self.root/"one.wav")["sample_rate"],48000)

    def test_new_reference_generated_once(self):
        p = self.provider()
        with patch("ten_audio.gguf_provider.subprocess.run", side_effect=self.fake_run):
            first = p.reference(self.profile)
            self.assertEqual(p.reference(self.profile), first)
        self.assertIn("-gguf-", first.name)
        self.assertEqual(len(self.calls),1)
        self.assertNotIn("-r",self.calls[0][0])
        self.assertTrue(self.calls[0][0][self.calls[0][0].index("-t")+1].startswith("("))

    def test_failed_cli_no_publish(self):
        p = self.provider()
        with patch("ten_audio.gguf_provider.subprocess.run",side_effect=subprocess.CalledProcessError(1,["fixture"],stderr=b"test error")):
            with self.assertRaises(RuntimeError): p._generate("hello",self.root/"fail.wav")
        self.assertFalse((self.root/"fail.wav").exists())

    def test_timeout_no_publish(self):
        p = self.provider()
        with patch("ten_audio.gguf_provider.subprocess.run",side_effect=subprocess.TimeoutExpired(["fixture"],30)):
            with self.assertRaisesRegex(RuntimeError,"exceeded"): p._generate("hello",self.root/"fail.wav")
        self.assertFalse((self.root/"fail.wav").exists())

    def test_language_mismatch(self):
        with self.assertRaises(ValueError): self.provider().synthesize("hello",self.profile["id"],"xx",1,self.root/"a.wav")

    def test_auto_prefers_valid_gguf(self):
        with patch("ten_audio.runtime.gguf_config",return_value=self.cfg):
            self.assertEqual(select_backend(),"gguf")
        with patch.dict(os.environ,{"TEN_GGUF_ROOT":str(self.root),"TEN_GGUF_CLI":str(self.cli)}):
            self.assertIsInstance(create_provider(self.root/"refs"),GGUFProvider)
            self.assertIsInstance(create_provider(self.root/"refs",backend="pytorch"),VoxCPMProvider)

    def test_auto_missing_defaults_to_pytorch(self):
        self.acoustic.unlink()
        with patch("ten_audio.runtime.gguf_config",return_value=self.cfg):
            self.assertEqual(select_backend(),"pytorch")
            with self.assertRaises(RuntimeError): select_backend("gguf")
            with patch.dict(os.environ,{"TEN_GGUF_ROOT":str(self.root)}):
                with self.assertRaises(RuntimeError): select_backend()

    def test_mac_default_gpu_and_windows_default_cpu(self):
        with patch("ten_audio.runtime.platform.system",return_value="Darwin"), patch("ten_audio.runtime.platform.machine",return_value="arm64"):
            self.assertEqual(gguf_config().device,"gpu")
        with patch("ten_audio.runtime.platform.system",return_value="Windows"):
            self.assertEqual(gguf_config().device,"cpu")
            self.assertEqual(gguf_config().cli.name,"voxcpm2-cli.exe")
