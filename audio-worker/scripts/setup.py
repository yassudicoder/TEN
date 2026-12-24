"""Portable setup entrypoint (run with uv run --python 3.12 or system Python 3.12)."""
import argparse
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--api-only",action="store_true",help="Install API and tests without speech dependencies")
    p.add_argument("--cpu-only",action="store_true",help="On Windows/Linux install CPU PyTorch (default)")
    args=p.parse_args()
    root=Path(__file__).resolve().parent.parent
    os.chdir(root)
    if sys.version_info[:2] != (3,12):
        raise SystemExit("Use Python 3.12 for setup: uv run --python 3.12 scripts/setup.py")
    uv=shutil.which("uv")
    if not uv:
        raise SystemExit("Install uv first: https://docs.astral.sh/uv/getting-started/installation/")
    def run(*cmd): subprocess.run(cmd,check=True)
    exe=root/".venv"/("Scripts/python.exe" if os.name=="nt" else "bin/python")
    if not exe.exists(): run(uv,"venv","--python","3.12",str(root/".venv"))
    pip=[uv,"pip","install","--python",str(exe)]
    run(*pip,"-r","requirements.txt")
    if not args.api_only:
        if platform.system()!="Darwin":
            run(*pip,"torch","torchaudio","--index-url","https://download.pytorch.org/whl/cpu")
        else:
            run(*pip,"torch","torchaudio")
        run(*pip,"-r","requirements-tts.txt")
    run(uv,"pip","check","--python",str(exe))
    run(str(exe),"-m","scripts.doctor")
    if not shutil.which("ffmpeg"): print("Install FFmpeg and make it available on PATH before rendering.")
    print("Setup complete. Run the tests, then perform the real speech smoke test.")

if __name__=="__main__":main()
