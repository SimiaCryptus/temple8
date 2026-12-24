#!/usr/bin/env bash
set -euo pipefail

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-recurse) shift ;;
    -h|--help)
      echo "Usage: ./fixup.sh [--no-recurse]"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

cargo clippy --workspace --all-targets --fix --allow-dirty --allow-staged
cargo fmt --all
