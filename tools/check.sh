#!/usr/bin/env bash
# check.mjs, one at a time with the previews.
exec flock /tmp/sudarsan-preview.lock timeout 280 node "$(dirname "$0")/check.mjs" "$@"
