#!/bin/sh
# Runs every check. Independent checks run at the same time; the browser tests
# run last because they need the finished build.
cd "$(dirname "$0")" || exit 1
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
failed=0

start() { # name, command...
  name=$1; shift
  ( "$@" >"$logs/$name" 2>&1; echo $? >"$logs/$name.code" ) &
}
report() {
  for name in "$@"; do
    if [ "$(cat "$logs/$name.code")" = 0 ]; then
      echo "ok    $name"
    else
      echo "FAIL  $name"; cat "$logs/$name"; failed=1
    fi
  done
}

start game-typecheck npm --prefix game run typecheck
start game-lint npm --prefix game run lint
start game-unit npm --prefix game test
start game-build npm --prefix game run build
start game-api-types npm --prefix game run api-types -- --check
start server-lint uv run --directory server ruff check .
start server-tests uv run --directory server pytest -q
wait
report game-typecheck game-lint game-unit game-build game-api-types server-lint server-tests

if [ "$(cat "$logs/game-build.code")" = 0 ]; then
  start game-browser npm --prefix game run test:browser
  if [ -d desktop/node_modules/electron ]; then
    start desktop-app npm --prefix game run test:desktop
    wait
    report game-browser desktop-app
  else
    wait
    report game-browser
    echo "skip  desktop-app (run: npm --prefix desktop ci)"
  fi
fi
exit $failed
