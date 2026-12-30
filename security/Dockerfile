FROM node:26-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/semgrep \
 && /opt/semgrep/bin/pip install --no-cache-dir semgrep==1.190.0

ENV PATH="/opt/semgrep/bin:${PATH}"

RUN curl -sSL "https://github.com/rustsec/rustsec/releases/download/cargo-audit/v0.23.0/cargo-audit-x86_64-unknown-linux-musl-v0.23.0.tgz" -o /tmp/cargo-audit.tgz \
 && tar xz -C /usr/local/bin --strip-components=1 -f /tmp/cargo-audit.tgz "cargo-audit-x86_64-unknown-linux-musl-v0.23.0/cargo-audit" \
 && rm /tmp/cargo-audit.tgz \
 && cargo-audit --version

RUN curl -sSL "https://github.com/google/osv-scanner/releases/download/v2.8.1/osv-scanner_linux_amd64" -o /usr/local/bin/osv-scanner \
 && chmod +x /usr/local/bin/osv-scanner \
 && osv-scanner --version

WORKDIR /workspace

COPY run-checks.sh /usr/local/bin/security-check
RUN chmod +x /usr/local/bin/security-check

ENTRYPOINT ["security-check"]