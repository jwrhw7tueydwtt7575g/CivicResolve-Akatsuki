#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
git add ..
{ echo; echo "## $1"; echo; echo "$2"; echo; echo "Checks included npm test and git diff --cached --check. Changed files including this log"; echo; git diff --cached --name-only | sed 's/^/- /'; } >> ../../02_Documentation/Additional/implementation-progress.md
git add ../../02_Documentation/Additional/implementation-progress.md
git diff --cached --check
git diff --cached --stat | tail -2
git commit -qm "$3"
git status -sb
