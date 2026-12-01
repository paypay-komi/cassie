#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PIDFILE="$ROOT/sporelink.pid"

if [[ ! -f "$PIDFILE" ]]; then
	echo "sporelink is not running"
	exit 0
fi

pid="$(cat "$PIDFILE" 2>/dev/null || true)"
if [[ -z "${pid:-}" ]] || ! kill -0 "$pid" 2>/dev/null; then
	rm -f "$PIDFILE"
	echo "sporelink is not running"
	exit 0
fi

kill "$pid" 2>/dev/null || true
for _ in 1 2 3 4 5 6 7 8 9 10; do
	if ! kill -0 "$pid" 2>/dev/null; then
		rm -f "$PIDFILE"
		echo "sporelink stopped"
		exit 0
	fi
	sleep 1
done

kill -9 "$pid" 2>/dev/null || true
rm -f "$PIDFILE"
echo "sporelink stopped"
