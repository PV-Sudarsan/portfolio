#!/usr/bin/env bash
# page.mjs, one at a time with the other previews. The flat page (it draws no 3D) has a queue of its own.
lock=/tmp/sudarsan-flat.lock
[[ " $* " == *" --view 3d "* ]] && lock=/tmp/sudarsan-preview.lock
exec flock "$lock" nice -n 5 timeout 170 node "$(dirname "$0")/page.mjs" "$@"
