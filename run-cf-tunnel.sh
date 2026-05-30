#!/bin/bash
set -euo pipefail

TOKEN="$(security find-generic-password -a "$USER" -s "cf-tunnel-token" -w)"

cloudflared tunnel run --token "$TOKEN"