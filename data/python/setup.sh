#!/usr/bin/env bash
# Sets up CAMeL Tools for the dictionary importer: a virtualenv in data/.venv and the
# calima-msa-r13 morphology database plus its MLE disambiguator in data/raw/camel.
# The morphology data is GPL v2 (derived from Aramorph / LDC); see docs/data-licences.md.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
data="$(cd "$here/.." && pwd)"
venv="$data/.venv"
python="${PYTHON:-python3}"
if [ ! -x "$venv/bin/python" ]; then "$python" -m venv "$venv"; fi
"$venv/bin/pip" install -q --disable-pip-version-check --no-deps -r "$here/requirements.txt"
export CAMELTOOLS_DATA="$data/raw/camel"
mkdir -p "$CAMELTOOLS_DATA"
if [ ! -f "$CAMELTOOLS_DATA/data/disambig_mle/calima-msa-r13/model.json" ]; then
  "$venv/bin/camel_data" -i disambig-mle-calima-msa-r13
fi
echo "CAMeL Tools ready: $venv/bin/python, data in $CAMELTOOLS_DATA"
