#!/usr/bin/env bash
# On the leased machine: a temporary public https address for the API (a Cloudflare quick tunnel: no
# account, a random name, gone when the program or the machine ends). Prints the address.
set -euo pipefail
cd "$HOME/rig"
VERSION=2026.9.0
if [ ! -x cloudflared ]; then
  curl -fsSL --retry 3 -m 120 -o cloudflared.new "https://github.com/cloudflare/cloudflared/releases/download/$VERSION/cloudflared-linux-amd64" ||
    curl -fsSL --retry 3 -m 120 -o cloudflared.new https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
  chmod 700 cloudflared.new; mv cloudflared.new cloudflared
fi
./cloudflared --version >&2; sha256sum cloudflared >&2
found() { grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' log/tunnel.log 2> /dev/null | grep -v '//api\.' | head -1; }
for protocol in http2 quic; do
  pkill -f "$HOME/rig/cloudflared tunnel" || true
  setsid nohup "$HOME/rig/cloudflared" tunnel --no-autoupdate --protocol $protocol --url http://127.0.0.1:3000 > log/tunnel.log 2>&1 < /dev/null &
  for _ in $(seq 45); do
    address=$(found || true)
    if [ -n "$address" ] && grep -q 'Registered tunnel connection' log/tunnel.log &&
      curl -fsS -m 5 -o /dev/null "$address/health/ready" 2> /dev/null; then echo "$address"; exit 0; fi
    sleep 1
  done
done
tail -30 log/tunnel.log >&2; exit 1
