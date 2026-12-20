#!/bin/sh
set -eu

REPO="${REPHRASE_REPO:-indrazm/rephrase}"
INSTALL_DIR="${REPHRASE_INSTALL_DIR:-$HOME/.local/bin}"
DATA_DIR="${REPHRASE_DATA_DIR:-$HOME/.local/share/rephrase}"

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "error: required command '$1' not found" >&2
    exit 1
  fi
}

need_cmd curl
need_cmd uname

OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
case "$OS" in
  darwin) OS="darwin" ;;
  linux) OS="linux" ;;
  *)
    echo "error: unsupported OS '$OS' (expected darwin or linux)" >&2
    exit 1
    ;;
esac

ARCH="$(uname -m)"
case "$ARCH" in
  arm64|aarch64) ARCH="arm64" ;;
  x86_64|amd64) ARCH="x64" ;;
  *)
    echo "error: unsupported architecture '$ARCH' (expected arm64 or x64)" >&2
    exit 1
    ;;
esac

ASSET="rephrase-${OS}-${ARCH}"

if [ -n "${REPHRASE_VERSION:-}" ]; then
  TAG="$REPHRASE_VERSION"
  case "$TAG" in
    v*) ;;
    *) TAG="v${TAG}" ;;
  esac
else
  TAG="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" \
    | sed -n 's/.*"tag_name":[[:space:]]*"\([^"]*\)".*/\1/p' \
    | head -n 1)"
  if [ -z "$TAG" ]; then
    echo "error: could not determine latest release tag for ${REPO}" >&2
    exit 1
  fi
fi

BASE_URL="https://github.com/${REPO}/releases/download/${TAG}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "Downloading ${ASSET} (${TAG})..."
curl -fsSL "${BASE_URL}/${ASSET}" -o "${TMP_DIR}/${ASSET}"

if curl -fsSL "${BASE_URL}/checksums.txt" -o "${TMP_DIR}/checksums.txt" 2>/dev/null; then
  EXPECTED="$(grep " ${ASSET}\$" "${TMP_DIR}/checksums.txt" | awk '{print $1}' | head -n 1 || true)"
  if [ -n "$EXPECTED" ]; then
    if command -v sha256sum >/dev/null 2>&1; then
      ACTUAL="$(sha256sum "${TMP_DIR}/${ASSET}" | awk '{print $1}')"
    elif command -v shasum >/dev/null 2>&1; then
      ACTUAL="$(shasum -a 256 "${TMP_DIR}/${ASSET}" | awk '{print $1}')"
    else
      ACTUAL=""
    fi
    if [ -n "$ACTUAL" ] && [ "$ACTUAL" != "$EXPECTED" ]; then
      echo "error: checksum mismatch for ${ASSET}" >&2
      exit 1
    fi
  fi
fi

mkdir -p "$INSTALL_DIR"
chmod +x "${TMP_DIR}/${ASSET}"
mv "${TMP_DIR}/${ASSET}" "${INSTALL_DIR}/rephrase"

mkdir -p "${DATA_DIR}/lua"
if curl -fsSL "${BASE_URL}/rephrase.lua" -o "${TMP_DIR}/rephrase.lua" 2>/dev/null; then
  mv "${TMP_DIR}/rephrase.lua" "${DATA_DIR}/lua/rephrase.lua"
fi

echo "Installed rephrase ${TAG} to ${INSTALL_DIR}/rephrase"

case ":${PATH}:" in
  *":${INSTALL_DIR}:"*) ;;
  *)
    echo ""
    echo "Add ${INSTALL_DIR} to your PATH:"
    echo "  export PATH=\"${INSTALL_DIR}:\$PATH\""
    ;;
esac

echo ""
echo "Run 'rephrase' to start the interactive setup wizard."
