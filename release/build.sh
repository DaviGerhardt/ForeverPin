#!/usr/bin/env bash
# Monta out/ForeverPin-vX.Y.Z.zip (pasta ForeverPin + instalador).
set -euo pipefail
cd "$(dirname "$0")/.."

ver=$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' extension/CSXS/manifest.xml | head -1)
ext=$(sed -n 's/.*<Extension Id="com.revmpt.foreverpin.panel" Version="\([^"]*\)".*/\1/p' extension/CSXS/manifest.xml | head -1)
notes_ver=$(python3 -c 'import json;print(json.load(open("latest.json"))["version"])')
[ -n "$ver" ] || { echo "versao nao encontrada no manifest"; exit 1; }
[ "$ver" = "$ext" ] || { echo "manifest: ExtensionBundleVersion ($ver) != Extension Version ($ext)"; exit 1; }
[ "$ver" = "$notes_ver" ] || { echo "latest.json ($notes_ver) != manifest ($ver)"; exit 1; }

rm -rf out && mkdir -p out/pkg/ForeverPin
cp -r extension/. out/pkg/ForeverPin/
for f in Instalar.bat Desinstalar.bat LEIA-ME.txt; do
  sed 's/\r$//; s/$/\r/' "release/$f" > "out/pkg/$f"   # Windows precisa de CRLF
done
(cd out/pkg && zip -qr -X "../ForeverPin-v$ver.zip" .)
echo "out/ForeverPin-v$ver.zip"
echo "version=$ver" >> "${GITHUB_OUTPUT:-/dev/null}"
