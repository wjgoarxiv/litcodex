#!/bin/sh
# A chat whose input is named as Tern names its own, so that Tern's chat style applies to it.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
send o '{"id":"s1","mode":"inline","chat":true}'
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":[{"id":"a","k":"text","p":{"text":"hello"}}]}],["add","dock","s1",null,{"id":"dock","k":"col","c":[{"id":"editor","k":"col","p":{"role":"omp.editor"},"c":[{"id":"line","k":"row","p":{"role":"omp.composer.line"},"c":[{"id":"input","k":"text","p":{"text":"Ask"}}]}]}]}]]}'
exec sleep 600
