#!/usr/bin/env bash

ENV_FILE="$PWD/.env"
[ -f "$ENV_FILE" ] && source "$ENV_FILE"

set -Eeuo pipefail

ROOT="$PWD"
# Comma-separated list of directories to watch (spaces after commas are OK)
WATCH_DIRS="${NYNO_WATCH_DIRS:-$ROOT/backend/extensions,$ROOT/my-extensions}"

# Split comma-separated string into array
IFS=',' read -ra DIR_LIST <<< "$WATCH_DIRS"

for raw_dir in "${DIR_LIST[@]}"; do
    # Trim leading/trailing whitespace
    watch_dir="${raw_dir#"${raw_dir%%[![:space:]]*}"}"
    watch_dir="${watch_dir%"${watch_dir##*[![:space:]]}"}"

    [ -d "$watch_dir" ] || continue

    for ext_path in "$watch_dir"/*/; do
        [ -d "$ext_path" ] || continue
        ext_name="$(basename "${ext_path%/}")"
        perm_file="${ext_path}permissions.txt"

        printf '%s:\n' "$ext_name"
        if [ -f "$perm_file" ]; then
            sed 's/^/   /' "$perm_file"
        else
            printf '   all\n'
        fi
        printf '\n'
    done
done

