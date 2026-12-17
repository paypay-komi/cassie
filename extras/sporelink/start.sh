#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
LOGDIR="$ROOT/logs"
PIDFILE="$ROOT/sporelink.pid"
LOGFILE="$LOGDIR/sporelink.log"

mkdir -p "$LOGDIR"

if [[ -f "$PIDFILE" ]]; then
	pid="$(cat "$PIDFILE" 2>/dev/null || true)"
	if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then
		echo "sporelink already running (pid $pid)"
		exit 0
	fi
	rm -f "$PIDFILE"
fi

if [[ ! -d "$ROOT/node_modules/discord.js" ]]; then
	echo "discord.js is not installed. run: npm install" >&2
	exit 1
fi

cd "$ROOT"
# env is loaded by the process from the dedicated env file; do not source it here
nohup node index.js >>"$LOGFILE" 2>&1 &
echo $! > "$PIDFILE"
echo "sporelink started (pid $(cat "$PIDFILE"))"
