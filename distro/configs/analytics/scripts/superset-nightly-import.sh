#!/usr/bin/env bash
# Nightly Superset asset import WITHOUT restarting the analytics pipeline (UVL-EMR#1030).
#
# restart-analytics.sh wipes Kafka/Zookeeper/Flink and re-snapshots every source table. The observations
# job needs ~16 h for that snapshot on the analytics VM, so a nightly wipe means observations never
# catch up. The full rebuild now runs once a week (see VM-SETTINGS.md section 8); on the other nights this
# script keeps the one thing the nightly restart also did for Superset: re-run the one-shot
# `superset-init` container, which imports distro/configs/superset/assets with overwrite.
#
# It re-starts the EXISTING container (same image, env and mounts as created by the last start-scw.sh /
# restart-analytics.sh run). `docker start` does not start compose dependencies, so it does not touch
# Flink, Kafka, Zookeeper, Kafka Connect, Postgres data, the replication slots, or the superset
# web/worker containers.
#
# The container's own output is not meant for a log file, so this script
# does NOT attach to its output: it waits for the exit code and logs only the step "Complete" lines and
# error lines, with any user:password@ in a URI masked. The full output stays in `docker logs` as before.
#
# Installed as /home/ubuntu/ANALYTICS/uvl-analytics/superset-nightly-import.sh, cron (ubuntu):
#   0 23 * * 0-5 /home/ubuntu/ANALYTICS/uvl-analytics/superset-nightly-import.sh >> /home/ubuntu/ANALYTICS/superset-nightly-import.log 2>&1
# Disable: comment the cron line. Undo the whole #1030 schedule: restore the crontab backup (VM-SETTINGS.md section 8).
set -euo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:${PATH}"
C=${SUPERSET_INIT_CONTAINER:-ozone-analytics-superset-init-1}

echo ">>> $(date -u +%FT%TZ) superset-nightly-import start"
if ! docker inspect "$C" >/dev/null 2>&1; then
  echo ">>> $C does not exist (stack not started with start-scw.sh?): nothing done"
  exit 1
fi
state=$(docker inspect -f '{{.State.Status}}' "$C")
case "$state" in
  running)
    echo ">>> $C is already running: nothing done"
    exit 0 ;;
  restarting)
    echo ">>> $C is in a restart loop (a previous import failed): nothing done, see docker logs $C"
    exit 1 ;;
esac

since=$(date -u +%FT%TZ)
docker start "$C" >/dev/null
rc=$(docker wait "$C")
docker logs --since "$since" "$C" 2>&1 \
  | grep -E 'Init Step [0-9]+/[0-9]+ \[Complete\]|Error|Exception|Traceback' \
  | grep -v 'Setting up admin user (' \
  | sed -E 's#(://[^:/@ ]+:)[^@ ]+@#\1***@#g' || true
if [ "$rc" = "0" ]; then
  echo ">>> $(date -u +%FT%TZ) superset-nightly-import done (exit 0)"
else
  echo ">>> $(date -u +%FT%TZ) superset-nightly-import FAILED (exit $rc); Docker restarts the container (restart: on-failure)"
  exit "$rc"
fi
