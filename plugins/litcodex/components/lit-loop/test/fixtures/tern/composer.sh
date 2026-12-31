#!/bin/sh
# A chat whose input is named as Tern names its own, so that Tern's chat style applies to it. With `tray` it has a job
# that is done too, which Tern folds to a dot over the input.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
tray=
[ "$1" = tray ] && tray='{"id":"act","k":"row","p":{"role":"omp.hud.activity"},"c":[]},{"id":"tray","k":"col","p":{"role":"omp.tray","quiet":true,"main":"idle"},"c":[{"id":"job","k":"col","p":{"role":"omp.tray.card","item":"job","ref":"j1","status":"done","look":false},"c":[{"id":"head","k":"row","p":{"role":"omp.tray.head"},"c":[{"id":"name","k":"text","p":{"role":"omp.tray.name","text":"npm test"}}]}]}]},'
send o '{"id":"s1","mode":"inline","chat":true}'
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":[{"id":"a","k":"text","p":{"text":"hello"}}]}],["add","dock","s1",null,{"id":"dock","k":"col","c":['"$tray"'{"id":"editor","k":"col","p":{"role":"omp.editor"},"c":[{"id":"line","k":"row","p":{"role":"omp.composer.line"},"c":[{"id":"input","k":"text","p":{"text":"Ask"}}]}]}]}]]}'
exec sleep 600
