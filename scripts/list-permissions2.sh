#!/usr/bin/env bash

ENV_FILE="$PWD/.env"
[ -f "$ENV_FILE" ] && source "$ENV_FILE"

set -Eeuo pipefail

ROOT="$PWD"
WATCH_DIRS="${NYNO_WATCH_DIRS:-$ROOT/backend/extensions,$ROOT/my-extensions}"

declare -A PERM_TO_EXTS

IFS=',' read -ra DIR_LIST <<< "$WATCH_DIRS"

for raw_dir in "${DIR_LIST[@]}"; do
    # Trim whitespace
    watch_dir="${raw_dir#"${raw_dir%%[![:space:]]*}"}"
    watch_dir="${watch_dir%"${watch_dir##*[![:space:]]}"}"
    [ -d "$watch_dir" ] || continue

    for ext_path in "$watch_dir"/*/; do
        [ -d "$ext_path" ] || continue
        ext_name="$(basename "${ext_path%/}")"
        perm_file="${ext_path}permissions.txt"

        if [ -f "$perm_file" ]; then
            while IFS= read -r perm || [ -n "$perm" ]; do
                [ -z "$perm" ] && continue
                PERM_TO_EXTS["$perm"]+="${PERM_TO_EXTS["$perm"]:+,}$ext_name"
            done < "$perm_file"
        else
            PERM_TO_EXTS["none"]+="${PERM_TO_EXTS["none"]:+,}$ext_name"
        fi
    done
done

# Print sorted: permission: ext1, ext2, ext3
for perm in $(printf '%s\n' "${!PERM_TO_EXTS[@]}" | sort); do
    exts="${PERM_TO_EXTS[$perm]}"
    sorted_exts="$(printf '%s' "$exts" | tr ',' '\n' | sort -u | paste -sd, -)"
    printf '%s: %s\n' "$perm" "$sorted_exts"
done
