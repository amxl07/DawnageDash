#!/bin/sh
# Runs a node script against a throwaway local Postgres (never the live database).
#   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/workout-details.mjs
# Uses Homebrew postgresql@16 unless PG_BIN points at another bin directory.
set -eu
PG_BIN=${PG_BIN:-$( (brew --prefix postgresql@16 2>/dev/null || echo /usr/local/opt/postgresql@16) )/bin}
PORT=${LOCAL_PG_PORT:-55432}
DIR=$(mktemp -d)
cleanup() { "$PG_BIN/pg_ctl" -D "$DIR/data" -m fast -w stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT INT TERM
"$PG_BIN/initdb" -D "$DIR/data" -U postgres -A trust -E UTF8 >/dev/null   # as live: a length counts characters, not bytes
"$PG_BIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=localhost" -l "$DIR/log" -w start >/dev/null
LOCAL_DATABASE_URL="postgres://postgres@localhost:$PORT/postgres" node "$@"
