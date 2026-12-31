#!/usr/bin/env bash
# Compila, prueba en un iPhone simulado y deja el resultado como anotaciones de GitHub.
set -uo pipefail
log=$(mktemp)
xcodebuild test -project ios/Silkka.xcodeproj -scheme Silkka -destination 'platform=iOS Simulator,name=iPhone 17 Pro Max,OS=latest' \
  -test-timeouts-enabled YES -default-test-execution-time-allowance 180 -maximum-test-execution-time-allowance 240 2>&1 | tee "$log" | grep -E "error:|warning: .*ios/|Test Case|SILKKA|\*\* " 
grep -q "\*\* TEST SUCCEEDED \*\*" "$log" && code=0 || code=1
line() { echo "::$1 title=$2::$(echo "$3" | cut -c1-3500 | sed 's/%/%25/g' | awk '{printf "%s%%0A",$0}')"; }
line notice "Pruebas" "$(grep -E "^Test Case .*(passed|failed)|^\*\* " "$log" | sort -u)"
line notice "Se lee" "$(grep "SILKKA" "$log" | sort -u)"
[ $code -eq 0 ] || line error "Falla" "$(grep -E "\.swift.*error:|^error:|Fatal error|crashed|Restarting after|exceeded|uncaught exception" "$log" | sort -u | head -25)"
exit $code
