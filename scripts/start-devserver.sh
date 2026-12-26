
#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PID_FILE="/tmp/nyno-devserver.pid"

cd "$ROOT"

# Build Rust runner
(
    cd backend/rust-runner
    echo "building rust runner"
    bash build.sh
    echo "building precompiled wasm components"
    cargo run --release --bin precompile-components # for wasmc
)

echo "precompiled-components check"

# Prevent duplicate instances
if [[ -f "$PID_FILE" ]]; then
    OLD_PID="$(cat "$PID_FILE")"
    if kill -0 "$OLD_PID" 2>/dev/null; then
        echo "[DEVSERVER] Already running (PID $OLD_PID)"
        exit 1
    fi
    rm -f "$PID_FILE"
fi

echo $$ > "$PID_FILE"

CHILD_PIDS=()

cleanup() {
    echo "[DEVSERVER] Stopping processes..."

    for pid in "${CHILD_PIDS[@]}"; do
        kill -TERM "$pid" 2>/dev/null || true
    done

    for pid in "${CHILD_PIDS[@]}"; do
        wait "$pid" 2>/dev/null || true
    done

    rm -f "$PID_FILE"

    echo "[DEVSERVER] Stopped."
}

trap cleanup EXIT
trap 'exit 0' INT TERM

export NODE_TLS_REJECT_UNAUTHORIZED=0

echo "[DEVSERVER] Starting processes..."

# max memory available, by default use 60%

if [ -n "${NYNO_MAX_MEMORY:-}" ]; then
  MAX_MEMORY_MB="$NYNO_MAX_MEMORY"
else
  MAX_MEMORY_MB=$(free -m | awk '/^Mem:/ {printf "%d", $2 * 0.6}')
fi


export NODE_OPTIONS="--max-old-space-size=$MAX_MEMORY_MB ${NODE_OPTIONS:-}"

echo "Node.js memory limit: ${MAX_MEMORY_MB} MB"


scripts/jt/bin/jt.js dev-server.js &
CHILD_PIDS+=("$!")

backend/rust-runner/target/release/nyno-wasm-runner &
CHILD_PIDS+=("$!")

backend/python-runner/run.sh &
CHILD_PIDS+=("$!")

echo "[DEVSERVER] Running (PID $$)"

wait

