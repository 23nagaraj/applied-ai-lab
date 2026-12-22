#!/usr/bin/env bash
# Runs the lab locally with simulated models, checks the answer keys and the API, then stops.
# Leave the server running to click around:  KEEP=1 bash test/run-local.sh  then open http://localhost:3001
cd "$(dirname "$0")/.."
export MOCK_PROVIDERS=1 LAB_KEY=testkey PORT=${PORT:-3001}
node test/lab-keys.mjs || exit 1
node test/dev-server.js > /tmp/lab-dev.log 2>&1 &
PID=$!
sleep 1
node test/lab-test.mjs
STATUS=$?
if [ -z "$KEEP" ]; then kill $PID; else echo "server running on http://localhost:$PORT (pid $PID)"; fi
exit $STATUS
