#!/bin/sh
set -u

if [ ! -f package.json ] || [ ! -f Cargo.lock ]; then
  echo "Uso: docker run --rm -v <ruta-del-repo>:/workspace vaultix-security"
  exit 2
fi

cd /workspace
status=0

echo "==> npm audit (falla con high/critical)"
npm audit --audit-level=high || status=1

echo ""
echo "==> cargo audit"
cargo-audit audit || status=1

echo ""
echo "==> semgrep"
if [ "${SEMGREP_GATE:-0}" = "1" ]; then
  semgrep scan --config p/typescript --config p/javascript --config p/rust --quiet --error || status=1
else
  semgrep scan --config p/typescript --config p/javascript --config p/rust --quiet || true
fi

echo ""
if [ "$status" -eq 0 ]; then
  echo "security-check: OK"
else
  echo "security-check: FALLÓ (ver hallazgos arriba)"
fi
exit "$status"