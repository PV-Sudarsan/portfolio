#!/usr/bin/env bash
# preview.mjs, one at a time: two software renderers at once would starve this machine.
exec flock /tmp/sudarsan-preview.lock nice -n 5 timeout 170 node "$(dirname "$0")/preview.mjs" "$@"
