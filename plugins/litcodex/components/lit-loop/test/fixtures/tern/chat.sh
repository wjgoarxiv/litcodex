#!/bin/sh
# Stands in for a chat in Tern: a transcript, and an input that shows the limits as Tern's own chats do.
esc=$(printf '\033')
send() { printf '%s_tsp;%s;%s%s\\' "$esc" "$1" "$2" "$esc"; }
# The day and the time in so many minutes, as Tern writes them: `Sat 22:00`.
later() { LC_ALL=C date -v+"$1"M '+%a %H:%M' 2>/dev/null || LC_ALL=C date -d "+$1 minutes" '+%a %H:%M'; }
# How a chat tells its state, which Tern reads: 3 at work, 4 waits in the middle of its turn, 2 failed, 0 done.
state() {
	case "$1" in 3) set -- working ;; 4) set -- working blocked ;; 2) set -- error ;; *) set -- idle ;; esac
	for word in "$@"; do printf '%s]7501;state=%s%s\\' "$esc" "$word" "$esc"; done
}
said='{"id":"a","k":"text","p":{"text":"hello"}}'
turns= name= now=
while :; do
	case "$1" in
		at-work) now=3; shift ;;
		waits) now=4; shift ;;
		called) name=$2; shift 2 ;;
		# The assistant's last text, as JSON writes it.
		says) said='{"id":"a","k":"col","p":{"chatPart":"reply"},"c":[{"id":"t","k":"md","p":{"text":"'"$2"'"}}]}'; shift 2 ;;
		# Takes each new state from that file.
		turns) turns=$2; shift 2 ;;
		*) break ;;
	esac
done
# With a program's name the chat is new: only the greeting stands in it.
[ -n "$1" ] && said='{"id":"a","k":"card","p":{"role":"omp.welcome"},"c":[{"id":"name","k":"text","p":{"role":"omp.welcome.wordmark","spans":[{"s":"strong","t":"'"$*"'"}]}}]}'
send o '{"id":"s1","mode":"inline","chat":true}'
# After the chat is there, because Tern misses a name and a state told earlier.
[ -n "$name" ] && printf '%s]2;%s%s\\' "$esc" "$name" "$esc"
[ -n "$now" ] && state "$now"
send f '{"sf":"s1","s":1,"ops":[["add","main","s1",null,{"id":"main","k":"col","c":['"$said"']}],["add","dock","s1",null,{"id":"dock","k":"col","c":[{"id":"input","k":"text","p":{"text":"Ask"}},{"id":"limits","k":"status","c":[{"id":"five","k":"seg","p":{"spans":[{"t":"5h 12%","s":""}],"title":"Resets at '"$(later 130)"'"}},{"id":"week","k":"seg","p":{"spans":[{"t":"7d 34%","s":""}],"title":"'"$(later 4710)"'에 초기화"}}]}]}]]}'
while [ -n "$turns" ]; do
	[ -s "$turns" ] && state "$(cat "$turns")" && rm "$turns"
	sleep 0.1
done
exec sleep 600
