#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
export PYTHONNOUSERSITE=1 PIP_NO_INDEX=1 PIP_DISABLE_PIP_VERSION_CHECK=1 HF_HUB_OFFLINE=1
if [ ! -x /usr/bin/python3.12 ] || [ "$(uname -m)" != x86_64 ]; then
  echo "This bundle requires Ubuntu 24.04 x86-64 with Python 3.12." >&2
  exit 1
fi
if [ ! -f dist/index.html ]; then echo "Extract the complete DT4H folder first." >&2; exit 1; fi
if [ -d wheels ]; then
  envdir=".local-env"
  if [ ! -x "$envdir/bin/python" ] || ! cmp -s wheels/SHA256SUMS "$envdir/installed"; then
    echo "Preparing DT4H offline. This may take a few minutes."
    (cd wheels && sha256sum --quiet -c SHA256SUMS)
    /usr/bin/python3.12 -m venv --without-pip "$envdir"
    installer=(wheels/pip-*.whl)
    PYTHONPATH="${installer[0]}" "$envdir/bin/python" -m pip install --quiet --no-index --no-compile --no-cache-dir --no-deps wheels/*.whl
    "$envdir/bin/python" -m pip check
    "$envdir/bin/python" -c 'from app import create_app'
    cp wheels/SHA256SUMS "$envdir/installed"
  fi
elif [ -x .py/bin/python ]; then
  envdir=.py
else
  echo "Use the offline ZIP or follow README.md to install the development environment." >&2
  exit 1
fi
echo "DT4H · Synthetic data only. Open http://127.0.0.1:${REVIEW_PORT:-5050} when ready. Stop with Ctrl+C."
exec "$envdir/bin/python" app.py --demo
