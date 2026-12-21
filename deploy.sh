#!/usr/bin/env bash
# Build Temple8 WASM + Standalone PWA and deploy to S3 + CloudFront (temple8.cognotik.com).
set -euo pipefail

export AWS_PAGER=""
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

BUCKET="${S3_BUCKET:-${BUCKET:-temple8.cognotik.com}}"
DISTRIBUTION_ID="${CLOUDFRONT_DISTRIBUTION_ID:-${DISTRIBUTION_ID:-}}"
RUN_INFRA=0

for arg in "$@"; do
  case "$arg" in
    --no-recurse) ;; # leaf repo; accepted for uniform invocation
    --infra) RUN_INFRA=1 ;;
    -h|--help) echo "Usage: ./deploy.sh [--no-recurse] [--infra]"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\n==> %s\n' "$*"; }
die() { echo "ERROR: $*" >&2; exit 1; }

if [[ "${SKIP_CHECK:-0}" != "1" ]]; then
  log "Running quality gate (scripts/check.mjs)"
  node scripts/check.mjs || die "Quality gate failed"
fi

log "Building temple8.wasm (wasm32-unknown-unknown release)"
cargo build --release --target wasm32-unknown-unknown -p temple8-wasm
cp target/wasm32-unknown-unknown/release/temple8_wasm.wasm public/temple8.wasm

log "Building standalone PWA bundle (dist/)"
npm run build

if [[ "$RUN_INFRA" == "1" ]]; then
  log "Applying Terraform for ${BUCKET}"
  (cd terraform && terraform init -input=false && terraform apply -input=false -auto-approve)
fi

log "Syncing dist/ to s3://${BUCKET}/"
aws s3 cp dist/temple8.wasm "s3://${BUCKET}/temple8.wasm" \
  --content-type "application/wasm" \
  --cache-control "no-cache"
aws s3 sync dist/ "s3://${BUCKET}/" --delete --exclude "temple8.wasm"

if [[ -z "$DISTRIBUTION_ID" && -d terraform ]]; then
  DISTRIBUTION_ID="$(cd terraform && terraform output -raw cloudfront_distribution_id 2>/dev/null || true)"
fi
if [[ -n "$DISTRIBUTION_ID" ]]; then
  log "Invalidating CloudFront distribution ${DISTRIBUTION_ID}"
  aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*" >/dev/null
fi

log "Deployed Temple8 to https://${BUCKET}/"
