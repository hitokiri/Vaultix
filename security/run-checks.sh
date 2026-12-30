#!/bin/sh
set -u

if [ ! -f package.json ] || [ ! -f Cargo.lock ]; then
  echo "Uso: docker run --rm -v <ruta-del-repo>:/workspace vaultix-security"
  exit 2
fi

cd /workspace
status=0

echo "==> osv-scanner (OSV.dev: npm + cargo; ignora advisories informativos)"
osv-scanner scan source -L package-lock.json -L Cargo.lock -f json > /tmp/osv-report.json || true
node -e '
const report = JSON.parse(require("fs").readFileSync("/tmp/osv-report.json", "utf8"));
let failed = 0;
for (const result of report.results ?? []) {
  for (const pkg of result.packages ?? []) {
    for (const vuln of pkg.vulnerabilities ?? []) {
      const informational = (vuln.affected ?? []).some(
        (entry) => entry.database_specific && entry.database_specific.informational,
      );
      if (informational) continue;
      failed += 1;
      console.log(`vulnerabilidad real: ${pkg.package && pkg.package.name} ${vuln.id}`);
    }
  }
}
if (failed) console.log(`osv-scanner: ${failed} hallazgo(s) que no son informativos`);
process.exit(failed ? 1 : 0);
' || status=1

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