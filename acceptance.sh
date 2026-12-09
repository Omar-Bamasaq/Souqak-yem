#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
id="sqrc-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
net="$id"
source_db="$id-source"
target_db="$id-target"
public="$id-public"
private="$id-private"
docker network create "$net"
for vol in "$source_db" "$target_db" "$public" "$private"; do docker volume create "$vol"; done
start() {
  docker run -d --name "$1" --network "$net" --network-alias "$1" -p "127.0.0.1:$2:27017" -v "$1:/data/db" mongo:6 --replSet rc --bind_ip_all
  for i in {1..60}; do
    docker exec "$1" mongosh --quiet --eval 'db.adminCommand({ping:1}).ok' && return
    sleep 1
  done
  return 1
}
primary() {
  for i in {1..60}; do
    docker exec "$1" mongosh --quiet --eval 'if(!db.hello().isWritablePrimary) quit(1)' && return
    sleep 1
  done
  return 1
}
for spec in "$source_db:27031" "$target_db:27032"; do
  db="${spec%:*}"
  start "$db" "${spec##*:}"
  docker exec "$db" mongosh --quiet --eval "rs.initiate({_id:'rc',members:[{_id:0,host:'$db:27017'}]})"
  primary "$db"
done
cp verification/verify-mongo.mjs candidate/backend/rc-verify-mongo.mjs
node candidate/backend/rc-verify-mongo.mjs seed
docker restart "$source_db"
primary "$source_db"
node candidate/backend/rc-verify-mongo.mjs verify 27031
docker exec "$source_db" mongodump --archive --gzip --oplog > "$RUNNER_TEMP/$id.archive.gz"
test -s "$RUNNER_TEMP/$id.archive.gz"
docker exec -i "$target_db" mongorestore --archive --gzip --oplogReplay < "$RUNNER_TEMP/$id.archive.gz"
node candidate/backend/rc-verify-mongo.mjs verify 27032
docker build -t "$id-backend" candidate
for vol in "$public" "$private"; do
  docker run --rm --user root -v "$vol:/proof" --entrypoint sh "$id-backend" -c 'chown node:node /proof; chmod 700 /proof'
  docker run --rm --user node -v "$vol:/proof" --entrypoint sh "$id-backend" -c 'printf synthetic > /proof/fixture'
  docker run --rm --user node -v "$vol:/proof:ro" --entrypoint sh "$id-backend" -c 'test "$(cat /proof/fixture)" = synthetic'
done
