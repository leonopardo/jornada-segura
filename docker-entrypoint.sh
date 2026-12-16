#!/bin/sh
# Railway monta los volúmenes como root: se preparan permisos y después
# la app corre como el usuario sin privilegios "node".
set -e
mkdir -p /data/evidence
chown -R node:node /data
chmod 700 /data/evidence
exec gosu node "$@"
