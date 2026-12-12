#!/bin/sh
# Preparation only: run on the NEW dedicated host after separate deployment authorization.
set -eu
[ "$(id -u)" -eq 0 ] || exit 1
[ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/golf-dev.soulanova.com ] || exit 1
install -d -o root -g soulgolf-dev -m 0710 /etc/soulgolf-dev /etc/soulgolf-dev/tls
install -o soulgolf-dev -g soulgolf-dev -m 0600 "$RENEWED_LINEAGE/privkey.pem" /etc/soulgolf-dev/tls/key.pem
install -o soulgolf-dev -g soulgolf-dev -m 0600 "$RENEWED_LINEAGE/fullchain.pem" /etc/soulgolf-dev/tls/fullchain.pem
# This touches only the new dedicated service. Pairing must be reissued after its restart.
systemctl try-restart soulgolf-synthetic.service
