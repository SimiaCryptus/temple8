#!/bin/sh
set -eu

REPO="${TEMPLE8_REPO:-SimiaCryptus/Temple8}"
INSTALL_DIR="${TEMPLE8_INSTALL_DIR:-${XDG_BIN_HOME:-$HOME/.local/bin}}"
MODE="auto"
SKIP_VERIFY=0
VERSION=""

while [ $# -gt 0 ]; do
  case "$1" in
    --local) MODE="local"; shift ;;
    --remote) MODE="remote"; shift ;;
    --skip-verify) SKIP_VERIFY=1; shift ;;
    --prefix) INSTALL_DIR="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    -h|--help)
      echo "Usage: install.sh [--local|--remote] [--prefix DIR] [--version TAG] [--skip-verify]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

mkdir -p "$INSTALL_DIR"

if [ "$MODE" = "auto" ]; then
  if [ -f "./Cargo.toml" ] && [ -d "./crates/temple8-cli" ] && command -v cargo >/dev/null 2>&1; then
    MODE="local"
  else
    MODE="remote"
  fi
fi

if [ "$MODE" = "local" ]; then
  echo "Building temple8 locally..."
  if command -v npm >/dev/null 2>&1 && [ -f "./package.json" ]; then
    node scripts/build-wasm.mjs
    npm run build:server
    TEMPLE8_DIST_DIR="$(pwd)/dist-server" cargo build --release -p temple8-cli
  else
    cargo build --release -p temple8-cli
  fi
  cp target/release/temple8 "$INSTALL_DIR/temple8"
  chmod +x "$INSTALL_DIR/temple8"
  echo "Installed $INSTALL_DIR/temple8"
  exit 0
fi

OS="$(uname -s)"
ARCH="$(uname -m)"
case "$OS" in
  Linux)
    case "$ARCH" in
      x86_64|amd64) TARGET="x86_64-unknown-linux-gnu" ;;
      aarch64|arm64) TARGET="aarch64-unknown-linux-gnu" ;;
      *) echo "Unsupported Linux arch: $ARCH" >&2; exit 1 ;;
    esac
    EXT="tar.gz"
    ;;
  Darwin)
    if [ "$ARCH" = "x86_64" ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = "1" ]; then
      ARCH="arm64"
    fi
    case "$ARCH" in
      arm64|aarch64) TARGET="aarch64-apple-darwin" ;;
      x86_64) TARGET="x86_64-apple-darwin" ;;
      *) echo "Unsupported macOS arch: $ARCH" >&2; exit 1 ;;
    esac
    EXT="tar.gz"
    ;;
  *)
    echo "Unsupported OS: $OS (download prebuilt zip from GitHub Releases)" >&2
    exit 1
    ;;
esac

if [ -z "$VERSION" ]; then
  VERSION="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | sed -n 's/.*"tag_name": *"\([^"]*\)".*/\1/p' | head -n 1)"
fi
if [ -z "$VERSION" ]; then
  echo "Could not resolve latest release tag for $REPO" >&2
  exit 1
fi

ARCHIVE="temple8-${VERSION}-${TARGET}.${EXT}"
BASE_URL="https://github.com/${REPO}/releases/download/${VERSION}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Downloading ${ARCHIVE}..."
curl -fsSL "${BASE_URL}/${ARCHIVE}" -o "${TMP_DIR}/${ARCHIVE}"

if [ "$SKIP_VERIFY" -eq 0 ]; then
  echo "Verifying SHA256SUMS.txt (fail-closed)..."
  curl -fsSL "${BASE_URL}/SHA256SUMS.txt" -o "${TMP_DIR}/SHA256SUMS.txt"
  EXPECTED="$(grep " ${ARCHIVE}\$" "${TMP_DIR}/SHA256SUMS.txt" | awk '{print $1}' | head -n 1)"
  if [ -z "$EXPECTED" ]; then
    echo "ERROR: ${ARCHIVE} not found in SHA256SUMS.txt" >&2
    exit 1
  fi
  if command -v sha256sum >/dev/null 2>&1; then
    ACTUAL="$(sha256sum "${TMP_DIR}/${ARCHIVE}" | awk '{print $1}')"
  else
    ACTUAL="$(shasum -a 256 "${TMP_DIR}/${ARCHIVE}" | awk '{print $1}')"
  fi
  if [ "$EXPECTED" != "$ACTUAL" ]; then
    echo "ERROR: checksum mismatch for ${ARCHIVE}" >&2
    exit 1
  fi
fi

tar -xzf "${TMP_DIR}/${ARCHIVE}" -C "$TMP_DIR"
cp "${TMP_DIR}/temple8" "${INSTALL_DIR}/temple8"
chmod +x "${INSTALL_DIR}/temple8"
echo "Installed ${INSTALL_DIR}/temple8 (${VERSION})"
