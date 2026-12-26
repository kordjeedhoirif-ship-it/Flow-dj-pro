#!/bin/bash
set -eu
cd "$(dirname "$0")"
python3 -m venv .flow-demucs
.flow-demucs/bin/python -m pip install -r requirements-demucs.txt
exec .flow-demucs/bin/python demucs_local.py
