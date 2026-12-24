#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
exec .venv/bin/python -m uvicorn ten_audio.main:app --host 127.0.0.1 --port 8768
