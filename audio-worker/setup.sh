#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
uv run --no-project --python 3.12 scripts/setup.py "$@"
