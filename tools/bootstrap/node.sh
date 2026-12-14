#!/bin/sh
# Downloads a portable Node.js (the current LTS line) into .local/node, checks it against the
# official checksums, and unpacks it. No admin rights; nothing is installed outside this folder.
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
LOCAL="$ROOT/.local"
case "$(uname -s)" in
  Darwin) OS=darwin ;;
  Linux) OS=linux ;;
  *) echo "Unsupported system: $(uname -s)"; exit 1 ;;
esac
case "$(uname -m)" in
  arm64 | aarch64) ARCH=arm64 ;;
  x86_64 | amd64) ARCH=x64 ;;
  *) echo "Unsupported processor: $(uname -m)"; exit 1 ;;
esac
BASE=https://nodejs.org/dist/latest-v24.x
LINE=$(curl -fsSL "$BASE/SHASUMS256.txt" | grep "node-v[0-9.]*-$OS-$ARCH.tar.gz\$" | head -n 1)
[ -n "$LINE" ] || { echo "No $OS $ARCH build found in $BASE"; exit 1; }
HASH=$(echo "$LINE" | awk '{print $1}')
NAME=$(echo "$LINE" | awk '{print $2}')
mkdir -p "$LOCAL/download"
echo "Downloading $NAME ..."
curl -fSL --progress-bar "$BASE/$NAME" -o "$LOCAL/download/$NAME"
if command -v shasum >/dev/null 2>&1; then
  GOT=$(shasum -a 256 "$LOCAL/download/$NAME" | awk '{print $1}')
else
  GOT=$(sha256sum "$LOCAL/download/$NAME" | awk '{print $1}')
fi
if [ "$GOT" != "$HASH" ]; then
  rm -f "$LOCAL/download/$NAME"
  echo "The download of $NAME does not match its checksum."
  exit 1
fi
tar -xzf "$LOCAL/download/$NAME" -C "$LOCAL/download"
rm -rf "$LOCAL/node"
mv "$LOCAL/download/${NAME%.tar.gz}" "$LOCAL/node"
rm -f "$LOCAL/download/$NAME"
echo "Node.js is ready in .local/node"
